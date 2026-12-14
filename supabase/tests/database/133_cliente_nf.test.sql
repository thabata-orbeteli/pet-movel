-- U60 · Nota fiscal do cliente: CPF/CNPJ opcional, conferido pelos dígitos; só o admin lê e grava
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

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

insert into cliente (id, empresa_id, nome, cep) values
  ('c6000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente PF', '01001000'),
  ('c6000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Cliente PJ', '01001000'),
  ('c6000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Cliente sem CPF', '01001000'),
  ('c6000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Cliente inválido', '01001000');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select lives_ok($$insert into cliente_nf (cliente_id, emite_nf, nf_documento, nf_nome)
                  values ('c6000000-0000-0000-0000-000000000001', true, '12345678909', 'Maria')$$,
                'CPF válido aceito');
select lives_ok($$insert into cliente_nf (cliente_id, emite_nf, nf_documento, nf_nome)
                  values ('c6000000-0000-0000-0000-000000000002', true, '11222333000181', 'Empresa Ltda')$$,
                'CNPJ válido aceito');
select lives_ok($$insert into cliente_nf (cliente_id, emite_nf) values ('c6000000-0000-0000-0000-000000000003', true)$$,
                'emite NF sem CPF/CNPJ aceito (opcional)');
select throws_ok($$insert into cliente_nf (cliente_id, emite_nf, nf_documento) values ('c6000000-0000-0000-0000-000000000004', true, '12345678900')$$,
                 '23514', null, 'CPF com dígito errado recusado');
select throws_ok($$insert into cliente_nf (cliente_id, emite_nf, nf_documento) values ('c6000000-0000-0000-0000-000000000004', true, '11222333000100')$$,
                 '23514', null, 'CNPJ com dígito errado recusado');
select throws_ok($$insert into cliente_nf (cliente_id, emite_nf, nf_documento) values ('c6000000-0000-0000-0000-000000000004', true, '123.456.789-09')$$,
                 '23514', null, 'com pontuação recusado (grava só dígitos)');
select throws_ok($$insert into cliente_nf (cliente_id, emite_nf, nf_documento) values ('c6000000-0000-0000-0000-000000000004', true, '1234567890')$$,
                 '23514', null, 'tamanho errado recusado');
select throws_ok($$insert into cliente_nf (cliente_id) values ('c6000000-0000-0000-0000-000000000001')$$,
                 '23505', null, 'uma linha por cliente');
select is((select count(*)::int from cliente_nf where emite_nf), 3, 'admin lê os cadastros de NF');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from cliente_nf), 0, 'van não lê cliente_nf');
select throws_ok($$insert into cliente_nf (cliente_id, emite_nf) values ('c6000000-0000-0000-0000-000000000004', true)$$,
                 '42501', null, 'van não grava');

select * from finish();
rollback;
