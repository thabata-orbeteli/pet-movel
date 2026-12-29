-- Apagar o vale no Pagamento semanal tira o vale do caixa da van (Thábata 24/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('b1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Bia Banhista', 'banhista', 'diaria');
create temporary table _v as select (select id from van where nome = 'Van 1') as van1, priv.hoje() - 10 as dia;
grant select on _v to authenticated;
create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dd000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.cx(n int) returns caixa_van language sql as
  $$ select c from caixa_van c, _v where c.van_id = _v.van1 and c.data = _v.dia + n $$;
create function pg_temp.vale(n int, p_dia int, p_valor numeric) returns text language sql as
  $$ select lancar_no_caixa(pg_temp.m(n), (select van1 from _v), (select dia + p_dia from _v), 'vale', p_valor,
                            p_prestador => 'b1000000-0000-0000-0000-000000000001')::text $$;
create function pg_temp.id_vale(n int) returns uuid language sql as
  $$ select id from vale where movimento_caixa_id = pg_temp.m(n) $$;
create temporary table _ids (n int, id uuid);
grant all on _ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- ================================================================ caixa aberto
select pg_temp.vale(1, 0, 40);
select pg_temp.vale(2, 0, 15);
select is(saldo_caixa((pg_temp.cx(0)).id), -55::numeric, 'dois vales no caixa');
insert into _ids select 1, pg_temp.id_vale(1);
select throws_ok($$delete from movimento_caixa where id = pg_temp.m(1)$$, null, null, 'movimento com vale valendo não sai por fora');
select lives_ok($$select apagar_vale((select id from _ids where n = 1), 'lançado em dobro')$$, 'apaga o vale do caixa');
select is((select count(*)::int from movimento_caixa where id = pg_temp.m(1)), 0, 'saiu do caixa');
select is(saldo_caixa((pg_temp.cx(0)).id), -15::numeric, 'o saldo do caixa subiu; o outro vale continua');
select ok((select apagado_em is not null and motivo_apagado = 'lançado em dobro' and origem = 'caixa' and movimento_caixa_id is null
           from vale where id = (select id from _ids where n = 1)), 'o registro do vale continua guardado');
select throws_ok($$select apagar_vale((select id from _ids where n = 1), 'x')$$, 'P0002', null, 'apagar de novo é recusado');

-- ================================================================ caixa fechado que bateu
reset role;
update caixa_van set saldo_inicial = 100 where id = (pg_temp.cx(0)).id;
update caixa_van set fechado_em = now(), fechado_por = 'a0000000-0000-0000-0000-000000000001', saldo_calculado = 85, saldo_conferido = 85, reposicao = 0
where id = (pg_temp.cx(0)).id;
set local role authenticated;
select pg_temp.vale(3, 1, 20);
select is((pg_temp.cx(1)).saldo_inicial, 85::numeric, 'o dia seguinte começou com o que sobrou');
select apagar_vale(pg_temp.id_vale(2), 'errado');
select is((pg_temp.cx(0)).saldo_calculado, 100::numeric, 'fechado: o calculado subiu');
select is((pg_temp.cx(0)).saldo_conferido, 100::numeric, 'fechado que bateu: o saldo do fechamento subiu junto');
select ok((pg_temp.cx(0)).fechado_em is not null, 'continua fechado');
select is((pg_temp.cx(1)).saldo_inicial, 100::numeric, 'o dia seguinte aberto se refez');

-- ================================================================ fechado com outro valor contado, e o seguinte já fechado
reset role;
update caixa_van set fechado_em = now(), fechado_por = 'a0000000-0000-0000-0000-000000000001', saldo_calculado = 80, saldo_conferido = 77, reposicao = 0
where id = (pg_temp.cx(1)).id;
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select '00000000-0000-0000-0000-000000000001', van1, dia + 2, 77, now(), now(), 'a0000000-0000-0000-0000-000000000001', 77, 77, 0 from _v;
set local role authenticated;
select apagar_vale(pg_temp.id_vale(3), 'errado');
select is((pg_temp.cx(1)).saldo_calculado, 100::numeric, 'o calculado subiu');
select is((pg_temp.cx(1)).saldo_conferido, 77::numeric, 'o dinheiro contado pela equipe não muda');
select is((pg_temp.cx(2)).saldo_inicial, 77::numeric, 'o seguinte segue o contado: nada muda');
select is((select count(*)::int from aviso where tipo = 'caixa_seguinte_desatualizado' and data = (select dia + 1 from _v)), 0, 'e não precisa de aviso');

-- ================================================================ vale do Carlos e limites
insert into _ids select 9, lancar_vale('b1000000-0000-0000-0000-000000000001', priv.hoje(), 30, null, (select van1 from _v));
select lives_ok($$select apagar_vale((select id from _ids where n = 9), 'errado')$$, 'vale do Carlos continua apagando');
reset role;
select throws_ok($$update vale set movimento_caixa_id = null, apagado_em = null, apagado_por = null, motivo_apagado = null where id = (select id from _ids where n = 1)$$,
                 '23514', null, 'vale do caixa valendo precisa do movimento');

select * from finish();
rollback;
