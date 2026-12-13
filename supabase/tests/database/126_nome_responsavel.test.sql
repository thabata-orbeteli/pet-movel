-- U41 · Nome do responsável: a van lê o da própria empresa (para os textos sem sinal), não altera e não vê outra empresa;
-- a linha da empresa continua sem campo de preço, comissão ou valor (o que a van nunca pode ler).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Adm', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
insert into empresa (id, nome, nome_responsavel) values ('00000000-0000-0000-0000-00000000000b', 'Empresa B', 'Beto');

select is((select nome_responsavel from empresa where id = '00000000-0000-0000-0000-000000000001'), 'Carlos',
          'o seed põe "Carlos" como responsável');
select throws_ok($$update empresa set nome_responsavel = '   ' where id = '00000000-0000-0000-0000-000000000001'$$,
                 '23514', null, 'nome só com espaços é recusado (vazio é nulo)');
select is((select count(*)::int from information_schema.columns
           where table_schema = 'public' and table_name = 'empresa'
             and column_name ~ '(preco|valor|comiss|salario|custo)'), 0,
          'a linha da empresa (que a van lê) não tem preço, valor, comissão nem custo');

-- van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select nome_responsavel from empresa), 'Carlos', 'a van lê o nome do responsável da própria empresa');
select is((select count(*)::int from empresa where id = '00000000-0000-0000-0000-00000000000b'), 0,
          'a van não vê a linha de outra empresa');
update empresa set nome_responsavel = 'Outro';
select is((select nome_responsavel from empresa), 'Carlos', 'a van não altera o nome do responsável');

-- admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update empresa set nome_responsavel = null;
select is((select nome_responsavel from empresa), null, 'o admin pode deixar vazio ("o administrador" na tela)');
update empresa set nome_responsavel = 'Ana';
select is((select nome_responsavel from empresa), 'Ana', 'o admin muda o nome do responsável');

select * from finish();
rollback;
