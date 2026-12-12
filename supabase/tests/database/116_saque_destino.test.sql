-- Saque com destino (U37, Thábata 12/12): a linha de saque do extrato se divide em destinos (caixa de uma van,
-- compra, outro) além da ligação de sempre ao pagamento; só o administrador; a van não lê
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

create temporary table _v as select (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as van1;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select importar_extrato($j$[
  {"data_lancamento":"2026-11-10","data_movimento":"2026-11-10","historico":"SAQUE ATM","documento":"900001","valor":-500,"saldo":-500,"cpf_cnpj":"","nome":""},
  {"data_lancamento":"2026-11-11","data_movimento":"2026-11-11","historico":"PIX ENVIADO","documento":"900002","valor":-80,"saldo":-580,"cpf_cnpj":"11222333000181","nome":"LOJA EXEMPLO"}
]$j$::jsonb);

select lives_ok(format($$select destinos_saque(%L, jsonb_build_array(
    jsonb_build_object('tipo', 'caixa_van', 'van_id', %L, 'valor', 300),
    jsonb_build_object('tipo', 'outro', 'texto', 'Troco do gerador', 'valor', 200)))$$,
  (select id from extrato_linha where documento = '900001'), (select van1 from _v)), 'saque dividido em dois destinos');

create temporary table _m as select x from jsonb_array_elements(extrato_mes('2026-11-01') -> 'linhas') x
where x ->> 'documento' = '900001';
select is((select (x ->> 'saque')::boolean from _m), true, 'linha de saque é reconhecida');
select is((select sum((d ->> 'valor')::numeric) from _m, jsonb_array_elements(x -> 'destinos') d), 500::numeric,
          'os dois destinos somam o valor do saque');
select is((select d ->> 'van' from _m, jsonb_array_elements(x -> 'destinos') d where d ->> 'tipo' = 'caixa_van'), 'Van 1',
          'destino caixa da van traz o nome da van');

select throws_ok(format($$select destinos_saque(%L, '[{"tipo":"outro","valor":10}]')$$,
  (select id from extrato_linha where documento = '900001')), '22023', 'Diga o que foi o destino', 'outro sem texto recusa');
select throws_ok(format($$select destinos_saque(%L, '[{"tipo":"compra","valor":80}]')$$,
  (select id from extrato_linha where documento = '900002')), '22023', 'Destino só vale para linha de saque', 'só linha de saque');

-- a van não lê nem grava
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from extrato_saque_destino), 0, 'van não lê os destinos');
select throws_ok(format($$select destinos_saque(%L, '[]')$$, (select id from extrato_linha limit 1)), '42501', null,
                 'van não grava destinos');

-- apagar o extrato do mês apaga os destinos junto
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select apagar_extrato_mes('2026-11-01', (select id from conta_bancaria limit 1));
reset role;
select is((select count(*)::int from extrato_saque_destino), 0, 'apagar o extrato apaga os destinos');

select * from finish();
rollback;
