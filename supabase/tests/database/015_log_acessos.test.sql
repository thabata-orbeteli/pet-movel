-- R10 · Alterações de acesso pela Edge Function ficam no log com o administrador que pediu
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

select ok(not has_function_privilege('authenticated', 'public.acesso_mudar_ativo(uuid,uuid,boolean)', 'execute'),
  'usuário logado não chama as funções de acesso');

set local role service_role;
select lives_ok($$select acesso_criar('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002',
  'VAN 01', 'Van 1', 'van', (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001'))$$,
  'Edge Function cria o login de van');
select acesso_mudar_ativo('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', false);
select acesso_registrar_senha('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002');
reset role;

select is((select empresa_id from usuario where id = 'a0000000-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-000000000001'::uuid, 'login novo fica na empresa do administrador');
select is(
  (select array_agg(distinct usuario_id) from log_alteracao
    where tabela = 'usuario' and registro_id = 'a0000000-0000-0000-0000-000000000002'),
  array['a0000000-0000-0000-0000-000000000001'::uuid],
  'criação, desativação e troca de senha ficam com o administrador como autor'
);
select ok(exists (select 1 from log_alteracao where registro_id = 'a0000000-0000-0000-0000-000000000002'
                   and campo = 'ativo' and valor_novo = 'false'::jsonb), 'desativação registrada');
select ok(exists (select 1 from log_alteracao where registro_id = 'a0000000-0000-0000-0000-000000000002'
                   and campo = 'senha'), 'troca de senha registrada');

select * from finish();
rollback;
