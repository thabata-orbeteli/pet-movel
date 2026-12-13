-- U53 · Bairros cadastrados à mão: só o admin; repetido com acento/maiúscula diferente não duplica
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
select lives_ok($$insert into bairro_atendido (bairro, cidade, cep) values ('Jardim São Caetano', 'São Caetano do Sul', '09581000')$$,
                'admin cadastra bairro');
select throws_ok($$insert into bairro_atendido (bairro, cidade) values ('  JARDIM sao  caetano ', 'Sao Caetano do Sul')$$,
                 '23505', null, 'repetido com acento, maiúscula e espaços diferentes não duplica');
select lives_ok($$insert into bairro_atendido (bairro, cidade) values ('Jardim São Caetano', 'Santo André')$$,
                'mesmo bairro em outra cidade entra');
select is((select count(*)::int from bairro_atendido), 2, 'admin lê os bairros');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from bairro_atendido), 0, 'van não lê bairro_atendido');
select throws_ok($$insert into bairro_atendido (bairro, cidade) values ('Centro', 'Santo André')$$,
                 '42501', null, 'van não cadastra');

select * from finish();
rollback;
