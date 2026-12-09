-- salvar_cliente: cliente + contatos numa transação, com troca de principal
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin', null);
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', empresa_id, 'VAN 01', 'Van 1', 'van', id
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';

create temporary table _r (chave text primary key, id uuid);
grant all on _r to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into _r values ('cliente', salvar_cliente(
  '{"nome":"Priscila","cep":"09010000","rua":"Rua X","numero":"10","bairro":"Centro","cidade":"Santo André","forma_cobranca":"plano"}',
  '[{"id":"f0000000-0000-0000-0000-000000000001","nome":"Priscila","whatsapp":"+5511988881234","quem_e":"dono",
     "paga":true,"agenda":true,"principal_paga":true,"principal_agenda":true},
    {"id":"f0000000-0000-0000-0000-000000000002","nome":"Marcos","whatsapp":"+5511977774321","quem_e":"familiar",
     "leva_busca":true,"principal_leva_busca":true}]'));

select is((select count(*)::int from cliente where id = (select id from _r where chave = 'cliente')), 1, 'admin cria cliente');
select is((select empresa_id from cliente where id = (select id from _r where chave = 'cliente')),
          '00000000-0000-0000-0000-000000000001'::uuid, 'cliente fica na empresa do admin');
select is((select count(*)::int from contato where cliente_id = (select id from _r where chave = 'cliente')), 2, 'com os 2 contatos');

-- Troca: Marcos passa a ser principal de "paga" no lugar da Priscila, no mesmo salvamento
select lives_ok(format($$select salvar_cliente(
  '{"id":"%s","nome":"Priscila","cep":"09010000","rua":"Rua X","numero":"10"}',
  '[{"id":"f0000000-0000-0000-0000-000000000001","nome":"Priscila","whatsapp":"+5511988881234","quem_e":"dono",
     "paga":true,"agenda":true,"principal_agenda":true},
    {"id":"f0000000-0000-0000-0000-000000000002","nome":"Marcos","whatsapp":"+5511977774321","quem_e":"familiar",
     "paga":true,"leva_busca":true,"principal_paga":true,"principal_leva_busca":true}]')$$, (select id from _r where chave = 'cliente')),
  'troca o principal de um papel sem esbarrar no índice único');

select is((select nome from contato where cliente_id = (select id from _r where chave = 'cliente') and principal_paga), 'Marcos',
          'Marcos virou o principal de paga');
select is((select forma_cobranca::text from cliente where id = (select id from _r where chave = 'cliente')), 'plano',
          'forma de cobrança omitida não muda');

-- Remove a Priscila e acrescenta a portaria
select lives_ok(format($$select salvar_cliente(
  '{"id":"%s","nome":"Priscila","cep":"09010000"}',
  '[{"id":"f0000000-0000-0000-0000-000000000002","nome":"Marcos","whatsapp":"+5511977774321","quem_e":"familiar",
     "paga":true,"agenda":true,"leva_busca":true,"principal_paga":true,"principal_agenda":true,"principal_leva_busca":true},
    {"nome":"Portaria","whatsapp":"+551144445555","quem_e":"portaria","leva_busca":true}]')$$, (select id from _r where chave = 'cliente')),
  'remove e acrescenta contatos');
select is(
  (select array_agg(nome order by nome) from contato where cliente_id = (select id from _r where chave = 'cliente')),
  array['Marcos', 'Portaria'], 'Priscila saiu, Portaria entrou'
);

select throws_ok(
  $$select salvar_cliente('{"nome":"Sem CEP"}', '[]')$$,
  '23514', null, 'cliente novo sem CEP é recusado'
);

select throws_ok(
  $$select salvar_cliente('{"nome":"Dois principais","cep":"09010000"}',
    '[{"nome":"A","whatsapp":"+5511900000001","paga":true,"principal_paga":true},
      {"nome":"B","whatsapp":"+5511900000002","paga":true,"principal_paga":true}]')$$,
  '23505', null, 'dois principais no mesmo papel são recusados'
);

-- Sem principal informado, o primeiro contato de cada papel vira principal
insert into _r values ('sem_principal', salvar_cliente('{"nome":"Sem principal","cep":"09010000"}',
  '[{"nome":"Primeiro","whatsapp":"+5511900000011","paga":true,"agenda":true,"leva_busca":true},
    {"nome":"Segundo","whatsapp":"+5511900000012","paga":true,"leva_busca":true}]'));
select is(
  (select array_agg(nome || ':' || principal_paga || principal_agenda || principal_leva_busca order by nome)
     from contato where cliente_id = (select id from _r where chave = 'sem_principal')),
  array['Primeiro:truetruetrue', 'Segundo:falsefalsefalse'],
  'papel sem principal: o primeiro contato assume'
);
-- Removendo o principal, o que sobra assume
select salvar_cliente(format('{"id":"%s","nome":"Sem principal","cep":"09010000"}', (select id from _r where chave = 'sem_principal'))::jsonb,
  format('[{"id":"%s","nome":"Segundo","whatsapp":"+5511900000012","paga":true,"leva_busca":true}]',
    (select c.id from contato c where c.nome = 'Segundo' and c.cliente_id = (select id from _r where chave = 'sem_principal')))::jsonb);
select is(
  (select principal_paga and principal_leva_busca from contato where cliente_id = (select id from _r where chave = 'sem_principal')),
  true, 'removido o principal, o contato que sobra assume'
);

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok(
  $$select salvar_cliente('{"nome":"Pela van","cep":"09010000"}', '[]')$$,
  '42501', null, 'a van não cadastra cliente'
);

-- U20: endereço comercial grava o nome da empresa; editar como casa apaga
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
insert into _r values ('comercial', salvar_cliente(
  '{"nome":"Loja Z","empresa_nome":"Padaria Bela","cep":"09010000","rua":"Rua Y","numero":"5","forma_cobranca":"na_hora"}', '[]'));
select is((select empresa_nome from cliente where id = (select id from _r where chave = 'comercial')), 'Padaria Bela',
          'comercial grava o nome da empresa');
select lives_ok(format($$select salvar_cliente('{"id":"%s","nome":"Loja Z","cep":"09010000","rua":"Rua Y","numero":"5"}', '[]')$$,
  (select id from _r where chave = 'comercial')), 'muda para casa');
select is((select empresa_nome from cliente where id = (select id from _r where chave = 'comercial')), null,
          'casa fica sem nome da empresa');

reset role;
select * from finish();
rollback;
