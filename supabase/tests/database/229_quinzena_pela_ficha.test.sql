-- 20261229220000 · Mudar a quinzena pela ficha (Tata 29/12): o dia já trocado de van sai da Agenda, como no botão da Agenda;
-- o mexido que já cai na quinzena nova fica; semanal não muda de regra.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'van01', 'Van 1', 'van', id from van where nome = 'Van 1';

-- 1 = quinzenal que muda; 2 = semanal; 3 = vizinho na van e na data novas
insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', 'Cliente ' || n, '09010000' from generate_series(1, 3) n;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', ('c1000000-0000-0000-0000-00000000000' || n)::uuid,
       'Pet ' || n, (select id from especie where nome = 'Cão'), 'M' from generate_series(1, 3) n;

-- d1 = segunda daqui a 1 ou 2 semanas; d2 = a quinzena seguinte (a que muda); nova = a terça da semana depois de d2
create temporary table _v as
select x.d1, x.d1 + 14 as d2, x.d1 + 22 as nova, case when public.semana_ciclo(x.d1) in ('A', 'C') then 'AC' else 'BD' end as quinzena
from (select date_trunc('week', priv.hoje())::date + 7 as d1) x;
grant select on _v to authenticated;

create function pg_temp.criar(p_n int, p_freq text, p_dia int, p_van text) returns uuid language sql as $$
  select public.criar_recorrencia(('c1000000-0000-0000-0000-00000000000' || p_n)::uuid,
    jsonb_build_object('frequencia', p_freq, 'quinzena', case when p_freq = 'quinzenal' then (select quinzena from _v) end,
                       'dia_semana', p_dia, 'van_id', (select id from van where nome = p_van), 'vigencia_inicio', priv.hoje()),
    jsonb_build_array(jsonb_build_object('pet_id', ('be000000-0000-0000-0000-00000000000' || p_n)::uuid, 'servico_id', (select id from servico where nome = 'Banho'))))
$$;
create function pg_temp.at(p_n int, p_data date) returns uuid language sql as $$
  select id from public.atendimento where cliente_id = ('c1000000-0000-0000-0000-00000000000' || p_n)::uuid and data = p_data and situacao <> 'cancelado'
$$;
create function pg_temp.dias(p_n int) returns int[] language sql as $$
  -- dias do cliente na Agenda, contados a partir de d1
  select array_agg(data - (select d1 from _v) order by data) from public.atendimento
   where cliente_id = ('c1000000-0000-0000-0000-00000000000' || p_n)::uuid and situacao <> 'cancelado' and data <= (select d1 + 36 from _v)
$$;
create function pg_temp.trocar_van(p_n int, p_dia int) returns void language sql as $$
  update public.atendimento set van_id = (select id from public.van where nome = 'Van 2') where id = pg_temp.at(p_n, (select d1 + p_dia from _v))
$$;
create function pg_temp.rec(p_n int) returns uuid language sql as $$
  select id from public.recorrencia where cliente_id = ('c1000000-0000-0000-0000-00000000000' || p_n)::uuid order by vigencia_inicio desc, created_at desc limit 1
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select pg_temp.criar(1, 'quinzenal', 1, 'Van 1');
select pg_temp.criar(2, 'semanal', 1, 'Van 1');
select pg_temp.criar(3, 'quinzenal', 1, 'Van 1');

-- 1: dois dias com a van trocada; a quinzena passa para a semana seguinte (mesmo dia da semana)
select pg_temp.trocar_van(1, 0), pg_temp.trocar_van(1, 14);
select is(pg_temp.dias(1), array[0, 14, 28], 'antes: de 14 em 14');
select lives_ok($$select public.mudar_proximo_banho(pg_temp.rec(1), d1 + 7) from _v$$, 'muda a quinzena pela ficha');
select is(pg_temp.dias(1), array[7, 21, 35], 'só os dias da quinzena nova; os de van trocada saíram');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and situacao = 'cancelado'
            and motivo_cancelamento = (select 'Mudou a quinzena para ' || to_char(d1 + 7, 'DD/MM') from _v)), 2, 'ficam cancelados, com o motivo');

-- de novo, para outro dia da semana, com horário junto ("Outra coisa")
select pg_temp.trocar_van(1, 7);
select public.mudar_proximo_banho(pg_temp.rec(1), d1 + 9, '{"janela_inicio":"09:00","janela_fim":"11:00"}') from _v;
select is(pg_temp.dias(1), array[9, 23], 'outra mudança: também sem sobra');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and situacao = 'agendado'
            and data >= (select d1 from _v) and janela_inicio is distinct from '09:00'), 0, 'o horário novo vai junto');

-- mexido que continua na quinzena: adia uma vez (14 dias); o de 14 fica com a van que o Carlos escolheu
select pg_temp.trocar_van(3, 0), pg_temp.trocar_van(3, 14);
select public.mudar_proximo_banho(pg_temp.rec(3), d1 + 14) from _v;
select is(pg_temp.dias(3), array[14, 28], 'só o dia antes da data nova saiu');
select is((select v.nome from atendimento a join van v on v.id = a.van_id where a.id = pg_temp.at(3, (select d1 + 14 from _v))), 'Van 2', 'a van trocada fica');

-- reagendado: 14 virou 16; a quinzena passa a contar de 16
update atendimento set data = (select d1 + 16 from _v) where id = pg_temp.at(3, (select d1 + 14 from _v));
select public.mudar_proximo_banho(pg_temp.rec(3), d1 + 16) from _v;
select is(pg_temp.dias(3), array[16, 30], 'o reagendado vira o dia da quinzena, sem repetir');
select is((select recorrencia_id from atendimento where id = pg_temp.at(3, (select d1 + 16 from _v))), pg_temp.rec(3), 'e fica ligado à posição nova');
-- adiantado para 15 e a ficha confirma 16: o 15 sai e o 16 nasce
update atendimento set data = (select d1 + 15 from _v) where id = pg_temp.at(3, (select d1 + 16 from _v));
select public.mudar_proximo_banho(pg_temp.rec(3), d1 + 16) from _v;
select is(pg_temp.dias(3), array[16, 30], 'o reagendado para antes sai e o dia certo nasce');

-- van já no local: não mexe
reset role;
update atendimento set hora_no_local = now(), alterado_manualmente = true where id = pg_temp.at(3, (select d1 + 16 from _v));
set local role authenticated;
select public.mudar_proximo_banho(pg_temp.rec(3), d1 + 23) from _v;
select ok(pg_temp.at(3, (select d1 + 16 from _v)) is not null, 'atendimento com a van no local fica');

-- semanal: continua como era (o mexido fica)
select pg_temp.trocar_van(2, 0);
select public.mudar_proximo_banho(pg_temp.rec(2), d1 + 2) from _v;
select is((pg_temp.dias(2))[1:3], array[0, 2, 9], 'semanal: o dia mexido fica como o Carlos deixou');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select public.mudar_proximo_banho('00000000-0000-0000-0000-000000000009', d1) from _v$$, 'P0002', null, 'a van não muda a quinzena');

select * from finish();
rollback;
