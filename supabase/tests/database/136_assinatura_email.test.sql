-- Assinatura do e-mail (0177): o admin grava; vazio demais ou longo demais é recusado; a van não muda.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

update empresa set assinatura_email = E'Carlos\nStudio Pet Móvel';
select is((select assinatura_email from empresa where id = '00000000-0000-0000-0000-000000000001'), E'Carlos\nStudio Pet Móvel', 'admin grava a assinatura');
select throws_ok($$update empresa set assinatura_email = ''$$, '23514', null, 'assinatura vazia é recusada (use nulo)');
select throws_ok(format('update empresa set assinatura_email = %L', repeat('x', 1001)), '23514', null, 'assinatura longa demais é recusada');

select * from finish();
rollback;
