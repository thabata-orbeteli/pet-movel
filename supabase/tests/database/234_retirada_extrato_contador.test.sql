-- Tata 30/12 · Retirada do sócio, etapa 2: extrato separa o Pix do sócio, contador não conta duas vezes, parceiro que
-- deposita na conta do sócio e clientes dele fora do valor da nota.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(21);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Admin', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
create temporary table _v as select '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao, (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as cat;

insert into socio (id, empresa_id, nome, cpf, pro_labore, retirada_padrao)
values ('50c10000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '12345678909', 300, 1000);
-- 1 financiamento (sócia paga), 2 aluguel (empresa)
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, pago_em, forma_pagamento, acerto, acerto_socio_id)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-10-05', '2026-10-01', cat, ds, vl, 'todas', 'despesa', '2026-10-05', '2026-10-05', 'boleto', ac, so::uuid
from _v, (values (1, 'Financiamento', 400, 'socio_paga', '50c10000-0000-0000-0000-000000000001'), (2, 'Aluguel', 100, null, null)) x(n, ds, vl, ac, so);
-- dois clientes: Bia (nota própria) e Caio, do parceiro que cobra por fora (mesmo com "Emitir NF")
insert into cliente (id, empresa_id, nome, cep) select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000'
from _v, (values (1, 'Bia'), (2, 'Caio')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P' from _v, generate_series(1, 2) n;
insert into cliente_nf (empresa_id, cliente_id, emite_nf) select emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, true from _v, generate_series(1, 2) n;
insert into parceiro (id, empresa_id, nome, tipo) select '9a000000-0000-0000-0000-000000000001', emp, 'Parceiro X', 'clientes' from _v;
insert into parceiro (id, empresa_id, nome, tipo) select '9a000000-0000-0000-0000-000000000002', emp, 'Comissão Y', 'comissao' from _v;
insert into cliente_parceiro (empresa_id, cliente_id, parceiro_id) select emp, 'c1000000-0000-0000-0000-000000000002', '9a000000-0000-0000-0000-000000000001' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-10-06', v1, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, n, 'finalizado', now() from _v, generate_series(1, 2) n;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid, ('be000000-0000-0000-0000-00000000000' || n)::uuid, banho, true from _v, generate_series(1, 2) n;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, ('17000000-0000-0000-0000-00000000000' || n)::uuid, vl, vl from _v, (values (1, 200), (2, 90)) x(n, vl);
insert into extrato_linha (id, empresa_id, conta_id, mes, data_lancamento, data_movimento, historico, valor, cpf_cnpj, nome, chave, tipo)
select 'e1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', c.id, '2026-10-01', '2026-10-02', '2026-10-02', 'DEB PIX CHAVE', -1200, '***.456.789-**', 'ANA', 'k1', 'retirada_socio'
from conta_bancaria c where c.empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _l as select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-01', 'distribuicao', 1200, null,
  '[{"tipo":"conta","lancamento_id":"1f000000-0000-0000-0000-000000000001"},{"tipo":"reserva","valor":100}]') as id;

-- extrato
create temporary table _e as select extrato_mes('2026-10-01') as r;
select is((select jsonb_build_array(l -> 'retirada' -> 'dele', l -> 'retirada' -> 'data', jsonb_array_length(l -> 'retirada' -> 'partes'))
           from _e, jsonb_array_elements(r -> 'linhas') l), '[700.00, "2026-10-01", 2]'::jsonb, 'Pix do sócio separado: 700 dele, 400 + 100 da empresa');
select is((select jsonb_agg(i ->> 'descricao') from _e, jsonb_array_elements(r -> 'sem_ligacao') i), '["Aluguel"]'::jsonb,
          'conta paga pela sócia não aparece como falta no banco');
select throws_like($$select ligar_extrato('e1000000-0000-0000-0000-000000000001', '[{"tipo":"lancamento","id":"1f000000-0000-0000-0000-000000000002"}]')$$,
                   '%Retirada dos sócios%', 'Pix do sócio não se liga a despesa');
select is((select count(*)::int from extrato_regra), 0, 'nenhuma regra gravada');
-- um Pix só, lançado em dois (pró-labore + distribuição) no mesmo dia: reconhece e não pede para lançar de novo
reset role;
insert into extrato_linha (id, empresa_id, conta_id, mes, data_lancamento, data_movimento, historico, valor, cpf_cnpj, nome, chave, tipo)
select 'e1000000-0000-0000-0000-000000000002', empresa_id, conta_id, '2026-09-01', '2026-09-02', '2026-09-02', historico, -1000, cpf_cnpj, nome, 'k2', tipo
from extrato_linha where chave = 'k1';
set local role authenticated;
do $$ begin
  perform lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-09-02', 'pro_labore', 300);
  perform lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-09-02', 'distribuicao', 700, null, '[{"tipo":"conta","descricao":"Banhista","valor":150}]');
end $$;
select is((select jsonb_build_array(l -> 'retirada' -> 'valor', l -> 'retirada' -> 'dele') from jsonb_array_elements(extrato_mes('2026-09-01') -> 'linhas') l),
          '[1000.00, 850.00]'::jsonb, 'um Pix só = pró-labore + distribuição do dia');
select is((select x -> 'no_extrato' from jsonb_array_elements(retirada_saldo('2026-09-01') -> 'socios') x), '[]'::jsonb, 'e não pede para lançar de novo');
do $$ begin perform apagar_retirada(id) from retirada_lancamento where data = '2026-09-02'; end $$;
reset role;
delete from extrato_linha where chave = 'k2';
set local role authenticated;
-- mesmo com o tipo trocado à mão, o sócio não vira fornecedor nas próximas importações
reset role;
update extrato_linha set tipo = 'outra_saida';
delete from extrato_regra where true;
set local role authenticated;
select lives_ok($$select ligar_extrato('e1000000-0000-0000-0000-000000000001', '[{"tipo":"lancamento","id":"1f000000-0000-0000-0000-000000000002"}]')$$, 'com o tipo trocado, liga');
select is((select count(*)::int from extrato_regra), 0, 'e não aprende o sócio como fornecedor');

-- contador
create temporary table _p as select pagamentos_contador('2026-10-01') as r;
select is((select jsonb_agg(l ->> 'descricao') from _p, jsonb_array_elements(r -> 'linhas') l), '["Aluguel"]'::jsonb,
          'conta da empresa que a sócia paga não vai para o contador (Tata 30/12)');
select is((select jsonb_build_array(r -> 'total', r -> 'total_socio') from _p), '[100.00, 0]'::jsonb, 'nem entra no total');
reset role;
update lancamento_financeiro set nf = '77' where descricao = 'Financiamento' and mes = '2026-10-01';
set local role authenticated;
select is((select jsonb_build_array(r -> 'total', r -> 'total_socio', l -> 'pago_por_socio') from (select pagamentos_contador('2026-10-01') r) s,
           jsonb_array_elements(r -> 'linhas') l where l ->> 'nf' = '77'),
          '[500.00, 400.00, "Ana · dentro da retirada de 01/10"]'::jsonb, 'com NF vai, marcada, com o total à parte');
reset role;
update lancamento_financeiro set nf = null where descricao = 'Financiamento' and mes = '2026-10-01';
set local role authenticated;

-- nota fiscal
create temporary table _n as select notas_fiscais_mes('2026-10-01') as r;
select is((select r -> 'fora' from _n), '[{"valor": 90.00, "clientes": 1, "parceiro": "Parceiro X"}]'::jsonb, 'cliente do parceiro em linha própria');
select is((select jsonb_build_array(r -> 'total', r -> 'sem_tomador', jsonb_array_length(r -> 'notas')) from _n), '[200.00, 0.00, 1]'::jsonb,
          'fora do total e das notas');

-- depósito do parceiro na conta da sócia
select lives_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-10', 'distribuicao', 90, null, null, '9a000000-0000-0000-0000-000000000001')$$, 'lança o depósito do parceiro');
create temporary table _s as select x from (select retirada_saldo('2026-10-01') r) s, jsonb_array_elements(r -> 'socios') x;
select is((select jsonb_build_array(x -> 'retirado', x -> 'dele', x -> 'de_parceiro') from _s), '[1290.00, 790.00, 90.00]'::jsonb, 'conta como recebido pela sócia');
select is((select jsonb_build_array(valor, transferido) from retirada_socio_mes where mes = '2026-10-01'), '[790.00, 1200.00]'::jsonb,
          'o transferido pela empresa (recibo) não muda');
select is((select l ->> 'parceiro' from _s, jsonb_array_elements(x -> 'lancamentos') l where (l ->> 'valor')::numeric = 90), 'Parceiro X', 'mostra de quem veio');
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-10', 'pro_labore', 90, null, null, '9a000000-0000-0000-0000-000000000001')$$, '22023', null, 'não é pró-labore');
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-10', 'distribuicao', 90, null, null, '9a000000-0000-0000-0000-000000000002')$$, '22023', null, 'parceiro de comissão não');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-10', 'distribuicao', 90, null, null, '9a000000-0000-0000-0000-000000000001')$$, '42501', null, 'van não lança');
select throws_ok($$select notas_fiscais_mes('2026-10-01')$$, '42501', null, 'van não vê a nota');
select * from finish();
rollback;
