-- Giro: o que falta o sócio receber entra no a pagar, igual ao "Ainda pode retirar" de Sócios (Tata 31/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(13);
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

update socio set saldo_desde = '2026-10-01', saldo_inicial = 500;
insert into saldo_conta (empresa_id, mes, saldo, digitado_por) select emp, m::date, 5000, 'a0000000-0000-0000-0000-000000000001' from _v, (values ('2026-10-01'), ('2026-11-01')) x(m);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create function pg_temp.giro(p_mes date) returns jsonb language sql as $$ select giro_empresa(p_mes) -> 'atual' $$;
create function pg_temp.falta(p_mes date) returns numeric language sql as $$ select (pg_temp.giro(p_mes) -> 'socios' -> 0 ->> 'falta')::numeric $$;
create function pg_temp.pode(p_mes date) returns numeric language sql as $$ select (retirada_saldo(p_mes) -> 'socios' -> 0 ->> 'pode_retirar')::numeric $$;

select ok(pg_temp.pode('2026-10-01') > 0, 'outubro: ainda pode retirar');
select is(pg_temp.falta('2026-10-01'), pg_temp.pode('2026-10-01'), 'o giro usa a conta de Sócios');
create temporary table _a as select pg_temp.giro('2026-10-01') as r, pg_temp.pode('2026-10-01') as pode;
do $$ begin perform lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-10', 'distribuicao', 150); end $$;
select is(pg_temp.falta('2026-10-01'), (select pode - 150 from _a), 'o que ele já pegou sai do que falta');
select is((pg_temp.giro('2026-10-01') ->> 'giro')::numeric, (select (r ->> 'giro')::numeric + 150 from _a), 'e o giro sobe na mesma conta');
select is((select (r -> 'a_pagar' ->> 'total')::numeric - (r -> 'a_pagar' ->> 'contas')::numeric - (r -> 'a_pagar' ->> 'boleto_seguintes')::numeric from _a),
          (select pode from _a), 'o total do a pagar inclui o sócio');

-- a escolha "resultado todo" é a retirada extra do mês
do $$ begin perform definir_retirada_extra('50c10000-0000-0000-0000-000000000001', '2026-10-01', 40); end $$;
select is(pg_temp.falta('2026-10-01'), (select pode - 110 from _a), 'pegando a mais do resultado, falta mais');
select is(pg_temp.falta('2026-11-01'), pg_temp.pode('2026-11-01'), 'novembro traz o saldo de outubro, como em Sócios');
select is((select (e -> 'socios' -> 0 ->> 'falta')::numeric from jsonb_array_elements(giro_historico('2026-10-01', '2026-11-01')) with ordinality x(e, i) where i = 2),
          pg_temp.falta('2026-11-01'), 'o histórico tem a mesma conta');

-- pegou a mais: não vira dinheiro da empresa
do $$ begin perform lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-20', 'distribuicao', 5000); end $$;
select ok(pg_temp.falta('2026-10-01') < 0, 'pegou a mais: falta negativa');
select is((pg_temp.giro('2026-10-01') ->> 'giro')::numeric, (select (r ->> 'giro')::numeric + pode from _a), 'e no giro conta zero');

-- parceiro que deposita direto para o sócio: a receber entra e sai no mesmo valor
do $$ begin
  update parceiro set recebe_socio_id = '50c10000-0000-0000-0000-000000000001' where id = '9a000000-0000-0000-0000-000000000001';
  perform gerar_faturas('2026-10-01');
end $$;
select is((pg_temp.giro('2026-10-01') ->> 'parceiro_socio')::numeric, 90.00, 'a receber dos clientes do parceiro vai direto para o sócio');
select is((select (g ->> 'giro')::numeric - (g ->> 'saldo_conta')::numeric - (g ->> 'a_receber')::numeric + (g -> 'a_pagar' ->> 'total')::numeric from pg_temp.giro('2026-10-01') g), 0.00, 'giro = conta + a receber − a pagar');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select giro_empresa('2026-10-01')$$, '42501', null, 'a van não vê o giro');
select * from finish();
rollback;
