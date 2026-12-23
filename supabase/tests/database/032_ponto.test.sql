-- T36 · Ponto: contas, permissão e idempotência
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

-- ================================================================ contas (função pura)
select is((select row(minutos, almoco_minutos, pendente)::text from horas_do_ponto(
             '2026-12-01 08:02-03', '2026-12-01 12:10-03', '2026-12-01 12:50-03', '2026-12-01 17:00-03')),
          '(498,40,f)', 'da entrada à saída menos o almoço marcado (8h58 − 40 min)');
select is((select minutos from horas_do_ponto('2026-12-01 08:00-03', null, null, '2026-12-01 17:00-03')), 480,
          'esqueceu o almoço: desconta 1 hora');
select is((select minutos from horas_do_ponto('2026-12-01 08:00-03', '2026-12-01 12:00-03', null, '2026-12-01 17:00-03')), 480,
          'marcou só a saída para o almoço: desconta 1 hora');
select is((select minutos from horas_do_ponto('2026-12-20 08:00-03', null, null, '2026-12-20 17:00-03')), 510, 'desde 20/12/2026, almoço não marcado desconta 30 min');
select is((select minutos from horas_do_ponto('2026-12-21 08:00-03', '2026-12-21 12:00-03', '2026-12-21 13:00-03', '2026-12-21 17:00-03')), 480, 'almoço marcado vale o marcado');
select is((select row(minutos, pendente)::text from horas_do_ponto('2026-12-01 08:00-03', null, null, null)), '(,t)',
          'esqueceu a saída: pendente para o Carlos');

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
  (select id from prestador where nome = 'José Bispo') as bispo,
  (select id from prestador where nome = 'Larissa') as larissa;
grant select on _v to authenticated;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', priv.hoje(), van1, bispo, 'tosador' from _v;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- R85: o ponto da van só aceita hora de hoje (Brasília) e nunca no futuro (vira now()); o cenário usa os
-- últimos 25 minutos. Entre 0h e 0h30 o dia ainda não tem esse tempo: os 14 testes abaixo são pulados.
select (now() at time zone 'America/Sao_Paulo')::time < time '00:30' as madrugada \gset
\if :madrugada
select skip('ponto da van: entre 0h e 0h30 de Brasília o dia ainda não tem os 25 minutos do cenário', 14);
\else
-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is((select array_agg(nome || ':' || na_escala order by na_escala desc, nome) from prestadores_do_ponto()),
          array['José Bispo:true'], 'só quem recebe por hora aparece, com quem está na escala marcado');
select throws_ok($$select bater_ponto(pg_temp.m(1), (select larissa from _v), 'entrada', now())$$, '22023',
                 'Esta pessoa não marca ponto', 'quem recebe por diária não marca ponto');
select is(bater_ponto(pg_temp.m(1), (select bispo from _v), 'entrada', now() - interval '25 minutes'), 'aplicado', 'entrada');
select is(bater_ponto(pg_temp.m(1), (select bispo from _v), 'entrada', now() - interval '25 minutes'), 'repetido', 'reenvio é repetido');
select is(bater_ponto(pg_temp.m(2), (select bispo from _v), 'entrada', now() - interval '15 minutes'), 'repetido',
          'segunda entrada não sobrescreve a primeira');
select is(bater_ponto(pg_temp.m(3), (select bispo from _v), 'saida_almoco', now() - interval '22 minutes'), 'aplicado', 'saí para o almoço');
select is(bater_ponto(pg_temp.m(4), (select bispo from _v), 'volta_almoco', now() - interval '2 minutes'), 'aplicado', 'voltei');
select is((select row(minutos, almoco_minutos, pendente)::text from ponto_de_hoje()), '(,20,t)',
          'trabalhado hoje: sem saída ainda é pendente; almoço de 20 min');
select is((select count(*)::int from ponto) + (select count(*)::int from ponto_marcacao), 0,
          'a van não lê as tabelas de ponto direto');

-- ================================================================ Van 2 (fora da escala)
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select throws_ok($$select bater_ponto(pg_temp.m(1), (select bispo from _v), 'entrada', now() - interval '25 minutes')$$, '22023',
                 'Marcação não encontrada', 'id de marcação de outra van não vira "repetido"');
select is(bater_ponto(pg_temp.m(5), (select bispo from _v), 'saida', now()), 'aplicado', 'saída marcada em outra van');
reset role;
select is((select count(*)::int from aviso where tipo = 'ponto_fora_escala'), 1, 'fora da escala: o Carlos é avisado');
select is((select count(*)::int from ponto_marcacao), 5, 'cada marcação guardada uma vez (inclusive a que não sobrescreveu)');

-- ================================================================ correção do Carlos, com registro
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update ponto set entrada = entrada + interval '1 minute' where prestador_id = (select bispo from _v);
reset role;
select ok((select count(*) = 1 from log_alteracao where tabela = 'ponto' and campo = 'entrada'
             and usuario_id = 'a0000000-0000-0000-0000-000000000001'), 'correção do Carlos fica registrada');

\endif

select * from finish();
rollback;
