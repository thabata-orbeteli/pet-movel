-- U102 · Frequência "a cada N semanas" (1, 2, 3, 4), sem letras; troca do próximo banho; quinzena antiga = mesmas datas
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _d as
select (select id from servico where nome = 'Banho') as banho, (select id from especie where nome = 'Cão') as cao,
       (priv.hoje() + 7 - extract(isodow from priv.hoje())::int + 2) as terca;   -- terça da semana que vem

insert into cliente (id, nome, cep) values ('cb000000-0000-0000-0000-000000000001', 'Cliente Frequencia', '01001000');
insert into pet (id, cliente_id, nome, especie_id, porte)
values ('bb000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-000000000001', 'Thor', (select cao from _d), 'M');

-- quinzena antiga (A e C) cai exatamente nas semanas A e C, por 20 semanas
insert into recorrencia (id, cliente_id, frequencia, quinzena, dia_semana, vigencia_inicio)
values ('db000000-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-000000000001', 'quinzenal', 'AC', 2, '2026-12-01');
select is((select count(*)::int from generate_series(date '2026-12-01', date '2027-04-30', interval '1 day') d
            where recorrencia_cai_em((select r from recorrencia r where id = 'db000000-0000-0000-0000-000000000001'), d::date)
               <> (extract(isodow from d) = 2 and semana_ciclo(d::date) in ('A', 'C'))), 0,
          'quinzenal A e C (convertida para de 2 em 2 semanas) = as mesmas datas de antes');
select is((select intervalo_semanas from recorrencia where id = 'db000000-0000-0000-0000-000000000001'), 2::smallint, 'quinzenal = 2 semanas');
delete from recorrencia where id = 'db000000-0000-0000-0000-000000000001';

-- N = 1, 2, 3, 4 a partir do "Primeiro banho em" (terça da semana que vem)
create temporary table _n as
select n, public.criar_recorrencia('cb000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', case n when 1 then 'semanal' when 2 then 'quinzenal' else 'semanas' end,
                     'intervalo_semanas', n, 'data_base', (select terca from _d) - 1,
                     'dia_semana', 2, 'vigencia_inicio', (select terca from _d)),
  jsonb_build_array(jsonb_build_object('pet_id', 'bb000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d)))) as id
from generate_series(1, 4) n;
-- só a de N=1 projeta dias (um atendimento por cliente e dia); a regra é conferida direto
select is((select array_agg(d::date - (select terca from _d) order by d) from generate_series((select terca from _d), (select terca from _d) + 84, interval '1 day') d
            where recorrencia_cai_em((select r from recorrencia r where id = (select id from _n where n = 3)), d::date)),
          array[0, 21, 42, 63, 84], 'a cada 3 semanas: 0, 21, 42, 63 e 84 dias depois do primeiro banho');
select is((select array_agg(d::date - (select terca from _d) order by d) from generate_series((select terca from _d), (select terca from _d) + 84, interval '1 day') d
            where recorrencia_cai_em((select r from recorrencia r where id = (select id from _n where n = 4)), d::date)),
          array[0, 28, 56, 84], 'a cada 4 semanas');
select is((select array_agg(d::date - (select terca from _d) order by d) from generate_series((select terca from _d), (select terca from _d) + 28, interval '1 day') d
            where recorrencia_cai_em((select r from recorrencia r where id = (select id from _n where n = 2)), d::date)),
          array[0, 14, 28], 'quinzenal: de 2 em 2 semanas');
select is((select count(*)::int from generate_series((select terca from _d), (select terca from _d) + 27, interval '1 day') d
            where recorrencia_cai_em((select r from recorrencia r where id = (select id from _n where n = 1)), d::date)), 4, 'semanal: toda terça');
select ok((select quinzena is not null from recorrencia where id = (select id from _n where n = 2)), 'quinzenal nova ganha a letra antiga só para leitura');
select throws_ok($$select public.criar_recorrencia('cb000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'semanas', 'intervalo_semanas', 9, 'data_base', (select terca from _d) - 1, 'dia_semana', 2, 'vigencia_inicio', (select terca from _d)),
  jsonb_build_array(jsonb_build_object('pet_id', 'bb000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d))))$$,
  '23514', null, 'no máximo a cada 8 semanas');

-- "Dia ou data": próximo banho na quinta seguinte (2 dias depois); o banho de terça que ninguém mexeu sai
delete from recorrencia where id in (select id from _n where n in (2, 3, 4));
create temporary table _m as select public.mudar_proximo_banho((select id from _n where n = 1), (select terca from _d) + 2) as id;
select is((select array_agg(data - (select terca from _d) order by data) from atendimento
            where cliente_id = 'cb000000-0000-0000-0000-000000000001' and situacao = 'agendado' and data <= (select terca from _d) + 16),
          array[2, 9, 16], 'depois da troca: quinta, e de semana em semana; a terça antiga saiu');
select is((select dia_semana from recorrencia where id = (select id from _m)), 4::smallint, 'o dia da semana sai da data');
select throws_ok($$select public.mudar_proximo_banho((select id from _m), (select terca from _d) + 5)$$, '22023', null,
  'domingo não');

select * from finish();
rollback;
