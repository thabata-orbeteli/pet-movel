-- Endereço na agenda fixa (Thábata 16/12): os dias gerados herdam o endereço da posição;
-- "Mudar → Endereço" a partir de uma data troca os dias que ninguém mexeu.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- segunda-feira da semana que vem e as quartas seguintes
create temporary table _d as
select (priv.hoje() + (8 - extract(isodow from priv.hoje())::int)) as m1,
       (select id from van where nome = 'Van 1') as van1,
       (select id from servico where nome = 'Banho') as banho,
       (select id from especie where nome = 'Cão') as cao;

insert into cliente (id, nome, cep) values
  ('c9000000-0000-0000-0000-000000000001', 'Cliente Escritório', '01001000'),
  ('c9000000-0000-0000-0000-000000000002', 'Outro Cliente', '01001000');
insert into pet (id, cliente_id, nome, especie_id, porte)
values ('b9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'Thor', (select cao from _d), 'P');
insert into endereco_cliente (id, cliente_id, nome, rua, numero, bairro, cidade) values
  ('e9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'Escritório', 'Rua A', '1', 'Centro', 'Santo André'),
  ('e9000000-0000-0000-0000-000000000002', 'c9000000-0000-0000-0000-000000000002', 'Casa da avó', 'Rua B', '5', 'Jardim', 'Santo André');

select throws_ok($$select criar_recorrencia('c9000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 3, 'van_id', (select van1 from _d), 'vigencia_inicio', (select m1 from _d),
                     'endereco_id', 'e9000000-0000-0000-0000-000000000002'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b9000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d))))$$,
  '22023', 'Esse endereço não é deste cliente', 'endereço de outro cliente recusado na posição');

create temporary table _r as
select criar_recorrencia('c9000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 3, 'van_id', (select van1 from _d), 'vigencia_inicio', (select m1 from _d),
                     'endereco_id', 'e9000000-0000-0000-0000-000000000001'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b9000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d)))) as id;

select is((select endereco_id from recorrencia where id = (select id from _r)), 'e9000000-0000-0000-0000-000000000001'::uuid,
          'posição guarda o endereço');
select ok((select count(*) > 0 from atendimento where cliente_id = 'c9000000-0000-0000-0000-000000000001'), 'dias projetados');
select is((select count(*)::int from atendimento where cliente_id = 'c9000000-0000-0000-0000-000000000001'
            and endereco_id is distinct from 'e9000000-0000-0000-0000-000000000001'), 0,
          'todos os dias gerados herdam o endereço da posição');

-- o Carlos muda o primeiro dia só naquele dia (volta para o cadastro)
create temporary table _1 as
select id, data from atendimento where cliente_id = 'c9000000-0000-0000-0000-000000000001' order by data limit 1;
select editar_atendimento((select id from _1), '{"endereco_id": null, "endereco_avulso": null}');

-- Mudar → Endereço (digitado) a partir do primeiro dia
create temporary table _r2 as
select alterar_recorrencia((select id from _r), (select m1 from _d), '{"endereco_avulso": "  Rua do Sítio, 100 "}') as id;
select is((select endereco_avulso from recorrencia where id = (select id from _r)), 'Rua do Sítio, 100',
          'mesma data de início: a posição é corrigida no lugar, texto limpo');
select is((select endereco_id from recorrencia where id = (select id from _r)), null, 'mandar o digitado zera o outro endereço');
select is((select count(*)::int from atendimento where cliente_id = 'c9000000-0000-0000-0000-000000000001'
            and id <> (select id from _1) and endereco_avulso is distinct from 'Rua do Sítio, 100'), 0,
          'dias que ninguém mexeu passam para o endereço novo');
select is((select coalesce(endereco_avulso, endereco_id::text, 'cadastro') from atendimento where id = (select id from _1)), 'cadastro',
          'dia mexido só naquele dia fica como está');

-- a partir da semana seguinte volta para o Escritório: nova posição, dias antes ficam
create temporary table _r3 as
select alterar_recorrencia((select id from _r), (select data + 7 from _1), '{"endereco_id": "e9000000-0000-0000-0000-000000000001"}') as id;
select isnt((select id from _r3), (select id from _r), 'data depois do início: posição nova');
select is((select endereco_id from recorrencia where id = (select id from _r3)), 'e9000000-0000-0000-0000-000000000001'::uuid,
          'posição nova com o endereço novo');
select is((select endereco_avulso from atendimento where cliente_id = 'c9000000-0000-0000-0000-000000000001'
            and data = (select data + 7 from _1)), null, 'dia da semana seguinte vai para o escritório (sem digitado)');

-- endereço removido da ficha: dias novos voltam para o cadastro em vez de quebrar a projeção
update endereco_cliente set ativo = false where id = 'e9000000-0000-0000-0000-000000000001';
delete from atendimento where cliente_id = 'c9000000-0000-0000-0000-000000000001' and data > (select data + 7 from _1);
select lives_ok($$select projetar_agenda(null, (select id from _r3))$$, 'projeção não quebra com endereço removido');

select * from finish();
rollback;
