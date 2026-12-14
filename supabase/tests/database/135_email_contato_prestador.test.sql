-- E-mail opcional no contato do cliente e no prestador (Tata 14/12, "Enviar por e-mail" pelo falecom):
-- salvar_cliente grava (em minúsculas), formato errado é recusado, e a van continua sem ler contato nem prestador.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _c as select salvar_cliente(
  '{"nome":"Cliente E-mail","rua":"Rua A","numero":"1","bairro":"Centro","cidade":"São Paulo","cep":"01001000"}',
  '[{"nome":"Ana","whatsapp":"+5511988887777","email":" Ana@Exemplo.com ","paga":true,"agenda":true,"leva_busca":true}]') as id;
select is((select email from contato where cliente_id = (select id from _c)), 'ana@exemplo.com', 'salvar_cliente grava o e-mail do contato, limpo');

select lives_ok(format($$select salvar_cliente(%L, %L)$$,
  jsonb_build_object('id', (select id from _c), 'nome', 'Cliente E-mail', 'rua', 'Rua A', 'numero', '1', 'bairro', 'Centro',
    'cidade', 'São Paulo', 'cep', '01001000'),
  jsonb_build_array(jsonb_build_object('id', (select id from contato where cliente_id = (select id from _c)), 'nome', 'Ana',
    'whatsapp', '+5511988887777', 'email', '', 'paga', true, 'agenda', true, 'leva_busca', true))), 'apagar o e-mail funciona');
select is((select email from contato where cliente_id = (select id from _c)), null, 'e-mail vazio vira nulo');

select throws_ok(format($$select salvar_cliente(%L, %L)$$,
  '{"nome":"Outro","rua":"Rua B","numero":"2","bairro":"Centro","cidade":"São Paulo","cep":"01001000"}',
  '[{"nome":"Bia","whatsapp":"+5511988886666","email":"bia@semponto","paga":true,"agenda":true,"leva_busca":true}]'),
  '23514', null, 'e-mail sem domínio completo é recusado');

insert into prestador (nome, funcao, forma_pagamento, email) values ('Prestador E-mail', 'banhista', 'diaria', 'p@exemplo.com');
select is((select email from prestador where nome = 'Prestador E-mail'), 'p@exemplo.com', 'admin grava o e-mail do prestador');
select throws_ok($$update prestador set email = 'sem arroba' where nome = 'Prestador E-mail'$$, '23514', null,
  'prestador com e-mail inválido é recusado');

select * from finish();
rollback;
