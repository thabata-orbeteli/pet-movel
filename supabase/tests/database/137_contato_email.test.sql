-- Agenda de contatos de e-mail (0178): admin cadastra com grupo; e-mail repetido, maiúsculo ou inválido é recusado.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into contato_email (nome, email, grupo) values ('Fiscal', 'fiscal@contab.com', 'Contabilidade'), ('Folha', 'folha@contab.com', 'Contabilidade');
select is((select count(*)::int from contato_email where grupo = 'Contabilidade'), 2, 'admin cadastra os e-mails da contabilidade no mesmo grupo');
select throws_ok($$insert into contato_email (nome, email) values ('De novo', 'fiscal@contab.com')$$, '23505', null, 'mesmo e-mail duas vezes é recusado');
select throws_ok($$insert into contato_email (nome, email) values ('Maiúsculo', 'Fiscal2@contab.com')$$, '23514', null, 'e-mail tem de vir em minúsculas');
select throws_ok($$insert into contato_email (nome, email) values ('Ruim', 'sem-arroba')$$, '23514', null, 'e-mail inválido é recusado');

select * from finish();
rollback;
