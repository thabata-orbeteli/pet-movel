-- Mexer num dia reajusta os caixas seguintes, inclusive os fechados (Thábata 28/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
create temporary table _v as select (select id from van where nome = 'Van 3') as van, priv.hoje() - 20 as dia,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and uso <> 'mes' and ativa limit 1) as cat;
grant select on _v to authenticated;
create function pg_temp.cx(n int) returns caixa_van language sql as
  $$ select c from caixa_van c, _v where c.van_id = _v.van and c.data = _v.dia + n $$;
create function pg_temp.gasto(n int, v numeric) returns text language sql as
  $$ select lancar_no_caixa(gen_random_uuid(), (select van from _v), (select dia + n from _v), 'gasto', v, (select cat from _v)) $$;
create function pg_temp.fechar(n int, rep numeric default 0) returns void language sql as
  $$ select fechar_caixa((pg_temp.cx(n)).id, null, rep, null) $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- o caso da Van 3: dia 0 gasta 25, com suprimento de 25 e mais uma reposição de 25; dias 6, 7 e 8 já fechados
select pg_temp.gasto(0, 25);
select lancar_dinheiro_carlos(gen_random_uuid(), (select van from _v), (select dia from _v), 25, null);
select pg_temp.fechar(0, 25);
select pg_temp.gasto(6, 12);
select pg_temp.fechar(6);
select pg_temp.gasto(7, 3);
select pg_temp.fechar(7);
select pg_temp.gasto(8, 1);
select is((pg_temp.cx(6)).saldo_inicial, 25::numeric, 'a reposição do dia 0 virou o saldo inicial do dia 6');
select is((pg_temp.cx(8)).saldo_inicial, 10::numeric, 'dia 8 começa com 10');

select reabrir_caixa((pg_temp.cx(0)).id, 'reposição repetida');
select pg_temp.fechar(0, 0);
select is((pg_temp.cx(6)).saldo_inicial, 0::numeric, 'dia 6, fechado, passa a começar com zero');
select is((pg_temp.cx(6)).saldo_calculado, -12::numeric, 'e o calculado acompanha');
select is((pg_temp.cx(6)).saldo_conferido, 0::numeric, 'negativo passa como zero');
select ok((pg_temp.cx(6)).fechado_em is not null, 'continua fechado');
select is((pg_temp.cx(7)).saldo_inicial, 0::numeric, 'dia 7, também fechado, se ajusta');
select is((pg_temp.cx(8)).saldo_inicial, 0::numeric, 'dia 8, aberto, se ajusta');

-- falta o suprimento do dia 6: entra e tudo acompanha
select reabrir_caixa((pg_temp.cx(6)).id, 'faltava o suprimento');
select lancar_dinheiro_carlos(gen_random_uuid(), (select van from _v), (select dia + 6 from _v), 20, null);
select pg_temp.fechar(6);
select is((pg_temp.cx(7)).saldo_conferido, 5::numeric, 'dia 7: 8 − 3');
select is((pg_temp.cx(8)).saldo_inicial, 5::numeric, 'dia 8 começa com 5');

-- dinheiro contado pela equipe não muda; o Carlos é avisado e o dia seguinte segue o contado
reset role;
update caixa_van set equipe_conferiu_em = now(), equipe_conferiu_por = 'a0000000-0000-0000-0000-000000000001',
  equipe_contado = 5, equipe_saldo_calculado = 5 where id = (pg_temp.cx(7)).id;
set local role authenticated;
select reabrir_caixa((pg_temp.cx(6)).id, 'mais um gasto');
select pg_temp.gasto(6, 2);
select pg_temp.fechar(6);
select is((pg_temp.cx(7)).saldo_conferido, 5::numeric, 'o contado pela equipe não muda');
select is((pg_temp.cx(7)).saldo_calculado, 3::numeric, 'o calculado sim: a tela mostra a diferença');
select is((pg_temp.cx(8)).saldo_inicial, 5::numeric, 'o dia seguinte segue o dinheiro contado');
select is((select count(*)::int from aviso where tipo = 'caixa_seguinte_desatualizado' and data = (select dia + 6 from _v)), 1, 'um aviso só');
select ok(has_function_privilege('authenticated', 'priv.recalcular_caixas_seguintes(uuid)', 'execute') is false, 'função interna continua fechada');

-- dia sem suprimento nem gasto, com R$ 0 do dia anterior: a van abre, confirma zero e o caixa fecha
reset role;
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van02@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van', id from van where nome = 'Van 2';
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select '00000000-0000-0000-0000-000000000001', id, priv.hoje() - 1, 0, now(), 'a0000000-0000-0000-0000-000000000001', 0, 0, 0 from van where nome = 'Van 2';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select ok(abrir_caixa(0, now()) is not null, 'abre com zero');
select is((select saldo_inicial from caixa_van where data = priv.hoje()), 0::numeric, 'mantém o zero do dia anterior');
select is(conferir_caixa_van('cf000000-0000-0000-0000-000000000001', 0, now()), 'bateu', 'confirma zero sem nenhum movimento');
select ok((select fechado_em is not null and saldo_conferido = 0 from caixa_van where data = priv.hoje()), 'e o caixa fecha com zero');

select * from finish();
rollback;
