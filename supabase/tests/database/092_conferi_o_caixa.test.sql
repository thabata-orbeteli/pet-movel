-- U17 · Caixa da van: "Conferi o caixa" pela equipe (contado × calculado; diferença vai ao sino do Carlos)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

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
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina;
grant select on _v to authenticated;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('cf000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- caixa anterior da Van 1 fechado com R$ 100 (o de hoje nasce com 100)
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select '00000000-0000-0000-0000-000000000001', van1, priv.hoje() - 1, 100, now(),
       'a0000000-0000-0000-0000-000000000001', 100, 100, 0 from _v;

select ok(not has_function_privilege('anon', 'public.conferir_caixa_van(uuid, numeric, timestamptz)', 'execute'),
          'anon não executa conferir_caixa_van');

-- ================================================================ Van 1: gasto e suprimento; confere e bate
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_gasto(pg_temp.m(1), 30, (select gasolina from _v), now()), 'aplicado', 'gasto de 30');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(lancar_dinheiro_carlos(pg_temp.m(2), (select van1 from _v), priv.hoje(), 50), 'aplicado', 'suprimento de 50 (Carlos)');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select conferir_caixa_van(pg_temp.m(10), -1, now())$$, '22023', 'Valor inválido', 'contado negativo recusado');
select throws_ok($$select conferir_caixa_van(pg_temp.m(10), null, now())$$, '22023', 'Valor inválido', 'sem valor contado recusado');
select is(conferir_caixa_van(pg_temp.m(10), 120, now()), 'bateu', 'contou 120 = 100 − 30 + 50: bateu');
select is(conferir_caixa_van(pg_temp.m(10), 120, now()), 'repetido', 'reenvio do mesmo id é repetido');
select is((select (equipe_contado, equipe_saldo_calculado)::text from caixa_van where data = priv.hoje()),
          '(120.00,120.00)', 'a van lê a própria conferência (contado e calculado)');
select ok((select equipe_conferiu_por = 'a0000000-0000-0000-0000-000000000002' and equipe_conferiu_em is not null
           from caixa_van where data = priv.hoje()), 'guarda quem conferiu e quando');
select ok((select fechado_em is not null and fechado_por = 'a0000000-0000-0000-0000-000000000002'
                  and saldo_conferido = 120 and saldo_calculado = 120 and reposicao = 0
           from caixa_van where data = priv.hoje()), 'bateu: a equipe fecha o caixa com o saldo calculado (U18)');

-- ================================================================ conferir de novo com o caixa fechado: só guarda
select is(conferir_caixa_van(pg_temp.m(11), 110, now()), 'diferente', 'contou 110 depois de fechado: diferente');
select ok((select fechado_em is not null and saldo_conferido = 120 from caixa_van where data = priv.hoje()),
          'conferência depois do fechamento não muda o fechamento');
select is(conferir_caixa_van(pg_temp.m(11), 110, now()), 'repetido', 'reenvio não repete o aviso');

-- ================================================================ Van 2 não mexe no caixa da Van 1
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(conferir_caixa_van(pg_temp.m(20), 5, now()), 'diferente', 'Van 2 contou 5 no caixa vazio: diferente');
select ok((select fechado_em is null from caixa_van where van_id = (select van2 from _v) and data = priv.hoje()),
          'não bateu: o caixa fica aberto para o Carlos');
select is(conferir_caixa_van(pg_temp.m(21), 0, now()), 'bateu', 'Van 2 lançou o que faltava e bateu');
select ok((select fechado_em is not null from caixa_van where van_id = (select van2 from _v) and data = priv.hoje()),
          'depois de bater, fecha');
select is((select count(*)::int from caixa_van where van_id = (select van1 from _v) and data = priv.hoje() and equipe_contado = 110),
          0, 'Van 2 não lê o caixa da Van 1');

-- ================================================================ Carlos vê
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select (equipe_contado, equipe_saldo_calculado)::text from caixa_van where van_id = (select van1 from _v) and data = priv.hoje()),
          '(110.00,120.00)', 'vale a última conferência da Van 1');
select is((select count(*)::int from aviso where tipo = 'caixa_diferenca'), 2, 'um aviso por conferência diferente, sem duplicar no reenvio');
select matches((select texto from aviso where tipo = 'caixa_diferenca' and van_id = (select van1 from _v)), 'contou R\$ 110,00, o sistema calculou R\$ 120,00 \(falta de R\$ 10,00\)',
               'aviso com o contado, o calculado e a falta');
select throws_ok($$select conferir_caixa_van(pg_temp.m(30), 10, now())$$, '42501', null, 'o Carlos não usa o botão da van');

select * from finish();
rollback;
