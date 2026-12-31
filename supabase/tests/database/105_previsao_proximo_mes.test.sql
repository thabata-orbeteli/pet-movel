-- U29 · Previsão do próximo mês: agenda (já criada e ainda não projetada) × preço vigente, meta e contas a pagar
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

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

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;

-- Ana (Rex, banho 100 pelo preço do cliente): agenda fixa toda segunda na Van 1 (jan/27: 4, 11, 18, 25)
insert into cliente (id, empresa_id, nome, cep) select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000'
from _v, (values (1, 'Ana'), (2, 'Bia')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, nome, cao, 'P'
from _v, (values (1, 'Rex'), (2, 'Tom')) x(n, nome);
insert into preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho, 100 from _v;
insert into recorrencia (id, empresa_id, cliente_id, frequencia, dia_semana, van_id, posicao, vigencia_inicio)
select 'ec000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'semanal', 1, van1, 1, '2026-12-01' from _v;
insert into recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id)
select emp, 'ec000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho from _v;
-- 11/01 movido para 12/01 na Van 2; 18/01 cancelado pelo Carlos; Bia avulsa em 05/01 sem preço
insert into atendimento (id, empresa_id, data, data_projetada, van_id, cliente_id, ordem, situacao, recorrencia_id, origem)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, dp::date, case v when 1 then van1 else van2 end,
       ('c1000000-0000-0000-0000-00000000000' || c)::uuid, 1, s::situacao_atendimento,
       case when dp is not null then 'ec000000-0000-0000-0000-000000000001'::uuid end,
       case when dp is not null then 'projetado' else 'manual' end::origem_atendimento
from _v, (values (1, '2027-01-12', '2027-01-11', 2, 1, 'agendado'), (2, '2027-01-18', '2027-01-18', 1, 1, 'cancelado'),
                 (3, '2027-01-05', null, 1, 2, 'agendado')) x(n, d, dp, v, c, s);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid, ('be000000-0000-0000-0000-00000000000' || p)::uuid, banho
from _v, (values (1, 1), (2, 1), (3, 2)) x(a, p);

-- contas: Aluguel (fixa, dia 10, ainda não gerada) 1000; Internet (fixa, dia 15) já gerada 200, não paga;
-- outra paga em janeiro (fora); fatura do cartão de dezembro vencendo 20/01 (300); fatura de fevereiro (fora)
insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, dia_vencimento)
select ('cf000000-0000-0000-0000-00000000000' || n)::uuid, emp, d, contador, valor, dia
from _v, (values (1, 'Aluguel', 1000, 10), (2, 'Internet', 200, 15)) x(n, d, valor, dia);
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, pago_em, forma_pagamento, conta_fixa_id)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2027-01-15', '2027-01-01', contador, d, valor, 'todas', 'despesa',
       '2027-01-15', p::date, case when p is not null then 'pix' end, cf::uuid
from _v, (values (1, 'Internet', 200, null, 'cf000000-0000-0000-0000-000000000002'), (2, 'Já paga', 50, '2026-12-10', null)) x(n, d, valor, p, cf);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, ('1f000000-0000-0000-0000-00000000000' || n)::uuid, van1, valor from _v, (values (1, 200), (2, 50)) x(n, valor);
insert into fatura_cartao (empresa_id, mes, vencimento, total)
select emp, m::date, v::date, t from _v, (values ('2026-12-01', '2027-01-20', 300), ('2027-01-01', '2027-02-20', 999)) x(m, v, t);
insert into meta_mes (empresa_id, mes, meta_digitada) select emp, '2027-01-01', 5000 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select previsao_proximo_mes(null, '2026-12-10') as r;

select is((select r ->> 'mes' from _r), '2027-01-01', 'mês padrão: o seguinte ao de hoje');
select is((select (r -> 'faturamento') - 'vans' from _r),
          '{"total": 300, "atendimentos": 4, "atendimentos_projetados": 2, "atendimentos_fixos": 3, "itens": 4, "sem_preco": 1}'::jsonb,
          'faturamento: 04 e 25 projetados + 12 movido = 300; 11 e 18 não contam; Bia sem preço');
select is((select jsonb_agg(jsonb_build_array(x ->> 'nome', (x ->> 'faturamento')::numeric, (x ->> 'atendimentos')::int) order by x ->> 'nome')
           from _r, jsonb_array_elements(r -> 'faturamento' -> 'vans') x where x ->> 'nome' in ('Van 1', 'Van 2')),
          '[["Van 1", 200, 3], ["Van 2", 100, 1]]'::jsonb, 'por van');
select is((select (r ->> 'meta')::numeric || ' ' || (r ->> 'diferenca_meta')::numeric from _r), '5000.00 -4700.00', 'meta e diferença');
select is((select jsonb_agg(jsonb_build_array(c ->> 'origem', c ->> 'vencimento', c ->> 'descricao', (c ->> 'valor')::numeric, (c ->> 'previsto')::boolean))
           from _r, jsonb_array_elements(r -> 'contas') c),
          '[["conta_fixa", "2027-01-10", "Aluguel", 1000, true], ["conta_fixa", "2027-01-15", "Internet", 200, false],
            ["fatura", "2027-01-20", "Fatura do cartão 12/2026", 300, false]]'::jsonb,
          'contas: fixa não gerada, gerada não paga (sem contar duas vezes), fatura; paga e de fevereiro fora');
select is((select (r ->> 'contas_total')::numeric || ' ' || (r ->> 'saldo')::numeric from _r), '1500.00 -1200.00', 'total das contas e saldo');

-- mês escolhido: fevereiro (só projeção: 4 segundas = 400) e a fatura de fevereiro
select is((select (r -> 'faturamento' ->> 'total')::numeric || ' ' || (r ->> 'contas_total')::numeric
           from (select previsao_proximo_mes('2027-02-01', '2026-12-10') r) s), '400.00 2199.00', 'fevereiro: 4 segundas; fatura 999 + fixas');

-- contas fixas previstas (Tata 31/12)
select is((select jsonb_agg(jsonb_build_array(c ->> 'descricao', c ->> 'vencimento', (c ->> 'valor')::numeric))
           from jsonb_array_elements(contas_fixas_previstas('2027-02-01')) c),
          '[["Aluguel", "2027-02-10", 1000], ["Internet", "2027-02-15", 200]]'::jsonb, 'fevereiro: as duas fixas previstas');
select is((select jsonb_agg(c ->> 'descricao') from jsonb_array_elements(contas_fixas_previstas('2027-01-01')) c),
          '["Aluguel"]'::jsonb, 'janeiro: a que já virou conta não repete');
reset role;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento)
select emp, '2027-02-08', '2027-02-01', contador, 'aluguel ', 1100, 'todas', 'despesa', '2027-02-08' from _v;
update conta_fixa set comeca_em = '2027-03-01' where descricao = 'Internet';
set local role authenticated;
select is(contas_fixas_previstas('2027-02-01'), '[]'::jsonb, 'lançada à mão no mês e "começa em" depois: fora');
select is((select (r ->> 'contas_total')::numeric from (select previsao_proximo_mes('2027-02-01', '2026-12-10') r) s), 2099.00,
          'previsão: aluguel lançado à mão não soma duas vezes');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select previsao_proximo_mes()$$, '42501', null, 'a van não chama');
select throws_ok($$select contas_fixas_previstas('2027-02-01')$$, '42501', null, 'a van não vê as contas fixas');
reset role;
select is((select count(*)::int from atendimento where data >= '2027-01-01'), 3, 'a previsão não cria atendimento');

-- estimativas (Tata 31/12): prestadores, DAS e gastos do caixa entram na sobra; sócio não
create temporary table _p as select gen_random_uuid() as id;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) select p.id, emp, 'Paula Teste', 'banhista', 'diaria' from _v, _p p;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select emp, p.id, '2026-12-07', now(), 'a0000000-0000-0000-0000-000000000001', '{"valor_diarias": 500, "comissoes": 100, "vales": 80, "total": 520}'::jsonb from _v, _p p;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, pago_em, forma_pagamento)
select emp, '2026-12-20', '2026-12-01', (select id from categoria_gasto where empresa_id = emp and codigo = 'das'), 'DAS', 60, 'todas', 'despesa',
       '2026-12-20', '2026-12-20', 'pix' from _v;
insert into mes_financeiro (empresa_id, mes) select emp, '2026-12-01' from _v on conflict do nothing;
insert into mes_financeiro_van (empresa_id, mes_financeiro_id, van_id, faturamento_referencia)
select v.emp, m.id, v.van1, 1000 from _v v join mes_financeiro m on m.empresa_id = v.emp and m.mes = '2026-12-01';
create temporary table _e as select priv.previsao_estimativas(emp, '2027-02-01', '2026-12-16', 400) as e,
  round(600 / priv.dias_uteis(emp, '2026-12-07', '2026-12-14') * priv.dias_uteis(emp, '2027-02-01', '2027-03-01'), 2) as prest from _v;
select is((select (x ->> 'valor')::numeric from _e, jsonb_array_elements(e) x where x ->> 'tipo' = 'prestadores'), (select prest from _e),
          'prestadores: ganho por dia útil das últimas semanas, sem descontar o vale');
select is((select (x ->> 'valor')::numeric from _e, jsonb_array_elements(e) x where x ->> 'tipo' = 'das'), 24.00,
          'DAS: 6% (60 sobre 1000) do faturamento do mês anterior');
grant select on _v to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r2 as select previsao_proximo_mes('2027-02-01', '2026-12-16') as r;
select is((select (r ->> 'saldo')::numeric from _r2),
          (select (r -> 'faturamento' ->> 'total')::numeric - (r ->> 'contas_total')::numeric
                  - (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(r -> 'estimativas') x) from _r2),
          'sobra = faturamento − contas − estimativas');
reset role;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento)
select emp, '2027-02-20', '2027-02-01', (select id from categoria_gasto where empresa_id = emp and codigo = 'das'), 'DAS', 33, 'todas', 'despesa', '2027-02-20' from _v;
select is((select count(*)::int from _v, jsonb_array_elements(priv.previsao_estimativas(emp, '2027-02-01', '2026-12-16', 400)) x where x ->> 'tipo' = 'das'), 0,
          'DAS do mês já lançado: não estima de novo');
delete from semana_pagamento where prestador_id = (select id from _p);
select is((select x -> 'valor' from _v, jsonb_array_elements(priv.previsao_estimativas(emp, '2027-02-01', '2026-12-16', 400)) x where x ->> 'tipo' = 'prestadores'),
          'null'::jsonb, 'sem semana para calcular: valor vazio, a tela avisa');
update lancamento_financeiro set pago_em = '2027-02-20', forma_pagamento = 'pix' where descricao = 'DAS' and mes = '2027-02-01';
set local role authenticated;
select is((select (c ->> 'pago')::boolean from (select previsao_proximo_mes('2027-02-01', '2026-12-16') r) s, jsonb_array_elements(r -> 'contas') c
           where c ->> 'descricao' = 'DAS'), true, 'conta do mês já paga continua descontando');
reset role;

select * from finish();
rollback;
