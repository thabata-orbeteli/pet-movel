-- T71 · Resultado do mês por van: margem e resultado ao centavo, com um mês montado à mão
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Vans › Combustível') as combustivel,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Vans › Manutenção') as manutencao,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and codigo = 'das') as das,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Vans › Combustível') as gasolina;
grant select on _v to authenticated;

-- ================================================================ atendimentos de novembro
-- Ana e Bia no mesmo condomínio, seguidas na Van 1 em 10/11 → 1 visita, 2 atendimentos (100 + 50).
-- Caio (casa) cancelado na Van 1 no mesmo dia → fora. Caio na Van 2 em 11/11 → 1 visita (80).
-- Ana na Van 1 em 01/12 → dezembro, fora de novembro.
insert into condominio (id, empresa_id, nome, cep) select 'cd000000-0000-0000-0000-000000000001', emp, 'Cond X', '09010000' from _v;
insert into cliente (id, empresa_id, nome, cep, condominio_id)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000', cond
from _v, (values (1, 'Ana', 'cd000000-0000-0000-0000-000000000001'::uuid), (2, 'Bia', 'cd000000-0000-0000-0000-000000000001'),
                 (3, 'Caio', null)) x(n, nome, cond);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet', cao, 'P'
from _v, generate_series(1, 3) n;

create function pg_temp.at(p_n int, p_data date, p_van uuid, p_cli int, p_ordem int, p_sit text, p_valor numeric) returns void
language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid, emp, p_data, p_van, ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid,
         p_ordem, p_sit::situacao_atendimento, case when p_sit = 'finalizado' then now() end from _v;
  insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
  select ('17000000-0000-0000-0000-00000000000' || p_n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid,
         ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, banho, p_sit = 'finalizado' from _v;
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  select emp, ('17000000-0000-0000-0000-00000000000' || p_n)::uuid, p_valor, p_valor from _v where p_sit = 'finalizado';
$$;
select pg_temp.at(1, '2026-11-10', van1, 1, 1, 'finalizado', 100) from _v;
select pg_temp.at(2, '2026-11-10', van1, 2, 2, 'finalizado', 50) from _v;
select pg_temp.at(3, '2026-11-10', van1, 3, 3, 'cancelado', null) from _v;
select pg_temp.at(4, '2026-11-11', van2, 3, 1, 'finalizado', 80) from _v;
select pg_temp.at(5, '2026-12-01', van1, 1, 1, 'finalizado', 999) from _v;

-- ================================================================ caixa da Van 2 em 12/11
-- gasto de 7 (despesa da Van 2), mais um gasto de 3 lançado depois do fechamento do caixa (também conta);
-- recebimento de 40 e vale de 15 para quem não teve semana paga: não são despesa
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, 'banhista', 'diaria'
from _v, (values (1, 'Banhista Um'), (2, 'Banhista Dois')) x(n, nome);
insert into caixa_van (id, empresa_id, van_id, data) select 'ca000000-0000-0000-0000-000000000001', emp, van2, '2026-11-12' from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, cliente_id, recebimento_de, prestador_id, hora_celular, apos_fechamento)
select ('ee000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'ca000000-0000-0000-0000-000000000001', t::tipo_movimento, v,
       case when t = 'gasto' then gasolina end, case when t = 'recebimento' then 'c1000000-0000-0000-0000-000000000003'::uuid end,
       case when t = 'recebimento' then 'avulso'::recebimento_de end,
       case when t = 'vale' then 'f1000000-0000-0000-0000-000000000002'::uuid end, '2026-11-12 12:00', n = 2
from _v, (values (1, 'gasto', 7), (2, 'gasto', 3), (3, 'recebimento', 40), (4, 'vale', 15)) x(n, t, v);

-- ================================================================ prestadores
-- Banhista Um, semana de 22/11 a 28/11 (sábado em novembro), paga: Van 1 em 24/11 (100), Van 2 em 25/11 (100)
-- com vale de 30 dado pelo Carlos na Van 2 → pago 170 (Van 1 100, Van 2 70); custo: Van 1 100, Van 2 100.
-- A semana de 29/11 a 05/12 (sábado em dezembro), paga, não entra em novembro.
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-24'::date, van1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador from _v union all
select emp, '2026-11-25', van2, 'f1000000-0000-0000-0000-000000000001', 'banhista' from _v union all
select emp, '2026-12-01', van3, 'f1000000-0000-0000-0000-000000000001', 'banhista' from _v;
insert into vale (empresa_id, prestador_id, data, valor, origem, van_id)
select emp, 'f1000000-0000-0000-0000-000000000001', '2026-11-25', 30, 'carlos', van2 from _v;
create function pg_temp.dia(p_data text, p_diaria numeric, p_vales numeric default 0) returns jsonb
language sql as $$ select jsonb_build_object('data', p_data, 'diaria', p_diaria, 'valor_horas', 0, 'comissoes', 0, 'vales', p_vales) $$;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
values ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', '2026-11-23', now(),
        'a0000000-0000-0000-0000-000000000001',
        jsonb_build_object('total', 170, 'extra', 0, 'ajuste', 0, 'vales', 30,
                           'dias', jsonb_build_array(pg_temp.dia('2026-11-24', 100), pg_temp.dia('2026-11-25', 100, 30)))),
       ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', '2026-11-30', now(),
        'a0000000-0000-0000-0000-000000000001',
        jsonb_build_object('total', 100, 'extra', 0, 'ajuste', 0, 'vales', 0,
                           'dias', jsonb_build_array(pg_temp.dia('2026-12-01', 100))));

-- ================================================================ van não executa
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select resultado_mes('2026-11-01')$$, '42501', null, 'van não executa resultado_mes');

-- ================================================================ lançamentos do Carlos (novembro)
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_lancamento(null, '2026-11-05', '2026-11-01', contador, 'Contador', 90, 'todas') from _v;                        -- rateio 30/30/30
select salvar_lancamento(null, '2026-11-06', '2026-11-01', contador, 'Taxa', 10, 'duas', array[van1, van2]) from _v;           -- rateio 5/5
select salvar_lancamento(null, '2026-11-07', '2026-11-01', combustivel, 'Posto', 40, 'uma', array[van1]) from _v;              -- Van 1
select salvar_lancamento(null, '2026-11-08', '2026-11-01', manutencao, 'Oficina', 30, 'por_van', array[van2, van3], array[25, 5]) from _v;
select apagar_lancamento(salvar_lancamento(null, '2026-11-09', '2026-11-01', combustivel, 'Errado', 500, 'uma', array[van3]), 'lançado errado') from _v;
select salvar_lancamento(null, '2026-11-10', '2026-11-01', null, 'Petlove', 12, 'uma', array[van3], null, 'receita') from _v;
-- DAS pago em novembro: outubro sem faturamento → referência 50/30/20 → 30/18/12
select definir_faturamento_referencia('2026-11-01', van1, 50), definir_faturamento_referencia('2026-11-01', van2, 30),
       definir_faturamento_referencia('2026-11-01', van3, 20) from _v;
select salvar_lancamento(null, '2026-11-20', '2026-11-01', das, 'DAS', 60, 'todas') from _v;
-- reserva de férias de R$ 100 a partir de novembro, 70% Van 1 e 30% Van 3 (guardada pelo próprio resultado)
select salvar_reserva(null, 'f1000000-0000-0000-0000-000000000001', 0, 100, '2026-11-01', true, array[van1, van3], array[70, 30]) from _v;

create temporary table _r as select resultado_mes('2026-11-01') as r;
create function pg_temp.van(p_nome text) returns jsonb language sql as $$
  select (x - 'van_id' - 'nome' - 'ativa') from _r, jsonb_array_elements(r -> 'vans') x where x ->> 'nome' = p_nome $$;

select is(pg_temp.van('Van 1'),
  '{"visitas": 1, "atendimentos": 2, "faturamento": 150, "despesas_van": 40, "lancamentos_van": 40, "gastos_caixa": 0,
    "prestadores": 100, "margem": 10, "rateio": 35, "das": 30, "reservas": 70,
    "receitas": 0, "resultado": -125}'::jsonb,
  'Van 1: 1 visita com 2 atendimentos; margem 150 − 40 − 100 = 10; resultado 10 − 35 − 30 − 70 = −125');
select is(pg_temp.van('Van 2'),
  '{"visitas": 1, "atendimentos": 1, "faturamento": 80, "despesas_van": 35, "lancamentos_van": 25, "gastos_caixa": 10,
    "prestadores": 100, "margem": -55, "rateio": 35, "das": 18, "reservas": 0,
    "receitas": 0, "resultado": -108}'::jsonb,
  'Van 2: gastos do caixa (inclusive depois do fechamento) e o vale da semana paga entram; resultado −108');
select is(pg_temp.van('Van 3'),
  '{"visitas": 0, "atendimentos": 0, "faturamento": 0, "despesas_van": 5, "lancamentos_van": 5, "gastos_caixa": 0,
    "prestadores": 0, "margem": -5, "rateio": 30, "das": 12, "reservas": 30,
    "receitas": 12, "resultado": -65}'::jsonb,
  'Van 3: a receita avulsa entra no resultado; lançamento apagado fica fora');
select is((select r -> 'total' from _r),
  '{"visitas": 2, "atendimentos": 3, "faturamento": 230, "despesas_van": 80, "lancamentos_van": 70, "gastos_caixa": 10,
    "prestadores": 200, "margem": -50, "rateio": 100, "das": 60, "reservas": 100,
    "receitas": 12, "resultado": -298}'::jsonb,
  'total de novembro');

select is((select count(*)::int from _r, jsonb_array_elements(r -> 'vans') x
           where (x ->> 'margem')::numeric <> (x ->> 'faturamento')::numeric - (x ->> 'despesas_van')::numeric - (x ->> 'prestadores')::numeric
              or (x ->> 'resultado')::numeric <> (x ->> 'margem')::numeric + (x ->> 'receitas')::numeric - (x ->> 'rateio')::numeric
                                                 - (x ->> 'das')::numeric - (x ->> 'reservas')::numeric), 0,
          'em toda van: margem = faturamento − despesas − prestadores; resultado = margem + receitas − rateio − DAS − reservas');
select is((select count(*)::int from jsonb_object_keys((select r -> 'total' from _r)) k
           where (select r -> 'total' ->> k from _r)::numeric
                 <> (select sum((x ->> k)::numeric) from _r, jsonb_array_elements(r -> 'vans') x)), 0,
          'cada número do total = soma das vans');
reset role;
select is((select sum((x ->> 'faturamento')::numeric) from _r, jsonb_array_elements(r -> 'vans') x),
          (select sum(valor) from priv.faturamento_van('00000000-0000-0000-0000-000000000001', '2026-11-01')),
          'faturamento das vans = faturamento do mês (faturas)');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select (r ->> 'fechado')::boolean from _r), false, 'novembro aberto');
select is((select count(*)::int from reserva_movimento where tipo = 'guardado' and mes = '2026-11-01'), 1,
          'o resultado guardou a reserva de novembro');
select is(resultado_mes('2026-11-01'), (select r from _r), 'rodar de novo dá o mesmo (não guarda a reserva duas vezes)');
select is((resultado_mes('2026-12-01') #>> '{total,prestadores}')::numeric, 100::numeric, 'a semana com sábado em dezembro entra em dezembro');
select is((resultado_mes('2026-12-01') #>> '{total,faturamento}')::numeric, 999::numeric, 'o atendimento de 01/12 entra em dezembro');
select throws_ok($$select resultado_mes(null)$$, '22023', 'Diga o mês', 'sem mês recusa em português');

select * from finish();
rollback;
