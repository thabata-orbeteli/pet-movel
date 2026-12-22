-- Suprimento lançado na véspera (Thábata 21/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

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
create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dd000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.cx(p_van uuid, p_dia date) returns public.caixa_van language sql as
  $$ select * from public.caixa_van where van_id = p_van and data = p_dia $$;

-- hoje: caixa aberto com 100
insert into caixa_van (empresa_id, van_id, data, saldo_inicial)
select '00000000-0000-0000-0000-000000000001', van1, priv.hoje(), 100 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(lancar_dinheiro_carlos(pg_temp.m(1), (select van1 from _v), priv.hoje() + 1, 50), 'aplicado', 'suprimento para amanhã');
select is(lancar_dinheiro_carlos(pg_temp.m(1), (select van1 from _v), priv.hoje() + 1, 50), 'repetido', 'clique repetido não duplica');
select is((pg_temp.cx((select van1 from _v), priv.hoje() + 1)).saldo_inicial, 100.00::numeric(10,2), 'amanhã começa com o saldo de hoje');
select is((select count(*)::int from aviso where tipo = 'caixa_anterior_aberto'), 0, 'sem aviso de caixa não fechado na véspera');
select is(lancar_dinheiro_carlos(pg_temp.m(2), (select van1 from _v), priv.hoje() + 3, 20), 'aplicado', 'e para daqui a 3 dias');
select is(lancar_dinheiro_carlos(pg_temp.m(7), (select van1 from _v), priv.hoje() + 7, 20), 'aplicado', '7 dias à frente ainda vale');
select throws_ok($$select lancar_no_caixa(pg_temp.m(3), (select van1 from _v), priv.hoje() + 1, 'gasto', 10, (select gasolina from _v))$$,
                 '22023', null, 'gasto em dia futuro continua recusado');

-- a van usa o caixa de hoje: os seguintes se refazem
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_gasto(pg_temp.m(4), 30, (select gasolina from _v), now()), 'aplicado', 'gasto de 30 hoje');
select is(saldo_caixa((select id from caixa_van where data = priv.hoje())), 70.00::numeric, 'o suprimento de amanhã não entra em hoje');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((pg_temp.cx((select van1 from _v), priv.hoje() + 1)).saldo_inicial, 70.00::numeric(10,2), 'amanhã passa a começar com 70');
select is((pg_temp.cx((select van1 from _v), priv.hoje() + 3)).saldo_inicial, 120.00::numeric(10,2), 'o outro dia: 70 + 50');
select lives_ok($$select fechar_caixa((pg_temp.cx((select van1 from _v), priv.hoje())).id, 65, 0)$$, 'fecha hoje com 65 contados');
select is((pg_temp.cx((select van1 from _v), priv.hoje() + 1)).saldo_inicial, 65.00::numeric(10,2), 'amanhã começa com o contado');

-- quando o dia chega: caixa de hoje da Van 2 criado na véspera, com o de ontem ainda aberto
reset role;
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em)
select '00000000-0000-0000-0000-000000000001'::uuid, van2, priv.hoje() - 1, 10, now() - interval '1 day' from _v
union all
select '00000000-0000-0000-0000-000000000001'::uuid, van2, priv.hoje(), 10, now() - interval '1 day' from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(registrar_gasto(pg_temp.m(5), 1, (select gasolina from _v), now()), 'aplicado', 'primeiro uso do caixa no dia');
select is(registrar_gasto(pg_temp.m(6), 1, (select gasolina from _v), now()), 'aplicado', 'segundo uso');
reset role;
select is((select count(*)::int from aviso where tipo = 'caixa_anterior_aberto' and van_id = (select van2 from _v)), 1,
          'o aviso do caixa de ontem sai uma vez, na abertura de verdade');
select is((select count(*)::int from caixa_van where van_id = (select van2 from _v)), 2, 'nenhum caixa a mais');

select * from finish();
rollback;
