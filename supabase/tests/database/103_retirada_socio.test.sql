-- U27 · Retirada do sócio e Capital Pet: sugestão (padrão, resultado menor, zero se negativo), "Peguei isso" e valor
-- digitado, pró-labore × distribuição, Capital Pet mês a mês e acumulado, divisão pelas vans, fluxo de caixa,
-- histórico de 12 meses; a van não lê nem grava nada disso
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
grant select on _v to authenticated;

-- feriado municipal em janeiro: não tira o dia útil

-- novembro: Van 1 fatura 1000 e tem despesa de 200 → resultado 800. dezembro: Van 1 fatura 500, despesa de 1500 → −1000
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, van1, 'c1000000-0000-0000-0000-000000000001', 1, 'finalizado', now()
from _v, (values (1, '2026-11-10'), (2, '2026-12-07')) x(n, d);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       'be000000-0000-0000-0000-000000000001', banho, true from _v, generate_series(1, 2) n;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, ('17000000-0000-0000-0000-00000000000' || n)::uuid, valor, valor from _v, (values (1, 1000), (2, 500)) x(n, valor);
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao, tipo)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, m::date, contador, valor, 'uma', 'despesa'
from _v, (values (1, 200, '2026-11-10', '2026-11-01'), (2, 1500, '2026-12-02', '2026-12-01')) x(n, valor, d, m);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, ('1f000000-0000-0000-0000-00000000000' || n)::uuid, van1, valor from _v, (values (1, 200), (2, 1500)) x(n, valor);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((select (r ->> 'sugerida') is null from (select retirada_mes_resumo('2026-11-01') r) s), true, 'sem padrão: sem sugestão');
select throws_ok($$select confirmar_retirada('2026-11-01')$$, '22023', 'Cadastre o sócio em Configurações › Empresa › Sócios', 'sem sócio, pede o cadastro');

insert into socio (nome, retirada_padrao, pro_labore) values ('Carlos', 500, 300);
select is((select retirada_mes_resumo('2026-11-01') ->> 'sugerida'), '500.00', 'novembro: resultado 800 > padrão 500 → sugere 500');
select is((select retirada_mes_resumo('2026-12-01') ->> 'sugerida'), '0', 'dezembro: resultado negativo → sugere zero');
update socio set retirada_padrao = 1000;
select is((select retirada_mes_resumo('2026-11-01') ->> 'sugerida'), '800.00', 'padrão 1000 > resultado 800 → sugere 800');

-- "Peguei isso" em novembro (800): pró-labore 300 + distribuição 500; Capital Pet: só o que saiu
create temporary table _n as select confirmar_retirada('2026-11-01') as r;
select is((select (r -> 'confirmada') - 'confirmado_em' from _n),
          '{"valor": 800.00, "pro_labore": 300.00, "distribuicao": 500.00, "sugerida": 800.00}'::jsonb, '"Peguei isso" grava a sugestão');
select is((select (r -> 'capital_pet') || (r -> 'capital_acumulado') from _n), '[-1000.00, -1000.00]'::jsonb, 'novembro: Capital Pet pelo dinheiro (Tata 30/12): nada recebido, saíram 200 + 800');
-- corrige: pegou 600
select is((select (r -> 'capital_pet') || (r -> 'confirmada' -> 'distribuicao') from (select confirmar_retirada('2026-11-01', 600) r) s),
          '[-800.00, 300.00]'::jsonb, 'valor digitado (600): Capital Pet −200 − 600, distribuição 300');
select is((select jsonb_agg(x - 'van_id') from (select retirada_mes_resumo('2026-11-01') r) s, jsonb_array_elements(r -> 'vans') x),
          '[{"nome": "Van 1", "ativa": true, "resultado": 800, "retirada": 600.00, "sobra": 200.00},
            {"nome": "Van 2", "ativa": true, "resultado": 0, "retirada": 0.00, "sobra": 0.00},
            {"nome": "Van 3", "ativa": true, "resultado": 0, "retirada": 0.00, "sobra": 0.00}]'::jsonb,
          'por van: só a Van 1 teve resultado, então paga a retirada toda');

-- dezembro: mês abaixo do padrão (resultado −1000), pegou 100 mesmo assim; pró-labore fica 100 (menor que o fixo)
create temporary table _d as select confirmar_retirada('2026-12-01', 100) as r;
select is((select (r -> 'confirmada') - 'confirmado_em' from _d),
          '{"valor": 100.00, "pro_labore": 100.00, "distribuicao": 0.00, "sugerida": 0}'::jsonb, 'dezembro: pró-labore limitado ao valor');
select is((select (r -> 'capital_pet') || (r -> 'capital_acumulado') || (r -> 'meses_confirmados') from _d),
          '[-1600.00, -2400.00, 2]'::jsonb, 'Capital Pet de dezembro −1500 − 100; acumulado −800 − 1600');
select is((select sum((x ->> 'retirada')::numeric) from _d, jsonb_array_elements(r -> 'vans') x), 100.00, 'nenhuma van com resultado positivo: divide igual (33,33 + 33,33 + 33,34 = 100)');
select is((select fluxo_caixa('2026-12-01') -> 'retirada'), '100.00'::jsonb, 'a retirada sai no fluxo de caixa do mês');
select is((select (h -> 'retirada') || (h -> 'capital_pet') from (select previsao_indicadores('2026-12-01', '2026-12-09') r) s,
           jsonb_array_elements(r -> 'historico' -> 'meses') h where h ->> 'mes' = '2026-11-01'),
          '[600.00, -800.00]'::jsonb, 'histórico de 12 meses com retirada e Capital Pet');
select throws_ok($$select confirmar_retirada('2026-12-01', -1)$$, '22023', 'A retirada não pode ser negativa', 'negativo recusado');
select throws_ok($$insert into retirada_mes (mes, valor, pro_labore) values ('2027-01-01', 1, 0)$$, '42501', null,
                 'retirada só pela função');

-- janeiro: Van 1 resultado 300, Van 2 100, Van 3 −50 → retirada de 200 proporcional: 150, 50 e 0
reset role;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2027-01-11', case n when 3 then van1 else van2 end,
       'c1000000-0000-0000-0000-000000000001', 1, 'finalizado', now()
from _v, generate_series(3, 4) n;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       'be000000-0000-0000-0000-000000000001', banho, true from _v, generate_series(3, 4) n;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, ('17000000-0000-0000-0000-00000000000' || n)::uuid, valor, valor from _v, (values (3, 300), (4, 100)) x(n, valor);
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao, tipo)
select '1f000000-0000-0000-0000-000000000003', emp, '2027-01-05', '2027-01-01', contador, 50, 'uma', 'despesa' from _v;
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, '1f000000-0000-0000-0000-000000000003', (select id from van where nome = 'Van 3'), 50 from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select jsonb_agg(jsonb_build_array(x ->> 'nome', (x ->> 'retirada')::numeric, (x ->> 'sobra')::numeric))
           from (select confirmar_retirada('2027-01-01', 200) r) s, jsonb_array_elements(r -> 'vans') x),
          '[["Van 1", 150, 150], ["Van 2", 50, 50], ["Van 3", 0, -50]]'::jsonb,
          'janeiro: proporcional ao resultado positivo; van negativa não paga parte');

-- a van não lê nem grava
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from socio) + (select count(*)::int from retirada_mes) + (select count(*)::int from retirada_socio_mes), 0, 'van não lê sócios nem retirada');
select throws_ok($$select retirada_mes_resumo('2026-12-01')$$, '42501', null, 'van não chama o resumo');
select throws_ok($$select confirmar_retirada('2026-12-01', 1)$$, '42501', null, 'van não confirma retirada');

select * from finish();
rollback;
