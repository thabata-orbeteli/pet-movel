-- U111 · Pedidos e Rotina da van sem "quem": o banco grava pela escala do dia (Reposição = banhista; Reparos e
-- Rotina = motorista); sem escala ou dois da mesma função = sem pessoa. Itens prontos de Reposição: van lê só os ativos.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('f1100000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Banhista Teste', 'banhista', 'diaria'),
  ('f1100000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Motorista Teste', 'motorista', 'diaria'),
  ('f1100000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Motorista Dois', 'motorista', 'diaria');

create temporary table _v as select
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as van1,
  priv.hoje() as hoje;
grant select on _v to authenticated;

delete from escala where van_id = (select van1 from _v) and data = (select hoje from _v);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001'::uuid, hoje, van1, 'f1100000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador from _v union all
select '00000000-0000-0000-0000-000000000001'::uuid, hoje, van1, 'f1100000-0000-0000-0000-000000000002', 'motorista' from _v;

insert into rotina_tarefa (id, empresa_id, nome, van_id, a_cada_dias, data_inicio)
select 'dd200000-0000-0000-0000-000000000901', '00000000-0000-0000-0000-000000000001', 'Tirar o lixo', van1, 1, hoje from _v;

insert into pedido_reposicao_item (empresa_id, nome, ativo) values
  ('00000000-0000-0000-0000-000000000001', 'Item teste ativo', true),
  ('00000000-0000-0000-0000-000000000001', 'Item teste parado', false);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_pedido_equipe('dd200000-0000-0000-0000-000000000001', 'reposicao', 'Repor shampoo', null, now()), 'aplicado', 'van pede sem dizer quem');
select is(registrar_pedido_equipe('dd200000-0000-0000-0000-000000000002', 'reparo', 'Torneira pingando', null, now()), 'aplicado', 'reparo sem dizer quem');
select is(registrar_rotina('dd200000-0000-0000-0000-000000000003', 'dd200000-0000-0000-0000-000000000901', (select hoje from _v), false, null, 'sem saco', now()),
          'aplicado', 'rotina sem dizer quem');
select is((select count(*)::int from pedido_reposicao_item where nome like 'Item teste%'), 1, 'van lê só os itens ativos');
select throws_ok($$insert into pedido_reposicao_item (empresa_id, nome) values ('00000000-0000-0000-0000-000000000001', 'x')$$,
                 '42501', null, 'van não cadastra item');
reset role;

select is((select quem_pediu from pedido_equipe where id = 'dd200000-0000-0000-0000-000000000001'),
          'f1100000-0000-0000-0000-000000000001'::uuid, 'Reposição grava a banhista da escala do dia');
select is((select quem_pediu from pedido_equipe where id = 'dd200000-0000-0000-0000-000000000002'),
          'f1100000-0000-0000-0000-000000000002'::uuid, 'Reparos grava o motorista da escala do dia');
select is((select quem from rotina_registro where id = 'dd200000-0000-0000-0000-000000000003'),
          'f1100000-0000-0000-0000-000000000002'::uuid, 'Rotina grava o motorista da escala do dia');

-- sem escala no dia: grava sem pessoa, e o aviso do Carlos sai sem nome
delete from escala where van_id = (select van1 from _v) and data = (select hoje from _v);
set local role authenticated;
select registrar_pedido_equipe('dd200000-0000-0000-0000-000000000004', 'reparo', 'Pneu murcho', null, now());
reset role;
select ok((select quem_pediu is null from pedido_equipe where id = 'dd200000-0000-0000-0000-000000000004')
          and (select texto from aviso where id = 'dd200000-0000-0000-0000-000000000004') = 'Van 1 · Reparos: Pneu murcho',
          'sem escala: sem pessoa, aviso sem nome');

select * from finish();
rollback;
