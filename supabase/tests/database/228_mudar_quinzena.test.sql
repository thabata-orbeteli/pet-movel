-- 20261229030000 · Cancelar e alterar a quinzena (Tata 29/12): a data e as seguintes saem mesmo já mexidas, as anteriores ficam, a quinzena
-- passa a contar da data nova, na van e na posição escolhidas; só o admin, só quinzenal, só agendado.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(28);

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
create function pg_temp.mudar(p_n int, p_de date, p_para date) returns uuid language sql as $$
  select public.mudar_quinzena(pg_temp.at(p_n, p_de), p_para, (select id from public.van where nome = 'Van 3'), 1)
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select pg_temp.criar(1, 'quinzenal', 1, 'Van 1');
select pg_temp.criar(2, 'semanal', 1, 'Van 1');
select pg_temp.criar(3, 'semanal', 2, 'Van 3');
-- o Carlos já tinha trocado a van da data que vai sair
update atendimento set van_id = (select id from van where nome = 'Van 2') where id = pg_temp.at(1, (select d2 from _v));
select ok((select alterado_manualmente from atendimento where id = pg_temp.at(1, (select d2 from _v))), 'a data que vai sair já estava mexida');

-- Recusas
select throws_ok($$select pg_temp.mudar(1, d2, d2 + 6) from _v$$, '22023', 'Escolha um dia de segunda a sábado', 'domingo não');
select throws_ok($$select pg_temp.mudar(1, d2, d2) from _v$$, '22023', 'Escolha um dia novo, de hoje em diante', 'a mesma data não');
select throws_ok($$select pg_temp.mudar(1, d2, d1 - 14) from _v$$, '22023', 'Escolha um dia novo, de hoje em diante', 'data passada não');
select throws_ok($$select pg_temp.mudar(2, d2, nova) from _v$$, '22023', 'Este atendimento não é quinzenal', 'só quinzenal');
select throws_ok($$select public.mudar_quinzena(pg_temp.at(1, d2), nova, gen_random_uuid()) from _v$$, '22023', 'Van inválida', 'van que não existe não');
select throws_ok($$select public.mudar_quinzena(gen_random_uuid(), nova) from _v$$, 'P0002', 'Atendimento não encontrado', 'atendimento que não existe não');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select public.mudar_quinzena(gen_random_uuid(), nova) from _v$$, '42501', 'Sem permissão', 'a van não muda a quinzena');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- Muda
select lives_ok($$select pg_temp.mudar(1, d2, nova) from _v$$, 'altera a quinzena');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data = (select d2 from _v) and situacao <> 'cancelado'),
          0, 'a data mexida saiu da agenda');
select is((select v.nome from atendimento a join van v on v.id = a.van_id where a.id = pg_temp.at(1, (select d1 from _v))), 'Van 1', 'a data anterior fica como estava');
select results_eq($$select data from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and situacao <> 'cancelado'
                      and data > (select d1 from _v) and data < (select nova + 28 from _v) order by data$$,
                  $$select nova + n from _v, unnest(array[0, 14]) n order by 1$$, 'de 14 em 14 dias a partir da data nova');
select is((select string_agg(distinct v.nome, ',') from atendimento a join van v on v.id = a.van_id
            where a.cliente_id = 'c1000000-0000-0000-0000-000000000001' and a.data >= (select nova from _v) and a.situacao <> 'cancelado'),
          'Van 3', 'na van escolhida em todas as datas novas');
select ok((select bool_and(e.ordem < z.ordem) from atendimento e join atendimento z on z.data = e.data and z.cliente_id = 'c1000000-0000-0000-0000-000000000003'
            where e.cliente_id = 'c1000000-0000-0000-0000-000000000001' and e.data >= (select nova from _v) and e.situacao <> 'cancelado'),
          'na posição escolhida (antes do vizinho) em todas as datas novas');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data >= (select nova from _v) and alterado_manualmente),
          0, 'as datas novas não contam como mexidas');

-- Muda de novo, adiantando: as datas novas ainda não mexidas são refeitas
select lives_ok($$select pg_temp.mudar(1, nova, d2 + 2) from _v$$, 'altera outra vez, para antes');
select results_eq($$select data from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and situacao <> 'cancelado'
                      and data > (select d1 from _v) and data < (select d2 + 30 from _v) order by data$$,
                  $$select d2 + n from _v, unnest(array[2, 16]) n order by 1$$, 'sem sobra da quinzena anterior');

-- Outras datas mexidas mais à frente (Tata 29/12): mesma regra da ficha
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Cliente 4', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000004', 'Pet 4', (select id from especie where nome = 'Cão'), 'M';
create function pg_temp.dias4() returns int[] language sql as $$
  select array_agg(data - (select d1 from _v) order by data) from public.atendimento
   where cliente_id = 'c1000000-0000-0000-0000-000000000004' and situacao <> 'cancelado' and data <= (select d1 + 45 from _v)
$$;
select pg_temp.criar(4, 'quinzenal', 1, 'Van 1');
update atendimento set van_id = (select id from van where nome = 'Van 2')
 where id in (pg_temp.at(4, (select d1 from _v)), pg_temp.at(4, (select d1 + 28 from _v)));
select pg_temp.mudar(4, d1 + 14, d1 + 21) from _v;
select is(pg_temp.dias4(), array[0, 21, 35], 'a data mexida mais à frente também sai; a anterior, mesmo mexida, fica');
select is((select motivo_cancelamento from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000004' and data = (select d1 + 28 from _v) and situacao = 'cancelado'),
          (select 'Mudou a quinzena para ' || to_char(d1 + 21, 'DD/MM') from _v), 'com o motivo');
-- pula uma vez: a de 35 já mexida cai na quinzena nova e fica com a van que o Carlos escolheu
update atendimento set van_id = (select id from van where nome = 'Van 2') where id = pg_temp.at(4, (select d1 + 35 from _v));
select pg_temp.mudar(4, d1 + 21, d1 + 35) from _v;
select is(pg_temp.dias4(), array[0, 35], 'a mexida que já é da quinzena nova fica, sem repetir');
select is((select v.nome from atendimento a join van v on v.id = a.van_id where a.id = pg_temp.at(4, (select d1 + 35 from _v))), 'Van 2', 'com a van escolhida para ela');
-- reagendada de 35 para 37; a quinzena volta para 35: a de 37 sai e a de 35 nasce
update atendimento set data = (select d1 + 37 from _v) where id = pg_temp.at(4, (select d1 + 35 from _v));
select pg_temp.mudar(4, d1 + 37, d1 + 35) from _v;
select is(pg_temp.dias4(), array[0, 35], 'reagendada que volta para o dia dela: nasce de novo');
-- van já no local mais à frente: não mexe
reset role;
update atendimento set hora_no_local = now(), alterado_manualmente = true where id = pg_temp.at(4, (select d1 + 49 from _v));
set local role authenticated;
select pg_temp.mudar(4, d1 + 35, d1 + 42) from _v;
select ok(pg_temp.at(4, (select d1 + 49 from _v)) is not null, 'atendimento com a van no local fica');

-- Data nova mais de 2 semanas à frente (Tata 30/12): a posição começa nela, e projetar de novo não recria o banho de antes
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'Cliente 5', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000005', 'Pet 5', (select id from especie where nome = 'Cão'), 'M';
create function pg_temp.dias5() returns int[] language sql as $$
  select array_agg(data - (select d1 from _v) order by data) from public.atendimento
   where cliente_id = 'c1000000-0000-0000-0000-000000000005' and situacao <> 'cancelado' and data <= (select d1 + 45 from _v)
$$;
create function pg_temp.inicio5() returns int language sql as $$
  select max(vigencia_inicio) - (select d1 from _v) from public.recorrencia where cliente_id = 'c1000000-0000-0000-0000-000000000005'
$$;
select pg_temp.criar(5, 'quinzenal', 1, 'Van 1');
select pg_temp.mudar(5, d1 + 14, d1 + 30) from _v;
select is(pg_temp.inicio5(), 30, 'a ficha mostra o início na data nova');
select public.projetar_agenda();
select is(pg_temp.dias5(), array[0, 30, 44], 'projetar de novo não recria o banho de antes da data nova');
-- mudou de ideia: volta para antes do início da posição
select pg_temp.mudar(5, d1 + 30, d1 + 15) from _v;
select is(pg_temp.dias5(), array[0, 15, 29, 43], 'dá para adiantar para antes do início');
select is(pg_temp.inicio5(), 15, 'e o início acompanha');

-- Já em andamento
update atendimento set situacao = 'em_andamento' where id = pg_temp.at(1, (select d2 + 2 from _v));
select throws_ok($$select pg_temp.mudar(1, d2 + 2, nova) from _v$$, '22023', 'Só dá para mudar um atendimento que ainda não começou', 'já começou: não muda');

select * from finish();
rollback;
