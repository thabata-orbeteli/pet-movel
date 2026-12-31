-- Tata 31/12 · O depósito do parceiro para o sócio conta como entrada e como saída do sócio nos relatórios de dinheiro.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);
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



update socio set saldo_desde = '2026-10-01', saldo_inicial = 0;
insert into fatura (empresa_id, cliente_id, mes, total) select emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, '2026-10-01', vl from _v, (values (1, 200), (2, 90)) x(n, vl)
on conflict do nothing;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _antes as select fluxo_caixa('2026-10-01') f, painel_mes('2026-10-15') p, resultado_mes('2026-10-01') r;
select is((select (p #>> '{a_receber,total}')::numeric from _antes), 290::numeric, 'depositando na empresa, o parceiro está no a receber');
do $$ begin update parceiro set recebe_socio_id = '50c10000-0000-0000-0000-000000000001' where id = '9a000000-0000-0000-0000-000000000001'; end $$;
create temporary table _d as select fluxo_caixa('2026-10-01') f, painel_mes('2026-10-15') p;
select is((select jsonb_build_array((f ->> 'entradas')::numeric, (f ->> 'retirada')::numeric, f -> 'saldo') from _d), jsonb_build_array(0, 0.00, (select f -> 'saldo' from _antes)), 'antes de marcar pago, nada entra nem sai');
select is((select (p #>> '{a_receber,total}')::numeric from _d), 290::numeric, 'e continua no a receber');
select is((select valor from retirada_lancamento where mes_parceiro = '2026-10-01'), 90.00, 'na conta do sócio, o depósito vem sozinho como antes');
select is(resultado_mes('2026-10-01') #> '{total,faturamento}', (select r #> '{total,faturamento}' from _antes), 'o faturado já tinha os clientes dele');
-- metade no meio do mês, o resto no mês seguinte
do $$ begin
  perform registrar_pagamento((select id from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000002' and mes = '2026-10-01'), 40, '2026-10-15');
  perform registrar_pagamento((select id from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-10-01'), 200, '2026-10-20');
end $$;
-- o resto vai na fatura de novembro, mês sem nenhum serviço dos clientes do parceiro
reset role;
insert into fatura (empresa_id, cliente_id, mes, total, saldo_anterior) select empresa_id, cliente_id, '2026-11-01', 0, 50 from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000002' and mes = '2026-10-01';
set local role authenticated;
do $$ begin
  perform registrar_pagamento((select id from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000002' and mes = '2026-11-01'), 50, '2026-11-03');
end $$;
select is((select jsonb_build_array((f ->> 'entradas')::numeric, (f ->> 'retirada')::numeric) from fluxo_caixa('2026-10-01') f), '[240.00, 40.00]'::jsonb, 'marcou pago: entra e sai no mesmo valor, no mês do pagamento');
select is((select jsonb_build_array((f ->> 'entradas')::numeric, (f ->> 'retirada')::numeric) from fluxo_caixa('2026-11-01') f), '[50.00, 50.00]'::jsonb, 'pago no mês seguinte conta no mês seguinte');
select is((painel_mes('2026-10-25') ->> 'entradas')::numeric, 240::numeric, 'Painel igual a Entradas e saídas');
do $$ begin update parceiro set recebe_socio_id = null where id = '9a000000-0000-0000-0000-000000000001'; end $$;
select is((select jsonb_build_array((f ->> 'recebido')::numeric, (f ->> 'retirada')::numeric) from fluxo_caixa('2026-10-01') f), '[240.00, 0]'::jsonb, 'voltou a depositar na empresa: a baixa fica na empresa');
-- recebido de antes do app: só no primeiro mês, só no dinheiro
select throws_ok($$select definir_recebido_antes('2026-10-01', 500)$$, '22023', 'Só o primeiro mês do app tem esse lançamento', 'fora do primeiro mês, recusa');
reset role;
update empresa set dados_reais_desde = '2026-10-01';
set local role authenticated;
do $$ begin perform definir_recebido_antes('2026-10-01', 500); end $$;
select is((select jsonb_build_array(f -> 'recebido_antes', (f ->> 'entradas')::numeric, f -> 'primeiro_mes') from fluxo_caixa('2026-10-01') f), '[500.00, 740.00, true]'::jsonb, 'entra no dinheiro do mês');
select is((painel_mes('2026-10-25') ->> 'entradas')::numeric, 740::numeric, 'e no Painel');
select is(resultado_mes('2026-10-01') -> 'total', (select r -> 'total' from _antes), 'o resultado não muda');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select definir_recebido_antes('2026-10-01', 1)$$, '42501', null, 'a van não lança');
select * from finish();
rollback;
