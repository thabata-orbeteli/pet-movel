-- U26 · Indicadores do mês (total e por van), dias perdidos, faturamento por dia da semana, histórico de 12 meses com
-- média, despesas por categoria e fornecedores; a van não chama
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

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;
grant select on _v to authenticated;

-- feriado municipal em janeiro: não tira o dia útil

-- novembro: despesa de 500 (Contador). dezembro: despesa de 1000 (Contador, fornecedor Contabilidade Silva) na Van 1
insert into fornecedor (id, empresa_id, nome) select 'f0000000-0000-0000-0000-000000000001', emp, 'Contabilidade Silva' from _v;
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao, tipo, fornecedor_id)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, m::date, contador, valor, 'uma', 'despesa', f::uuid
from _v, (values (1, 500, '2026-11-10', '2026-11-01', null), (2, 1000, '2026-12-02', '2026-12-01', 'f0000000-0000-0000-0000-000000000001')) x(n, valor, d, m, f);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, ('1f000000-0000-0000-0000-00000000000' || n)::uuid, van1, valor from _v, (values (1, 500), (2, 1000)) x(n, valor);

-- dezembro: Van 1 em 07/12 (Rex 100 + Mel 60) e 09/12 (Rex 80); Van 2 em 08/12 (Rex 50); Van 3 parada
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'c1000000-0000-0000-0000-000000000001', nome, cao, 'P'
from _v, (values (1, 'Rex'), (2, 'Mel')) x(n, nome);
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, case v when 1 then van1 else van2 end,
       'c1000000-0000-0000-0000-000000000001', 1, 'finalizado', now()
from _v, (values (1, '2026-12-07', 1), (2, '2026-12-09', 1), (3, '2026-12-08', 2)) x(n, d, v);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid,
       ('be000000-0000-0000-0000-00000000000' || p)::uuid, banho, true
from _v, (values (1, 1, 1), (2, 1, 2), (3, 2, 1), (4, 3, 1)) x(n, a, p);
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, ('17000000-0000-0000-0000-00000000000' || n)::uuid, valor, valor
from _v, (values (1, 100), (2, 60), (3, 80), (4, 50)) x(n, valor);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select previsao_indicadores('2026-12-01', '2026-12-09') as r;

select is((select r -> 'indicadores' -> 'total' from _r),
          '{"faturamento": 290, "custo": 1000, "resultado": -710, "dias_trabalhados": 1.0, "dias_van": 3, "vans_ativas": 3,
            "procedimentos": 4, "faturamento_dia": 290.00, "procedimentos_dia": 4.0, "ticket_medio": 72.50,
            "custo_procedimento": 250.00, "custo_dia": 1000.00, "lucro_procedimento": -177.50, "dias_perdidos": 19}'::jsonb,
          'total: 3 dias de van ÷ 3 vans = 1,0; 4 procedimentos; ticket 72,50; lucro por procedimento −177,50');
select is((select x - 'van_id' - 'datas_perdidas' from _r, jsonb_array_elements(r -> 'indicadores' -> 'vans') x where x ->> 'nome' = 'Van 1'),
          '{"nome": "Van 1", "ativa": true, "faturamento": 240, "custo": 1000, "dias_trabalhados": 2, "procedimentos": 3,
            "faturamento_dia": 120.00, "procedimentos_dia": 1.5, "ticket_medio": 80.00, "custo_procedimento": 333.33,
            "custo_dia": 500.00, "lucro_procedimento": -253.33, "dias_perdidos": 6}'::jsonb,
          'Van 1: 2 dias, 3 procedimentos, custo da van');
select is((select x -> 'datas_perdidas' from _r, jsonb_array_elements(r -> 'indicadores' -> 'vans') x where x ->> 'nome' = 'Van 2'),
          '["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-07"]'::jsonb,
          'Van 2: dias úteis antes de hoje sem finalizado (domingo e hoje fora)');
select is((select (x ->> 'dias_perdidos')::int from _r, jsonb_array_elements(r -> 'indicadores' -> 'vans') x where x ->> 'nome' = 'Van 3'),
          7, 'Van 3 parada: 7 dias perdidos');
select is((select r -> 'dia_semana' -> 0 from _r),
          '{"dia_semana": 1, "nome": "Segunda", "dias": 1, "faturamento": 160, "media": 160.00}'::jsonb, 'segunda: 160 em 1 dia');
select is((select jsonb_array_length(r -> 'dia_semana') from _r), 6, 'domingo sem atendimento não aparece');
select is((select jsonb_array_length(r -> 'historico' -> 'meses') from _r), 12, '12 meses no histórico');
select is((select (h -> 'mes') || (h -> 'custo') || (h -> 'categorias') from _r, jsonb_array_elements(r -> 'historico' -> 'meses') h
           where h ->> 'mes' = '2026-11-01'),
          '["2026-11-01", 500, {"Administrativo › Contador": 500}]'::jsonb, 'novembro no histórico');
select is((select (r -> 'historico' -> 'media') - 'categorias' from _r),
          '{"meses": 2, "faturamento": 145.00, "custo": 750.00, "resultado": -605.00, "retirada": null, "capital_pet": null,
            "dias_trabalhados": 0.5, "procedimentos": 2.00, "ticket_medio": 72.50, "lucro_procedimento": -177.50}'::jsonb,
          'média só dos meses com movimento (novembro e dezembro)');
select is((select r -> 'categorias' from _r),
          '[{"categoria": "Administrativo › Contador", "valor": 1000, "percentual": 100.0, "media": 750.00, "variacao": 250.00}]'::jsonb,
          'categorias: %, média e variação');
select is((select r -> 'fornecedores' from _r), '[{"fornecedor": "Contabilidade Silva", "valor": 1000}]'::jsonb, 'fornecedores do mês');

-- período escolhido: 24 meses (do mês e 23 anteriores); 1 mês só tem dezembro na média
select is((select jsonb_array_length(r -> 'historico' -> 'meses') || ' ' || (r -> 'historico' -> 'meses' -> 0 ->> 'mes')
           from (select previsao_indicadores('2026-12-01', '2026-12-09', 24) r) s), '24 2025-01-01', '24 meses: de jan/25 a dez/26');
select is((select r -> 'historico' -> 'media' ->> 'custo' from (select previsao_indicadores('2026-12-01', '2026-12-09', 1) r) s),
          '1000.00', '1 mês: média = o próprio mês');
select throws_ok($$select previsao_indicadores('2026-12-01', null, 37)$$, '22023', 'O histórico vai de 1 a 36 meses', 'mais de 36 meses recusado');

-- a van não chama
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select previsao_indicadores('2026-12-01')$$, '42501', null, 'van não chama os indicadores');
select throws_ok($$select priv.ind_mes(null, null, null, null)$$, '42501', null, 'van não chama as funções internas');

select * from finish();
rollback;
