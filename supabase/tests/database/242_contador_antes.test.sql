-- Planilhas do contador de antes do app (Tata 31/12): uma por tipo e conta, só o admin.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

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
select lives_ok($$insert into contador_antes (tipo, abas) values ('cartao', '[]')$$, 'o admin guarda a do cartão');
select lives_ok($$insert into contador_antes (tipo, conta_id, abas) select 'extrato', id, '[]' from conta_bancaria limit 1$$, 'e a do extrato, na conta');
select throws_ok($$insert into contador_antes (tipo, abas) values ('cartao', '[]')$$, '23505', null, 'uma do cartão só');
select throws_ok($$insert into contador_antes (tipo, abas) values ('extrato', '[]')$$, '23514', null, 'extrato sem conta não');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from contador_antes), 0, 'a van não lê');
select throws_ok($$insert into contador_antes (tipo, abas) values ('cartao', '[]')$$, '42501', null, 'a van não grava');
reset role;

select * from finish();
rollback;
