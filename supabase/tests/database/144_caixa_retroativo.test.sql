-- U68 · Dados reais em dezembro: Carlos lança gasto, recebimento e vale em dia passado; apaga o que digitou errado;
-- "Apagar todos os lançamentos" recusado quando a empresa tem dados reais.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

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

insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana Retroativa', '09010000');
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('b1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Bia Banhista', 'banhista', 'diaria');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and uso = 'mes' limit 1) as so_mes,
  priv.hoje() - 10 as dia,
  priv.hoje() - 9 as dia2;
grant select on _v to authenticated;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dd000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

select ok(not has_function_privilege('anon', 'public.lancar_no_caixa(uuid, uuid, date, public.tipo_movimento, numeric, uuid, uuid, public.recebimento_de, uuid, text)', 'execute'),
          'anon não executa lancar_no_caixa');
select ok(not has_function_privilege('anon', 'public.apagar_lancamento_caixa(uuid)', 'execute'),
          'anon não executa apagar_lancamento_caixa');

-- ================================================================ a van não usa
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select lancar_no_caixa(pg_temp.m(1), (select van1 from _v), (select dia from _v), 'gasto', 10, (select gasolina from _v))$$,
                 '42501', null, 'a van não lança pelo Carlos');
select throws_ok($$select apagar_lancamento_caixa(pg_temp.m(1))$$, '42501', null, 'a van não apaga');

-- ================================================================ Carlos lança num dia passado
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(lancar_no_caixa(pg_temp.m(1), (select van1 from _v), (select dia from _v), 'gasto', 30, (select gasolina from _v), p_descricao => ' posto '),
          'aplicado', 'gasto de 30 há 10 dias');
select is((select data from caixa_van c join movimento_caixa m on m.caixa_van_id = c.id where m.id = pg_temp.m(1)),
          (select dia from _v), 'o caixa daquele dia foi aberto');
select is((select descricao from movimento_caixa where id = pg_temp.m(1)), 'posto', 'descrição sem espaços');
select is(lancar_no_caixa(pg_temp.m(1), (select van1 from _v), (select dia from _v), 'gasto', 30, (select gasolina from _v)),
          'repetido', 'clique repetido não duplica');
select is((select count(*)::int from movimento_caixa where tipo = 'gasto'), 1, 'um gasto só');
select throws_ok($$select lancar_no_caixa(pg_temp.m(2), (select van1 from _v), (select dia from _v), 'gasto', 10, (select so_mes from _v))$$,
                 '22023', 'Escolha a categoria do gasto', 'categoria só do mês é recusada');
select throws_ok($$select lancar_no_caixa(pg_temp.m(2), (select van1 from _v), priv.hoje() + 1, 'gasto', 10, (select gasolina from _v))$$,
                 '22023', 'Não dá para lançar em dia que ainda não chegou', 'dia futuro é recusado');
select throws_ok($$select lancar_no_caixa(pg_temp.m(2), (select van1 from _v), (select dia from _v), 'dinheiro_carlos', 10)$$,
                 '22023', 'Tipo de lançamento inválido', 'suprimento continua pela função própria');
select throws_ok($$select lancar_no_caixa(pg_temp.m(2), (select van1 from _v), (select dia from _v), 'gasto', 0, (select gasolina from _v))$$,
                 '22023', 'Valor inválido', 'valor zero é recusado');

-- recebimento: pagamento já conferido na fatura do cliente
select is(lancar_no_caixa(pg_temp.m(3), (select van1 from _v), (select dia from _v), 'recebimento', 80,
                          p_cliente => 'c1000000-0000-0000-0000-000000000001', p_de => 'avulso'), 'aplicado', 'recebimento de 80');
select is((select valor from pagamento where movimento_caixa_id = pg_temp.m(3)), 80.00::numeric, 'virou pagamento');
select ok((select conferido_em is not null and conferido_por = 'a0000000-0000-0000-0000-000000000001' from pagamento where movimento_caixa_id = pg_temp.m(3)),
          'pagamento já conferido pelo Carlos');
select is((select data from pagamento where movimento_caixa_id = pg_temp.m(3)), (select dia from _v), 'pagamento com a data do caixa');
select throws_ok($$select lancar_no_caixa(pg_temp.m(4), (select van1 from _v), (select dia from _v), 'recebimento', 10,
                   p_cliente => 'c1000000-0000-0000-0000-000000000001')$$, '22023', null, 'recebimento sem dizer de quê é recusado');

-- vale: sem escala e sem teto, vira vale do caixa
select is(lancar_no_caixa(pg_temp.m(5), (select van1 from _v), (select dia from _v), 'vale', 250,
                          p_prestador => 'b1000000-0000-0000-0000-000000000001'), 'aplicado', 'vale de 250 sem escala');
select is((select origem || ' ' || valor::text || ' ' || data::text from vale where movimento_caixa_id = pg_temp.m(5)),
          'caixa 250.00 ' || (select dia from _v)::text, 'vale do caixa no dia do caixa');
select is(saldo_caixa((select caixa_van_id from movimento_caixa where id = pg_temp.m(1))), -200.00::numeric,
          'saldo: 0 − 30 + 80 − 250');

-- dia seguinte já com caixa: lançar no anterior avisa
select is(lancar_no_caixa(pg_temp.m(6), (select van1 from _v), (select dia2 from _v), 'gasto', 5, (select gasolina from _v)),
          'aplicado', 'gasto no dia seguinte');
select is(lancar_no_caixa(pg_temp.m(7), (select van1 from _v), (select dia from _v), 'gasto', 5, (select gasolina from _v)),
          'aplicado', 'mais um gasto no dia anterior');
select is((select count(*)::int from aviso where tipo = 'caixa_seguinte_desatualizado' and data = (select dia from _v)), 0,
          'dia seguinte aberto não precisa de aviso (1002)');
select is((select saldo_inicial from caixa_van where van_id = (select van1 from _v) and data = (select dia2 from _v)),
          (select round(greatest(saldo_caixa(id), 0), 2) from caixa_van where van_id = (select van1 from _v) and data = (select dia from _v)),
          'o dia seguinte se ajusta sozinho ao que sobrou do anterior (1002)');

-- ================================================================ apagar o que digitou errado
select lives_ok($$select apagar_lancamento_caixa(pg_temp.m(3))$$, 'apaga o recebimento');
select is((select count(*)::int from pagamento where movimento_caixa_id = pg_temp.m(3)), 0, 'o pagamento saiu junto');
select throws_ok($$select apagar_lancamento_caixa(pg_temp.m(5))$$, '22023', null, 'vale não se apaga aqui');
update caixa_van set fechado_em = now(), fechado_por = 'a0000000-0000-0000-0000-000000000001', saldo_calculado = 0, saldo_conferido = 0, reposicao = 0
where data = (select dia from _v);
select throws_ok($$select apagar_lancamento_caixa(pg_temp.m(1))$$, '22023', null, 'caixa fechado não apaga');
select throws_ok($$select lancar_no_caixa(pg_temp.m(8), (select van1 from _v), (select dia from _v), 'gasto', 5, (select gasolina from _v))$$,
                 '22023', null, 'caixa fechado não recebe lançamento');

-- ================================================================ dados reais protegidos
reset role;
update empresa set dados_reais_desde = date '2026-12-01' where id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select * from apagar_lancamentos('APAGAR')$$, '22023', null, 'com dados reais, "Apagar todos" é recusado');
select is((select count(*)::int from movimento_caixa), 4, 'nada foi apagado');

select * from finish();
rollback;
