-- Nota Fiscal do prestador com o vale no mês em que ele recebeu (Tata 31/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', nome, 'banhista', 'diaria'
from (values (1, 'Vale na virada'), (2, 'Só vale'), (3, 'Sem nota')) x(n, nome);
delete from escala where data in ('2026-12-26', '2027-01-02');

create function pg_temp.paga(p_n int, p_semana date, p_em timestamptz, p_valor numeric, p_total numeric) returns void language sql as $$
  insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, p_semana, p_em,
          'a0000000-0000-0000-0000-000000000001', jsonb_build_object('valor_diarias', 0, 'valor_horas', 0, 'comissoes', 0, 'vales', 0, 'extra', p_valor, 'ajuste', 0, 'total', p_total)) $$;
update prestador set emite_nf = false where id = 'f1000000-0000-0000-0000-000000000003';
create function pg_temp.vale(p_n int, p_data date, p_valor numeric, p_descontar date) returns void language sql as $$
  insert into vale (empresa_id, prestador_id, data, valor, origem, descontar_em)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, p_data, p_valor, 'carlos', p_descontar) $$;
create function pg_temp.nota(p_n int, p_mes date) returns numeric language sql as
  $$ select (x ->> 'total')::numeric from jsonb_array_elements(nf_do_mes(p_mes) -> 'pessoas') x
     where (x ->> 'prestador_id')::uuid = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- semana de 28/12 paga em 30/12 (300) + dois vales que descontam em 04/01; um vale da própria semana (50) já está no ganho
select pg_temp.paga(1, '2026-12-28', '2026-12-30 14:20-03', 300, 250);
select pg_temp.vale(1, '2026-12-29', 175, '2027-01-04');
select pg_temp.vale(1, '2026-12-29', 175, '2027-01-04');
select pg_temp.vale(1, '2026-12-28', 50, null);
select is(pg_temp.nota(1, '2026-12-01'), 650::numeric, 'dezembro: 300 + 350 de vale');
select is(pg_temp.nota(1, '2027-01-01'), null::numeric, 'janeiro ainda sem semana paga: nada negativo na lista');
select pg_temp.paga(1, '2027-01-04', '2027-01-09 10:00-03', 600, 250);
select is(pg_temp.nota(1, '2027-01-01'), 250::numeric, 'janeiro: 600 - 350 que ela já recebeu');
select is(pg_temp.nota(1, '2026-12-01'), 650::numeric, 'dezembro não muda depois');
select is((select array[(x ->> 'vale_adiantado')::numeric, (x ->> 'vale_anterior')::numeric]
           from jsonb_array_elements(nf_do_mes('2027-01-01') -> 'pessoas') x), array[0, 350]::numeric[], 'as partes vêm separadas');

-- adiado dentro do mesmo mês: a nota é o trabalho, uma vez só
select pg_temp.vale(1, '2027-01-05', 80, '2027-01-11');
select pg_temp.paga(1, '2027-01-11', '2027-01-16 10:00-03', 100, 20);
select is(pg_temp.nota(1, '2027-01-01'), 350::numeric, 'vale adiado no mesmo mês não muda a nota');

-- sem semana paga no mês, só o vale; vale apagado sai; quem não emite nota continua fora
select pg_temp.vale(2, '2026-12-29', 40, '2027-01-04');
select is(pg_temp.nota(2, '2026-12-01'), 40::numeric, 'só o vale: aparece na nota do mês');
update vale set apagado_em = now(), motivo_apagado = 'teste', apagado_por = 'a0000000-0000-0000-0000-000000000001' where prestador_id = 'f1000000-0000-0000-0000-000000000002';
select is(pg_temp.nota(2, '2026-12-01'), null::numeric, 'vale apagado sai da nota');
select pg_temp.vale(3, '2026-12-29', 40, '2027-01-04');
select is(pg_temp.nota(3, '2026-12-01'), null::numeric, 'quem não emite nota fica de fora');

-- vale lançado depois de a semana ser paga: conta no mês em que saiu e desconta quando a semana seguinte leva a correção
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('f1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Vale depois do pago', 'banhista', 'diaria');
select pg_temp.paga(4, '2026-12-28', '2026-12-30 10:00-03', 300, 300);
select pg_temp.vale(4, '2026-12-31', 350, null);
select pg_temp.paga(4, '2027-01-04', '2027-01-09 10:00-03', 600, 250);
select is(pg_temp.nota(4, '2026-12-01'), 650::numeric, 'vale depois do pago: dezembro 300 + 350');
select is(pg_temp.nota(4, '2027-01-01'), 250::numeric, 'e janeiro só o que foi pago');
-- semana negativa que vira o mês: ganho 300 e vale 500 em janeiro; fevereiro ganha 600 e leva o saldo de -200
select pg_temp.vale(4, '2027-01-26', 500, null);
select pg_temp.paga(4, '2027-01-25', '2027-01-30 10:00-03', 300, 0);
select pg_temp.paga(4, '2027-02-01', '2027-02-06 10:00-03', 600, 400);
select is(array[pg_temp.nota(4, '2027-01-01'), pg_temp.nota(4, '2027-02-01')], array[750, 400]::numeric[], 'saldo negativo na virada: 250 + 500 em janeiro, 400 em fevereiro');
select * from finish();
rollback;
