-- Boleto lançado depois do extrato: a NF é sugerida ao abrir a tela; ligação mexida à mão não volta (Tata 31/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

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

insert into fornecedor (id, empresa_id, nome, cnpj) values
  ('d1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Distribuidora', '11222333000181');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select importar_extrato($j$[
  {"data_lancamento":"2026-12-10","data_movimento":"2026-12-10","historico":"PAG BOLETO","documento":"1","valor":-150,"saldo":1,"cpf_cnpj":"11222333000181","nome":"DISTRIBUIDORA LTDA"}
]$j$::jsonb);
create function pg_temp.l() returns jsonb language sql as $$ select extrato_mes('2026-12-01') -> 'linhas' -> 0 $$;
select is(procurar_notas_extrato('2026-12-01'), 0, 'boleto ainda não lançado: nada a sugerir');
reset role;
insert into lancamento_financeiro (empresa_id, tipo, categoria_id, valor, data, mes, pago_em, vencimento, forma_pagamento, fornecedor_id, nf, descricao, divisao)
select '00000000-0000-0000-0000-000000000001', 'despesa', (select id from categoria_gasto order by rotulo limit 1), 150,
       '2026-12-10', '2026-12-01', '2026-12-10', '2026-12-10', 'boleto', 'd1000000-0000-0000-0000-000000000001', '777', 'Shampoo', 'todas';
set local role authenticated;
select is(procurar_notas_extrato('2026-12-01'), 1, 'boleto lançado depois: acha');
select is(pg_temp.l() ->> 'nf_efetiva', '777', 'a NF do boleto aparece na linha');
select is((pg_temp.l() ->> 'pendente')::boolean, false, 'não fica mais pendente');
select ligar_extrato((pg_temp.l() ->> 'id')::uuid, '[]'::jsonb);
select is(procurar_notas_extrato('2026-12-01'), 0, 'ligação tirada à mão não volta sozinha');
select is(jsonb_array_length(pg_temp.l() -> 'vinculos'), 0, 'continua sem ligação');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select procurar_notas_extrato('2026-12-01')$$, '42501', null, 'van não chama');
select * from finish();
rollback;
