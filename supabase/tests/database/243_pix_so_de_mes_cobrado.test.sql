-- Pix só é sugerido para cobrança de mês anterior ao dele (Tata 31/12): o de dezembro paga novembro, não dezembro
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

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

-- Ana deve só dezembro; Bia deve novembro e dezembro; Caio pagou novembro e deve dezembro; Duda foi cobrada antes, em 10/12
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana Um', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Bia Dois', '09010000'),
  ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Caio Tres', '09010000'),
  ('c1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Duda Quatro', '09010000');
insert into fatura (id, empresa_id, cliente_id, mes, total, saldo_anterior, antecipada_ate) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '2026-12-01', 100, 0, null),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', '2026-11-01', 100, 0, null),
  ('f1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', '2026-12-01', 100, 100, null),
  ('f1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', '2026-11-01', 100, 0, null),
  ('f1000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', '2026-12-01', 100, 100, null),
  ('f1000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000004', '2026-12-01', 100, 0, '2026-12-10');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
-- a baixa entra na fatura mais recente e quita primeiro o mais antigo
select registrar_pagamento('f1000000-0000-0000-0000-000000000005', 100, '2026-12-02', 'comprovante');

select importar_extrato($j$[
  {"data_lancamento":"2026-12-09","data_movimento":"2026-12-09","historico":"CRED PIX CHAVE","documento":"1","valor":101,"saldo":1,"cpf_cnpj":"***.111.111-**","nome":"ANA SILVA"},
  {"data_lancamento":"2026-12-09","data_movimento":"2026-12-09","historico":"CRED PIX CHAVE","documento":"2","valor":102,"saldo":1,"cpf_cnpj":"***.111.112-**","nome":"BIA SILVA"},
  {"data_lancamento":"2026-12-09","data_movimento":"2026-12-09","historico":"CRED PIX CHAVE","documento":"3","valor":103,"saldo":1,"cpf_cnpj":"***.111.113-**","nome":"CAIO SILVA"},
  {"data_lancamento":"2026-12-09","data_movimento":"2026-12-09","historico":"CRED PIX CHAVE","documento":"4","valor":104,"saldo":1,"cpf_cnpj":"***.111.114-**","nome":"DUDA SILVA"},
  {"data_lancamento":"2026-12-11","data_movimento":"2026-12-11","historico":"CRED PIX CHAVE","documento":"5","valor":105,"saldo":1,"cpf_cnpj":"***.111.114-**","nome":"DUDA SILVA"},
  {"data_lancamento":"2027-01-05","data_movimento":"2027-01-05","historico":"CRED PIX CHAVE","documento":"6","valor":106,"saldo":1,"cpf_cnpj":"***.111.111-**","nome":"ANA SILVA"}
]$j$::jsonb);
select classificar_extrato(id, 'cliente', false) from extrato_linha where tipo <> 'cliente';

create temporary table _a as select em_aberto_com_pix() as r;
create function pg_temp.docs(p_cliente text) returns text language sql as $$
  select string_agg(l.documento, ',' order by l.documento)
  from _a, jsonb_array_elements(r -> 'clientes') x, jsonb_array_elements(x -> 'pix') p
  join extrato_linha l on l.id = (p ->> 'linha_id')::uuid
  where x ->> 'cliente' = p_cliente $$;
select is(pg_temp.docs('Ana Um'), '6', 'deve dezembro: só o Pix de janeiro, não o de dezembro');
select is(pg_temp.docs('Bia Dois'), '2', 'ainda deve novembro: o Pix de dezembro vale');
select is(pg_temp.docs('Caio Tres'), null, 'novembro quitado: o Pix de dezembro não é de dezembro');
select is(pg_temp.docs('Duda Quatro'), '5', 'cobrança antecipada em 10/12: só Pix desde esse dia');
select is((select (r ->> 'sem_pix')::int from _a), 1, 'Caio conta como em aberto sem Pix');

create temporary table _s as
  select l.documento as doc, x -> 'sugestoes' -> 'candidatos' as c
  from jsonb_array_elements(extrato_clientes_mes('2026-12-01')) x join extrato_linha l on l.id = (x ->> 'linha_id')::uuid;
select is((select jsonb_array_length(c) from _s where doc = '1'), 0, 'na linha: Ana não é sugerida em dezembro');
select is((select jsonb_array_length(c) from _s where doc = '2'), 1, 'na linha: Bia é sugerida');
select is((select jsonb_array_length(c) from _s where doc = '4'), 0, 'na linha: antes da cobrança antecipada, não');
select is((select jsonb_array_length(extrato_clientes_mes('2027-01-01') -> 0 -> 'sugestoes' -> 'candidatos')), 1, 'na linha: em janeiro, Ana é sugerida');

select * from finish();
rollback;
