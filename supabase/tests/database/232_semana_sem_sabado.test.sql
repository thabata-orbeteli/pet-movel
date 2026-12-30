-- Semana sem ninguém na escala do sábado conta no mês do pagamento, no resultado e na nota (Thábata 30/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', nome, 'banhista', 'diaria'
from (values (1, 'Paga em dezembro'), (2, 'Paga em janeiro'), (3, 'Virada da noite')) x(n, nome);
delete from escala where data in ('2026-12-26', '2027-01-02');

create function pg_temp.paga(p_n int, p_semana date, p_em timestamptz, p_valor numeric) returns void language sql as $$
  insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, p_semana, p_em,
          'a0000000-0000-0000-0000-000000000001', jsonb_build_object('valor_diarias', 0, 'valor_horas', 0, 'comissoes', 0, 'vales', 0, 'extra', p_valor, 'ajuste', 0)) $$;
select pg_temp.paga(1, '2026-12-28', '2026-12-29 19:33-03', 100);
select pg_temp.paga(2, '2026-12-28', '2027-01-02 10:00-03', 20);
select pg_temp.paga(3, '2026-12-28', '2026-12-31 23:30-03', 3);   -- em UTC já é janeiro
select pg_temp.paga(1, '2026-12-21', '2027-01-02 10:00-03', 1000); -- semana antiga: sempre pelo sábado, mesmo sem escala

create function pg_temp.g(p_mes date) returns numeric language sql as
  $$ select coalesce(sum(valor), 0) from priv.ganho_van('00000000-0000-0000-0000-000000000001', p_mes) $$;
create function pg_temp.nota(p_mes date) returns numeric language sql as
  $$ select coalesce(sum((x ->> 'total')::numeric), 0) from jsonb_array_elements(nf_do_mes(p_mes) -> 'pessoas') x $$;
create function pg_temp.res(p_mes date) returns numeric language sql as
  $$ select (resultado_mes(p_mes) -> 'total' ->> 'prestadores')::numeric $$;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is(pg_temp.g('2026-12-01'), 1103::numeric, 'sem sábado: pagos até 31/12 (horário de São Paulo) em dezembro; semana antiga pelo sábado');
select is(pg_temp.g('2027-01-01'), 20::numeric, 'quem foi pago em janeiro entra em janeiro');
select is(pg_temp.nota('2026-12-01'), 1103::numeric, 'nota de dezembro igual ao resultado');
select is(pg_temp.nota('2027-01-01'), 20::numeric, 'nota de janeiro igual ao resultado');
select is(pg_temp.res('2026-12-01'), 1103::numeric, 'linha Prestadores do resultado de dezembro');
select is(pg_temp.res('2027-01-01'), 20::numeric, 'linha Prestadores do resultado de janeiro');
select is((select (x ->> 'pagas')::int from jsonb_array_elements(nf_do_mes('2027-01-01') -> 'semanas') x where x ->> 'semana' = '2026-12-28'),
          3, 'a semana aparece como paga em janeiro, sem aviso de "ninguém pago"');

-- alguém entra na escala do sábado: volta a regra geral
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', '2027-01-02', (select id from van where nome = 'Van 1'), 'f1000000-0000-0000-0000-000000000001', 'banhista';
select is(pg_temp.g('2026-12-01'), 1000::numeric, 'com escala no sábado: a semana sai de dezembro');
select is(pg_temp.g('2027-01-01'), 123::numeric, 'com escala no sábado: entra toda em janeiro');
select is(pg_temp.nota('2027-01-01'), 123::numeric, 'a nota acompanha');

set local role authenticated;
select throws_ok($$select priv.mes_da_semana_paga('00000000-0000-0000-0000-000000000001', '2026-12-28', now())$$, '42501', null, 'função interna não é chamada de fora');
select * from finish();
rollback;
