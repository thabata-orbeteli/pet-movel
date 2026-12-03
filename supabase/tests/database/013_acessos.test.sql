-- encerrar_sessoes: só a chave de serviço executa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values
  (gen_random_uuid(), 'a0000000-0000-0000-0000-000000000002'),
  (gen_random_uuid(), 'a0000000-0000-0000-0000-000000000002');

select ok(not has_function_privilege('authenticated', 'public.encerrar_sessoes(uuid)', 'execute'),
  'usuário logado não encerra sessões');
select ok(not has_function_privilege('anon', 'public.encerrar_sessoes(uuid)', 'execute'),
  'visitante não encerra sessões');

set local role service_role;
select is(encerrar_sessoes('a0000000-0000-0000-0000-000000000002'), 2, 'chave de serviço encerra as 2 sessões');
reset role;
select is((select count(*)::int from auth.sessions where user_id = 'a0000000-0000-0000-0000-000000000002'), 0,
  'não sobra sessão aberta');

select * from finish();
rollback;
