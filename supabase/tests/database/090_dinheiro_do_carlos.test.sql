-- U12 · Caixa da van: "Dinheiro do Carlos" (entrada que soma no saldo, fora do resultado e do fluxo de caixa)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(28);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina,
  date_trunc('month', priv.hoje())::date as mes;
grant select on _v to authenticated;
create temporary table _antes (fluxo jsonb, resultado jsonb);
grant all on _antes to authenticated;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dc000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- caixa anterior da Van 1 fechado com R$ 100 (o de hoje nasce com 100)
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select '00000000-0000-0000-0000-000000000001', van1, priv.hoje() - 1, 100, now(),
       'a0000000-0000-0000-0000-000000000001', 100, 100, 0 from _v;

select ok(not has_function_privilege('anon', 'public.registrar_dinheiro_carlos(uuid, numeric, timestamptz, text)', 'execute'),
          'anon não executa registrar_dinheiro_carlos');
select ok(not has_function_privilege('anon', 'public.lancar_dinheiro_carlos(uuid, uuid, date, numeric, text)', 'execute'),
          'anon não executa lancar_dinheiro_carlos');

-- ================================================================ Van 1 gasta; Carlos guarda resultado e fluxo
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_gasto(pg_temp.m(1), 30, (select gasolina from _v), now()), 'aplicado', 'gasto de 30');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
insert into _antes select fluxo_caixa((select mes from _v)), resultado_mes((select mes from _v));
select is(lancar_dinheiro_carlos(pg_temp.m(2), (select van1 from _v), priv.hoje(), 50, '  troco  '), 'aplicado', 'Carlos lança 50 na Van 1');
select is(lancar_dinheiro_carlos(pg_temp.m(2), (select van1 from _v), priv.hoje(), 50, 'troco'), 'repetido', 'reenvio do mesmo id é repetido');
select is((select count(*)::int from movimento_caixa where tipo = 'dinheiro_carlos'), 1, 'reenvio não duplicou');
select is((select descricao from movimento_caixa where id = pg_temp.m(2)), 'troco', 'observação guardada sem espaços');
select is(saldo_caixa((select id from caixa_van where data = priv.hoje())), 120.00::numeric, 'saldo do dia: 100 − 30 + 50');
select is(lancar_dinheiro_carlos(pg_temp.m(3), (select van1 from _v), priv.hoje(), 450), 'aplicado', 'mais 450');
select throws_ok($$select lancar_dinheiro_carlos(pg_temp.m(4), (select van1 from _v), priv.hoje(), 0.004)$$, '22023', 'Valor inválido', 'valor zero é recusado');

-- ================================================================ a van não lança suprimento (U44, Thábata 13/12)
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select registrar_dinheiro_carlos(pg_temp.m(4), 10, now())$$, 'P0001', 'Só o Carlos lança suprimento',
                 'a van recebe erro em registrar_dinheiro_carlos');
select throws_ok($$select lancar_dinheiro_carlos(pg_temp.m(4), (select van1 from _v), priv.hoje(), 10)$$, '42501', null,
                 'a van não usa a função do Carlos');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select throws_ok($$select registrar_dinheiro_carlos(pg_temp.m(5), 20, now())$$, 'P0001', 'Só o Carlos lança suprimento',
                 'a Van 2 também é recusada');

-- ================================================================ Carlos em Caixas do dia
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(lancar_dinheiro_carlos(pg_temp.m(5), (select van2 from _v), priv.hoje(), 20), 'aplicado', 'Carlos lança na Van 2');
select is((select van_id from caixa_van c join movimento_caixa m on m.caixa_van_id = c.id where m.id = pg_temp.m(5)),
          (select van2 from _v), 'o movimento da Van 2 caiu no caixa da Van 2');
select is(lancar_dinheiro_carlos(pg_temp.m(6), (select van1 from _v), priv.hoje(), 1500, 'emergência'), 'aplicado',
          'o Carlos lança sem o teto da van');
select is(lancar_dinheiro_carlos(pg_temp.m(6), (select van1 from _v), priv.hoje(), 1500, 'emergência'), 'repetido',
          'clique repetido do Carlos não duplica');
select throws_ok($$select lancar_dinheiro_carlos(pg_temp.m(7), (select van1 from _v), priv.hoje() + 61, 10)$$, '22023', null,
                 'mais de 60 dias à frente é recusado');
select is(saldo_caixa((select id from caixa_van where data = priv.hoje() and van_id = (select van1 from _v))), 2070.00::numeric,
          'saldo: 100 − 30 + 50 + 450 + 1500');
select is(fluxo_caixa((select mes from _v)), (select fluxo from _antes), 'fluxo de caixa não muda');
select is(resultado_mes((select mes from _v)), (select resultado from _antes), 'resultado do mês não muda');
select is((select count(*)::int from pagamento p join movimento_caixa m on m.id = p.movimento_caixa_id where m.tipo = 'dinheiro_carlos'), 0,
          'não vira pagamento de fatura');

-- fase de testes: o movimento novo sai pela exclusão
select lives_ok($$select * from excluir_registro('movimento_caixa', pg_temp.m(3))$$, 'fase de testes exclui o dinheiro do Carlos');
select lives_ok($$select fechar_caixa((select id from caixa_van where data = priv.hoje() and van_id = (select van1 from _v)), null, 0)$$,
                'Carlos fecha o caixa');
select is((select saldo_calculado from caixa_van where data = priv.hoje() and van_id = (select van1 from _v)), 1620.00::numeric(10,2),
          'o fechamento usa o saldo com o dinheiro do Carlos (100 − 30 + 50 + 1500)');
select throws_like($$select lancar_dinheiro_carlos(pg_temp.m(8), (select van1 from _v), priv.hoje(), 10)$$, '%reabra o caixa%',
                   'caixa fechado: o Carlos reabre antes de lançar');

-- depois do fechamento a van continua recusada e o saldo não muda
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select registrar_dinheiro_carlos(pg_temp.m(9), 10, now())$$, 'P0001', null, 'caixa fechado: a van continua recusada');
select is(saldo_caixa((select id from caixa_van where data = priv.hoje())), 1620.00::numeric, 'o saldo fechado não muda');

select * from finish();
rollback;
