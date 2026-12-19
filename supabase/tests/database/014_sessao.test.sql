-- R03 · Sessão encerrada (senha trocada, celular perdido) bloqueia na hora, mesmo com token ainda válido
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', empresa_id, 'VAN 01', 'Van 1', 'van', id
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente', '09010000');
insert into atendimento (empresa_id, data, van_id, cliente_id)
select empresa_id, priv.hoje(), id, 'c1000000-0000-0000-0000-000000000001'
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select ok((select count(*) from cliente) > 0, 'com a sessão aberta, a van lê');
select ok((select count(*) from usuario) = 1, 'e vê o próprio usuário');

-- Token sem session_id (forjado ou antigo) não vale
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from cliente), 0, 'token sem sessão não lê nada');

-- Sessão de outro usuário não serve
reset role;
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000009', 'outro@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000009');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000009"}';
select is((select count(*)::int from cliente), 0, 'session_id de outro usuário não vale');

-- Sessão vencida (not_after no passado) não vale
reset role;
update auth.sessions set not_after = now() - interval '1 minute' where id = 'e0000000-0000-0000-0000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from cliente), 0, 'sessão vencida não lê');
reset role;
update auth.sessions set not_after = null where id = 'e0000000-0000-0000-0000-000000000002';
set local role authenticated;

-- A senha foi trocada: a sessão some, o token continua o mesmo
reset role;
select encerrar_sessoes('a0000000-0000-0000-0000-000000000002');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from cliente), 0, 'depois de encerrar a sessão, o mesmo token não lê clientes');
select is((select count(*)::int from usuario), 0, 'nem o próprio usuário');
select is((select count(*)::int from van), 0, 'nem as vans');

reset role;
select * from finish();
rollback;
