-- Baixa do cliente pelo extrato (U38, Thábata 12/12): entrada de cliente vira pagamento da fatura dele (origem
-- carlos, data do movimento); lembra o pagador; depósito de vários clientes; não conta de novo na NF; van não lê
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
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana Exemplo', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Bruno Exemplo', '09010000');
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga) values
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'José Pagador', '+5511999990001', true);
insert into fatura (id, empresa_id, cliente_id, mes, total) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '2026-11-01', 300),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', '2026-11-01', 200);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select importar_extrato($j$[
  {"data_lancamento":"2026-11-10","data_movimento":"2026-11-10","historico":"CRED PIX CHAVE","documento":"800001","valor":300,"saldo":300,"cpf_cnpj":"***.111.222-**","nome":"JOSE PAGADOR"},
  {"data_lancamento":"2026-11-12","data_movimento":"2026-11-12","historico":"DEP DINHEIRO","documento":"800002","valor":150,"saldo":450,"cpf_cnpj":"","nome":""},
  {"data_lancamento":"2026-11-20","data_movimento":"2026-11-20","historico":"CRED PIX CHAVE","documento":"800003","valor":50,"saldo":500,"cpf_cnpj":"***.111.222-**","nome":"JOSE PAGADOR"}
]$j$::jsonb);
-- as entradas são de cliente (o Carlos marca)
select classificar_extrato(id, 'cliente', false) from extrato_linha where tipo <> 'cliente';

create temporary table _s as select x from jsonb_array_elements(extrato_clientes_mes('2026-11-01')) x;
select is((select (x ->> 'sugerido')::uuid from _s where (x ->> 'linha_id')::uuid = (select id from extrato_linha where documento = '800001')),
          'c1000000-0000-0000-0000-000000000001'::uuid, 'sugere o cliente pelo nome do Pix (contato que paga, sem acento)');

select is(baixa_cliente_extrato((select id from extrato_linha where documento = '800001'),
          '[{"cliente_id":"c1000000-0000-0000-0000-000000000001","valor":300}]'), 1, 'Pix ligado ao cliente');
select is((select array[valor::text, data::text, origem] from pagamento where fatura_id = 'f1000000-0000-0000-0000-000000000001'),
          array['300.00', '2026-11-10', 'carlos'], 'vira pagamento da fatura (origem carlos, data do movimento)');
select is(saldo_fatura('f1000000-0000-0000-0000-000000000001'), 0::numeric, 'fatura quitada');
select is((select cliente_id from extrato_regra where pessoa = '***.111.222-**|JOSE PAGADOR'),
          'c1000000-0000-0000-0000-000000000001'::uuid, 'lembra o pagador');

-- depósito em dinheiro de dois clientes
select throws_ok(format($$select baixa_cliente_extrato(%L, '[{"cliente_id":"c1000000-0000-0000-0000-000000000002","valor":100},{"cliente_id":"c1000000-0000-0000-0000-000000000001","valor":60}]')$$,
  (select id from extrato_linha where documento = '800002')), '22023', null, 'soma maior que a entrada recusa');
select is(baixa_cliente_extrato((select id from extrato_linha where documento = '800002'),
          '[{"cliente_id":"c1000000-0000-0000-0000-000000000002","valor":150}]'), 1, 'depósito em dinheiro dá baixa');
select throws_ok(format($$select baixa_cliente_extrato(%L, '[{"cliente_id":"c1000000-0000-0000-0000-000000000002","valor":10}]')$$,
  (select id from extrato_linha where documento = '800002')), '22023', 'Esta entrada já deu baixa: desfaça antes de mudar', 'não dá baixa duas vezes');

-- o próximo Pix do mesmo pagador já vem sugerido pela regra
select is((select (x ->> 'sugerido')::uuid from jsonb_array_elements(extrato_clientes_mes('2026-11-01')) x
           where (x ->> 'linha_id')::uuid = (select id from extrato_linha where documento = '800003')),
          'c1000000-0000-0000-0000-000000000001'::uuid, 'próximo Pix do pagador vem sugerido');

-- D-169: Pix maior que o saldo (fatura já quitada) vira crédito do cliente
select is(baixa_cliente_extrato((select id from extrato_linha where documento = '800003'),
          '[{"cliente_id":"c1000000-0000-0000-0000-000000000001","valor":50}]'), 1, 'Pix com a fatura quitada é aceito');
select is(saldo_fatura('f1000000-0000-0000-0000-000000000001'), -50::numeric, 'a sobra vira crédito (saldo negativo)');

-- não conta de novo no valor da NF: clientes = só as linhas do banco
select is((extrato_mes('2026-11-01') -> 'resumo' ->> 'clientes')::numeric, 500::numeric, 'valor de clientes não dobra');

-- desfazer estorna o pagamento
select is(desfazer_baixa_extrato((select id from extrato_linha where documento = '800002')), 1, 'desfaz a baixa');
select is(saldo_fatura('f1000000-0000-0000-0000-000000000002'), 200::numeric, 'pagamento estornado, saldo volta');

-- a van não lê nem dá baixa
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from extrato_cliente), 0, 'van não lê as baixas');
select throws_ok($$select extrato_clientes_mes('2026-11-01')$$, '42501', null, 'van não vê sugestões');

select * from finish();
rollback;
