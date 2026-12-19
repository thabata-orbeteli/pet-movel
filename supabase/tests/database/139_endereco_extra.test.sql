-- U64 · Outros endereços do cliente: endereço do dia no atendimento, a van lê só o dos atendimentos dela
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _d as
select (priv.hoje() + (8 - extract(isodow from priv.hoje())::int)) as m1,
       (select id from van where nome = 'Van 1') as van1,
       (select id from servico where nome = 'Banho') as banho,
       (select id from especie where nome = 'Cão') as cao;

insert into condominio (id, nome, cep, rua, numero, bairro, cidade)
values ('c8100000-0000-0000-0000-000000000001', 'Condomínio da Creche', '01001000', 'Rua A', '10', 'Centro', 'Santo André');
insert into cliente (id, nome, cep) values
  ('c8000000-0000-0000-0000-000000000001', 'Cliente Creche', '01001000'),
  ('c8000000-0000-0000-0000-000000000002', 'Outro Cliente', '01001000');
insert into pet (id, cliente_id, nome, especie_id, porte)
values ('b8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'Bidu', (select cao from _d), 'P');

insert into endereco_cliente (id, cliente_id, nome, condominio_id, torre, apto) values
  ('e8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'Creche', 'c8100000-0000-0000-0000-000000000001', '1', '2');
insert into endereco_cliente (id, cliente_id, nome, rua, numero, bairro, cidade) values
  ('e8000000-0000-0000-0000-000000000002', 'c8000000-0000-0000-0000-000000000002', 'Casa da avó', 'Rua B', '5', 'Jardim', 'Santo André');

select throws_ok($$insert into endereco_cliente (cliente_id, nome) values ('c8000000-0000-0000-0000-000000000001', 'Vazio')$$,
                 '23514', null, 'endereço sem condomínio nem rua recusado');
select throws_ok($$insert into endereco_cliente (cliente_id, nome, rua) values ('c8000000-0000-0000-0000-000000000001', ' creche ', 'Rua C')$$,
                 '23505', null, 'dois endereços com o mesmo nome no cliente recusados');

-- criar com outro endereço
select lives_ok($$select criar_atendimento(
  jsonb_build_object('data', (select m1 from _d), 'van_id', (select van1 from _d), 'cliente_id', 'c8000000-0000-0000-0000-000000000001',
                     'endereco_id', 'e8000000-0000-0000-0000-000000000001'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b8000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d))))$$,
  'criar_atendimento aceita o endereço do dia');
select is((select endereco_id from atendimento where cliente_id = 'c8000000-0000-0000-0000-000000000001'),
          'e8000000-0000-0000-0000-000000000001'::uuid, 'endereço gravado no atendimento');

select throws_ok($$select criar_atendimento(
  jsonb_build_object('data', (select m1 + 1 from _d), 'van_id', (select van1 from _d), 'cliente_id', 'c8000000-0000-0000-0000-000000000001',
                     'endereco_id', 'e8000000-0000-0000-0000-000000000002'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b8000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d))))$$,
  '22023', 'Esse endereço não é deste cliente', 'endereço de outro cliente recusado');

create temporary table _a as select id from atendimento where cliente_id = 'c8000000-0000-0000-0000-000000000001';

-- editar: trocar para avulso, depois voltar ao principal
select lives_ok($$select editar_atendimento((select id from _a), '{"endereco_avulso": "Rua do sítio, 100"}')$$, 'muda para endereço avulso');
select is((select endereco_id::text || '|' || endereco_avulso from atendimento where id = (select id from _a)), null,
          'mandar o avulso zera o outro endereço');
select is((select endereco_avulso from atendimento where id = (select id from _a)), 'Rua do sítio, 100', 'avulso gravado');
select throws_ok($$select editar_atendimento((select id from _a),
                   '{"endereco_avulso": "x", "endereco_id": "e8000000-0000-0000-0000-000000000001"}')$$,
                 '22023', 'Escolha um endereço só', 'dois endereços ao mesmo tempo recusados');
select lives_ok($$select editar_atendimento((select id from _a), '{"data": null}'::jsonb - 'data')$$, 'editar sem a chave mantém o endereço');
select is((select endereco_avulso from atendimento where id = (select id from _a)), 'Rua do sítio, 100', 'avulso mantido');
select lives_ok($$select editar_atendimento((select id from _a), '{"endereco_id": "e8000000-0000-0000-0000-000000000001", "endereco_avulso": null}')$$,
                'volta para a creche');

-- dia projetado: trocar o endereço marca como alterado
insert into recorrencia (id, cliente_id, frequencia, dia_semana, van_id, posicao, vigencia_inicio)
values ('d8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'semanal', 3, (select van1 from _d), 1, priv.hoje());
insert into recorrencia_item (recorrencia_id, pet_id, servico_id)
values ('d8000000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-000000000001', (select banho from _d));
select projetar_agenda((select m1 + 7 from _d));
select editar_atendimento((select id from atendimento where recorrencia_id = 'd8000000-0000-0000-0000-000000000001' order by data limit 1),
                          '{"endereco_id": "e8000000-0000-0000-0000-000000000001"}');
select ok((select alterado_manualmente from atendimento where recorrencia_id = 'd8000000-0000-0000-0000-000000000001' order by data limit 1),
          'trocar o endereço de um dia da agenda fixa marca o dia como alterado');

-- a van (hoje, para estar na janela dela) lê o endereço e o condomínio do dia, e só esses
update atendimento set data = priv.hoje() where id = (select id from _a);
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from endereco_cliente), 1, 'a van lê só o endereço dos atendimentos dela');
select is((select nome from condominio where id = 'c8100000-0000-0000-0000-000000000001'), 'Condomínio da Creche',
          'a van lê o condomínio do endereço do dia');
with u as (update endereco_cliente set nome = 'x' returning 1)
select is((select count(*)::int from u), 0, 'a van não altera endereço');

-- remover = desativar: libera o nome
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update endereco_cliente set ativo = false where id = 'e8000000-0000-0000-0000-000000000001';
select lives_ok($$insert into endereco_cliente (cliente_id, nome, rua) values ('c8000000-0000-0000-0000-000000000001', 'Creche', 'Rua Nova')$$,
                'nome de endereço desativado pode ser usado de novo');

select * from finish();
rollback;
