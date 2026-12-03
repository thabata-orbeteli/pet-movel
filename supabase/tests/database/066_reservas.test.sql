-- T70 · Reservas de férias: saldo = inicial + guardados − usados; guardar o mês é idempotente; divisão soma 100;
-- usar mais que o saldo é recusado; van não lê
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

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
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) as cat;
grant select on _v to authenticated;

create temporary table _p as select (select id from prestador where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) as p;
grant select on _p to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok($$select salvar_reserva(null, (select p from _p), 0, 100, date_trunc('month', priv.hoje())::date, true,
                   array[(select van1 from _v), (select van2 from _v)], array[50, 40])$$,
                 '22023', 'Os percentuais das vans precisam somar 100%', 'divisão que não soma 100 é recusada');
create temporary table _r as select salvar_reserva(null, p, 500, 100.01, (date_trunc('month', priv.hoje()) - interval '1 month')::date, true,
                   array[(select van1 from _v), (select van2 from _v), (select van3 from _v)], array[33.33, 33.33, 33.34]) as id from _p;
grant select on _r to authenticated;
select throws_ok($$select salvar_reserva(null, (select p from _p), 0, 10, date_trunc('month', priv.hoje())::date, true,
                   array[(select van1 from _v)], array[100])$$, '22023', 'Esta pessoa já tem reserva', 'uma reserva por pessoa');

select is(garantir_reservas(priv.hoje()), 2, 'guarda o mês e o anterior que faltava (começou no mês passado)');
select is(garantir_reservas(priv.hoje()), 0, 'rodar duas vezes não duplica');
select is(garantir_reservas((date_trunc('month', priv.hoje()) - interval '2 months')::date), 0, 'antes do início: nada');
select throws_ok($$select garantir_reservas((date_trunc('month', priv.hoje()) + interval '1 month')::date)$$,
                 '22023', 'Mês futuro: a reserva é guardada quando o mês chega', 'nunca mês futuro');
select is((select sum(value::numeric) from reserva_movimento m, jsonb_each_text(m.vans) where m.tipo = 'guardado' and m.mes = date_trunc('month', priv.hoje())::date),
          100.01::numeric, 'divisão por van do guardado soma o valor mensal');
select is(saldo_reserva((select id from _r)), 700.02::numeric, 'saldo = 500 + 100,01 + 100,01');

select throws_ok($$select usar_reserva((select id from _r), 700.03, priv.hoje(), 'férias')$$,
                 '22023', 'Valor maior que o saldo da reserva (R$ 700,02)', 'usar mais que o saldo é recusado');
select ok(usar_reserva((select id from _r), 200, priv.hoje(), 'férias de dezembro') is not null, 'usa 200');
select is(saldo_reserva((select id from _r)), 500.02::numeric, 'saldo = inicial + guardados − usados');
select ok(usar_reserva((select id from _r), 300, priv.hoje(), 'mais férias') is not null, 'usa mais 300 (saldo 200,02)');
select throws_ok($$select salvar_reserva((select id from _r), (select p from _p), 0, 100.01, (date_trunc('month', priv.hoje()) - interval '1 month')::date, true,
                   array[(select van1 from _v)], array[100])$$,
                 '22023', 'Com esse saldo inicial a reserva ficaria negativa (já foi usado mais)', 'edição não deixa o saldo negativo');
-- fechar um mês cria o guardado dele antes
reset role;
update reserva set mes_inicio = (date_trunc('month', priv.hoje()) - interval '3 months')::date;
insert into mes_financeiro (empresa_id, mes) values ('00000000-0000-0000-0000-000000000001', (date_trunc('month', priv.hoje()) - interval '3 months')::date);
update mes_financeiro set situacao = 'fechado', fechado_em = now() where mes = (date_trunc('month', priv.hoje()) - interval '3 months')::date;
select is((select count(*)::int from reserva_movimento where tipo = 'guardado' and mes = (date_trunc('month', priv.hoje()) - interval '3 months')::date), 1,
          'fechar o mês cria o guardado dele');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from reserva) + (select count(*)::int from reserva_van) + (select count(*)::int from reserva_movimento), 0,
          'van não lê reservas');

select * from finish();
rollback;
