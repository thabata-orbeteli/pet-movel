-- U109 · A van lê o CNPJ e a razão social da empresa (faixa "Peça a nota no CNPJ …" do caixa), só da própria empresa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

update empresa set cnpj = '12345678000190', razao_social = 'Empresa Exemplo Ltda'
where id = '00000000-0000-0000-0000-000000000001';
insert into empresa (id, nome, cnpj) values ('00000000-0000-0000-0000-00000000000b', 'Empresa B', '98765432000110');

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select cnpj from empresa limit 1), '12345678000190', 'a van lê o CNPJ da empresa');
select is((select razao_social from empresa limit 1), 'Empresa Exemplo Ltda', 'a van lê a razão social');
select is((select count(*)::int from empresa), 1, 'a van não vê outra empresa');

select * from finish();
rollback;
