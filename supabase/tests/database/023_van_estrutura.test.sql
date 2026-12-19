-- T19 · Estrutura da van: paradas, plano alterado pelo Carlos, pets da van, eventos e avisos só do admin
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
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

select is((select minutos_espera_alerta from empresa where id = '00000000-0000-0000-0000-000000000001'), 10,
          'alerta de espera começa em 10 minutos');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;

-- Lista da Van 1 hoje: A e B no Cond. 1, C casa, D e E no Cond. 1 (E cancelado), F no Cond. 1, G no Cond. 2
insert into condominio (id, nome, cep) values
  ('c0000000-0000-0000-0000-000000000001', 'Cond. 1', '09010000'),
  ('c0000000-0000-0000-0000-000000000002', 'Cond. 2', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto, cep) values
  ('c1000000-0000-0000-0000-00000000000a', 'A', 'c0000000-0000-0000-0000-000000000001', '1', '1', null),
  ('c1000000-0000-0000-0000-00000000000b', 'B', 'c0000000-0000-0000-0000-000000000001', '1', '2', null),
  ('c1000000-0000-0000-0000-00000000000c', 'C', null, null, null, '09010000'),
  ('c1000000-0000-0000-0000-00000000000d', 'D', 'c0000000-0000-0000-0000-000000000001', '1', '3', null),
  ('c1000000-0000-0000-0000-00000000000e', 'E', 'c0000000-0000-0000-0000-000000000001', '1', '4', null),
  ('c1000000-0000-0000-0000-00000000000f', 'F', 'c0000000-0000-0000-0000-000000000001', '1', '5', null),
  ('c1000000-0000-0000-0000-000000000010', 'G', 'c0000000-0000-0000-0000-000000000002', '1', '6', null);
insert into atendimento (id, data, van_id, cliente_id, ordem, situacao)
select ('a1000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, priv.hoje(), (select van1 from _v),
       ('c1000000-0000-0000-0000-0000000000' || c)::uuid, n,
       case when c = '0e' then 'cancelado' else 'agendado' end::situacao_atendimento
from (values (1, '0a'), (2, '0b'), (3, '0c'), (4, '0d'), (5, '0e'), (6, '0f'), (7, '10')) x(n, c);
-- o teste roda numa transação só: os atendimentos do cenário fingem ter sido criados ontem
update atendimento set created_at = now() - interval '1 day';

select is(
  (select array_agg(c.nome || '=' || p.parada order by a.ordem) from priv.paradas(priv.hoje(), (select van1 from _v)) p
     join atendimento a on a.id = p.atendimento_id join cliente c on c.id = a.cliente_id)::text,
  '{A=1,B=1,C=2,D=3,F=3,G=4}',
  'paradas: mesmo condomínio seguido junta; casa sozinha; cancelado não separa nem conta');
select is((select count(*)::int from priv.paradas(priv.hoje(), (select van2 from _v))), 0, 'van sem atendimento: nenhuma parada');

-- ================================================================ plano alterado pelo Carlos
-- sem usuário (projeção agendada, van pelas funções): não conta
reset role;
select set_config('request.jwt.claims', '', true);
update atendimento set van_id = (select van2 from _v) where id = 'a1000000-0000-0000-0000-000000000007';
select ok((select plano_alterado_em is null from atendimento where id = 'a1000000-0000-0000-0000-000000000007'),
          'mudança sem ser do admin não marca plano alterado');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

update atendimento set ordem = 9 where id = 'a1000000-0000-0000-0000-000000000001';
select ok((select plano_alterado_em is null from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
          'reordenar não é mudança de plano');
update atendimento set janela_inicio = '09:00', janela_fim = '10:00' where id = 'a1000000-0000-0000-0000-000000000001';
select ok((select plano_alterado_em is null from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
          'mudar a janela não é mudança de plano');
update atendimento set data = priv.hoje() + 1 where id = 'a1000000-0000-0000-0000-000000000002';
select ok((select plano_alterado_em is not null from atendimento where id = 'a1000000-0000-0000-0000-000000000002'),
          'admin mudar a data marca');
update atendimento set van_id = (select van1 from _v) where id = 'a1000000-0000-0000-0000-000000000007';
select ok((select plano_alterado_em is not null from atendimento where id = 'a1000000-0000-0000-0000-000000000007'),
          'admin mudar a van marca');
update atendimento set situacao = 'agendado' where id = 'a1000000-0000-0000-0000-000000000005';
select ok((select plano_alterado_em is not null from atendimento where id = 'a1000000-0000-0000-0000-000000000005'),
          'admin reativar (situação) marca');

insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000d', 'Thor', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-00000000000d', 'Mel', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000d', 'Velho', (select cao from _v), 'P');
update pet set ativo = false where id = 'b0000000-0000-0000-0000-000000000003';
insert into atendimento_item (atendimento_id, pet_id, servico_id)
values ('a1000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000001', (select banho from _v));
select ok((select plano_alterado_em is not null from atendimento where id = 'a1000000-0000-0000-0000-000000000004'),
          'admin mudar os itens marca');

-- projeção e avulso recém-criado não contam
select projetar_agenda();
select is((select count(*)::int from atendimento where plano_alterado_em is not null and origem = 'projetado'), 0,
          'projeção pelo admin não marca plano alterado');
create temporary table _avulso as select criar_atendimento(
  jsonb_build_object('data', priv.hoje() + 1, 'van_id', (select van1 from _v), 'cliente_id', 'c1000000-0000-0000-0000-00000000000d'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v)))) as id;
select ok((select plano_alterado_em is null from atendimento where id = (select id from _avulso)), 'avulso recém-criado não marca');

-- evento e aviso (gravados como admin, para a van tentar ler)
insert into atendimento_evento (id, atendimento_id, tipo, hora_celular, resultado)
values (gen_random_uuid(), 'a1000000-0000-0000-0000-000000000004', 'avisar_carlos', now(), 'aplicado');
insert into aviso (tipo, atendimento_id, texto) values ('conflito', 'a1000000-0000-0000-0000-000000000004', 'Conferir');

-- aviso sobrevive ao atendimento apagado
create temporary table _apaga as select criar_atendimento(
  jsonb_build_object('data', priv.hoje() + 2, 'van_id', (select van1 from _v), 'cliente_id', 'c1000000-0000-0000-0000-00000000000d'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v)))) as id;
insert into aviso (tipo, atendimento_id, texto) values ('teste', (select id from _apaga), 'Some?');
delete from atendimento where id = (select id from _apaga);
select ok((select atendimento_id is null from aviso where tipo = 'teste'), 'apagar o atendimento deixa o aviso, sem o atendimento');

-- ================================================================ a van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select array_agg(nome order by nome) from pet)::text, '{Mel,Thor}',
          'a van lê todos os pets ativos do cliente dela (não só os da lista), e não o inativo');
select is((select count(*)::int from atendimento_evento), 0, 'a van não lê eventos');
select is((select count(*)::int from aviso), 0, 'a van não lê avisos');
select throws_ok($$insert into aviso (tipo, texto) values ('conflito', 'x')$$, '42501', null, 'a van não grava aviso');
select throws_ok(
  $$insert into atendimento_evento (id, atendimento_id, tipo, hora_celular, resultado)
    values (gen_random_uuid(), 'a1000000-0000-0000-0000-000000000004', 'no_local', now(), 'aplicado')$$,
  '42501', null, 'a van não grava evento direto (só pelas funções)');
select is((select array_agg(nome order by nome) from v_prestador_equipe)::text is not null, true,
          'a van lê os nomes da equipe');

select * from finish();
rollback;
