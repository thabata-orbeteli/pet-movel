-- "Último atendimento" no card da Agenda (Thábata 19/12/2026): último finalizado antes do dia, só admin.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

create temporary table _v as select '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as van1;
insert into cliente (id, empresa_id, nome, cep)
select 'c1000000-0000-0000-0000-000000000001'::uuid, emp, 'Ana', '09010000' from _v union all
select 'c1000000-0000-0000-0000-000000000002', emp, 'Bia', '09010000' from _v;
-- Ana: finalizado 03/12, cancelado 08/12, agendado 10/12; Bia: só o do dia
insert into atendimento (empresa_id, data, van_id, cliente_id, situacao, ordem, hora_finalizado)
select emp, d::date, van1, c::uuid, s::situacao_atendimento, o, case when s = 'finalizado' then now() end from _v, (values
  ('2026-12-03', 'c1000000-0000-0000-0000-000000000001', 'finalizado', 1),
  ('2026-12-08', 'c1000000-0000-0000-0000-000000000001', 'cancelado', 1),
  ('2026-12-10', 'c1000000-0000-0000-0000-000000000001', 'agendado', 1),
  ('2026-12-10', 'c1000000-0000-0000-0000-000000000002', 'agendado', 2)) x(d, c, s, o);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select data from ultimos_atendimentos('2026-12-10') where cliente_id = 'c1000000-0000-0000-0000-000000000001'),
  '2026-12-03'::date, 'último finalizado antes do dia (cancelado não conta)');
select is((select count(*)::int from ultimos_atendimentos('2026-12-10') where cliente_id = 'c1000000-0000-0000-0000-000000000002'),
  0, 'cliente sem atendimento anterior não aparece');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select * from ultimos_atendimentos('2026-12-10')$$, '42501', 'Sem permissão', 'a van não vê');
reset role;
set local role anon;
select throws_ok($$select * from ultimos_atendimentos('2026-12-10')$$, '42501', null, 'sem login não vê');

select * from finish();
rollback;
