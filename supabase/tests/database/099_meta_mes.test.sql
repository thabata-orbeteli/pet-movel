-- U25 · Meta do mês e acompanhamento: dias úteis (4 e 5 sábados, feriado nacional, municipal não conta), custo por dia
-- útil sugerido pelos meses fechados, meta calculada × digitada, dia × van, acumulado e projeção; a van não lê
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
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;
grant select on _v to authenticated;

-- feriado municipal em janeiro: não tira o dia útil
insert into feriado (empresa_id, data, nome, abrangencia, cidade)
select emp, '2027-01-25', 'Aniversário de São Paulo', 'municipal', 'São Paulo' from _v;

select is(priv.dias_uteis(emp, '2026-12-01', '2027-01-01'), 26::numeric, 'dezembro/26: 4 sábados, Natal fora = 26') from _v;
select is(priv.dias_uteis(emp, '2027-01-01', '2027-02-01'), 25::numeric, 'janeiro/27: 5 sábados, 01/01 fora, municipal conta = 25') from _v;
select is(priv.dias_uteis(emp, '2026-11-01', '2026-12-01'), 25::numeric, 'novembro/26: 25') from _v;

-- novembro fechado: despesa de 2500 na Van 1 e receita avulsa de 300 (não abate custo) → 2500 ÷ 25 = 100 por dia útil
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao, tipo)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-11-10', '2026-11-01', contador, valor, 'uma', tipo
from _v, (values (1, 2500, 'despesa'), (2, 300, 'receita')) x(n, valor, tipo);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, ('1f000000-0000-0000-0000-00000000000' || n)::uuid, van1, valor from _v, (values (1, 2500), (2, 300)) x(n, valor);
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em) select emp, '2026-11-01', 'fechado', now() from _v;

-- dezembro: só a retirada prevista; janeiro: custo digitado e meta própria
insert into meta_mes (empresa_id, mes, retirada_prevista) select emp, '2026-12-01', 1000 from _v;
insert into meta_mes (empresa_id, mes, custo_dia_util, meta_digitada) select emp, '2027-01-01', 120, 3300 from _v;

-- faturado em dezembro: Van 1 07/12 (100) e 09/12 (80); Van 2 no Natal (50)
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;
create function pg_temp.at(p_n int, p_data date, p_van uuid, p_valor numeric) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid, emp, p_data, p_van, 'c1000000-0000-0000-0000-000000000001', 1, 'finalizado', now() from _v;
  insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
  select ('17000000-0000-0000-0000-00000000000' || p_n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid,
         'be000000-0000-0000-0000-000000000001', banho, true from _v;
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  select emp, ('17000000-0000-0000-0000-00000000000' || p_n)::uuid, p_valor, p_valor from _v;
$$;
select pg_temp.at(1, '2026-12-07', van1, 100) from _v;
select pg_temp.at(2, '2026-12-09', van1, 80) from _v;
select pg_temp.at(3, '2026-12-25', van2, 50) from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _d as select meta_mes_acompanhamento('2026-12-01', '2026-12-09') as r;
create temporary table _j as select meta_mes_acompanhamento('2027-01-01', '2026-12-09') as r;

select is((select r - 'vans' - 'dias' - 'acumulado' - 'mes' - 'custo_anterior' - 'custo_origem' - 'retirada_sugerida' - 'retirada_usada' - 'retirada_origem' from _d),
          '{"dias_uteis": 26, "vans_ativas": 3, "custo_sugerido": 100.00, "meses_base": 1, "custo_digitado": null,
            "custo_dia_util": 100.00, "retirada_prevista": 1000.00, "meta_calculada": 3600.00, "meta_digitada": null,
            "meta": 3600.00, "meta_dia": 138.46, "meta_van": 46.15}'::jsonb,
          'dezembro: custo sugerido 100 × 26 + retirada 1000 = 3600; por dia 138,46; por van 46,15');
select is((select (r ->> 'meta_calculada') || ' / ' || (r ->> 'meta') || ' / ' || (r ->> 'custo_dia_util') || ' / ' || (r ->> 'meta_dia') from _j),
          '3000.00 / 3300.00 / 120.00 / 132.00', 'janeiro: custo digitado 120 × 25 = 3000; meta digitada 3300 vale');
select is((select jsonb_array_length(r -> 'dias') from _d), 31, 'um dia por dia do mês');
select is((select x - 'vans' from _d, jsonb_array_elements(r -> 'dias') x where x ->> 'data' = '2026-12-07'),
          '{"data": "2026-12-07", "util": true, "meio_expediente": false, "feriado": null, "faturado": 100, "meta": 138.46, "diferenca": -38.46}'::jsonb,
          '07/12: faturado × meta do dia × diferença');
select is((select y - 'van_id' from _d, jsonb_array_elements(r -> 'dias') x, jsonb_array_elements(x -> 'vans') y
           where x ->> 'data' = '2026-12-07' and (y ->> 'van_id')::uuid = (select van1 from _v)),
          '{"faturado": 100, "meta": 46.15, "diferenca": 53.85}'::jsonb, 'Van 1 em 07/12 contra a meta da van');
select is((select x - 'vans' from _d, jsonb_array_elements(r -> 'dias') x where x ->> 'data' = '2026-12-25'),
          '{"data": "2026-12-25", "util": false, "meio_expediente": false, "feriado": "Natal", "faturado": 50, "meta": null, "diferenca": 50}'::jsonb,
          'Natal não tem meta: o que entrou é a mais');
select is((select x ->> 'util' from _d, jsonb_array_elements(r -> 'dias') x where x ->> 'data' = '2026-12-06'), 'false', 'domingo não é útil');
select is((select r -> 'acumulado' from _d),
          '{"faturado": 180, "dias_uteis_ate_hoje": 8, "meta_ate_hoje": 1107.69, "dias_uteis_passados": 7,
            "projecao": 371.43, "diferenca": -927.69}'::jsonb,
          'acumulado até 09/12 e projeção pelos dias úteis já passados (100 ÷ 7 × 26)');
select is((select r -> 'acumulado' ->> 'projecao' from _j), null, 'mês que não começou: sem projeção');

-- sem mês fechado nem custo digitado: meta vazia
reset role;
delete from mes_financeiro where mes = '2026-11-01';
set local role authenticated;
select is((select (x ->> 'meta') is null and (x ->> 'custo_sugerido') is null from (select meta_mes_acompanhamento('2026-12-01', '2026-12-09') x) s),
          true, 'sem mês fechado e sem custo digitado: sem meta');

-- a van não lê meta
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select meta_mes_acompanhamento('2026-12-01')$$, '42501', null, 'van não chama o acompanhamento');
select is((select count(*)::int from meta_mes), 0, 'van não lê meta_mes');
select throws_ok($$insert into meta_mes (mes, meta_digitada) values ('2027-02-01', 1)$$, '42501', null, 'van não grava meta');

select * from finish();
rollback;
