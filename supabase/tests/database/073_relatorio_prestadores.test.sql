-- T76 · Relatório de prestadores pela escala do dia: dias, pets, intervalo, esperas, tempo de serviço "em N de M",
-- tosas e recados; motorista sem tempo de serviço; nada de valor
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from servico where nome = 'Tosa da raça') as tosa;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'Cliente ' || n, '09010000' from _v, generate_series(1, 3) n;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, 'Pet ' || n, cao, 'P'
from _v, (values (1, 1), (2, 2), (3, 3), (4, 3)) x(n, c);
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, funcao::funcao_prestador, 'diaria'
from _v, (values (1, 'Angela', 'banhista'), (2, 'Rui', 'motorista')) x(n, nome, funcao);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, d, v1, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, f::funcao_prestador
from _v, unnest(array['2026-11-03'::date, '2026-11-04']) d, (values (1, 'banhista'), (2, 'motorista')) x(n, f);

-- hora h:m de um dia em Brasília
create function pg_temp.h(p_dia date, p_hora text) returns timestamptz language sql as
  $$ select (p_dia + p_hora::time) at time zone 'America/Sao_Paulo' $$;
create function pg_temp.at(p_n int, p_cli int, p_data date, p_local text, p_ini text, p_fin text, p_ent text,
                           p_recado text default null, p_problema boolean default false) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_no_local, hora_iniciado,
                           hora_finalizado, hora_entregue, recado_equipe, recado_problema)
  select ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid, emp, p_data, v1, ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid,
         p_n, 'finalizado', pg_temp.h(p_data, p_local), pg_temp.h(p_data, p_ini), pg_temp.h(p_data, p_fin), pg_temp.h(p_data, p_ent),
         p_recado, p_problema from _v
$$;
create function pg_temp.item(p_n int, p_pet int, p_serv uuid) returns void language sql as $$
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  select emp, ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid, ('be000000-0000-0000-0000-00000000000' || p_pet)::uuid, p_serv, true from _v
$$;

select pg_temp.at(1, 1, '2026-11-03', '10:00', '10:10', '11:00', '11:30', 'pele irritada', true);
select pg_temp.item(1, 1, banho) from _v;  select pg_temp.item(1, 1, tosa) from _v;
select pg_temp.at(2, 2, '2026-11-03', '11:05', null, '12:00', null);      -- sem "Iniciado"
select pg_temp.item(2, 2, banho) from _v;
select pg_temp.at(3, 3, '2026-11-04', '08:50', '09:00', '10:00', null);   -- 2 pets
select pg_temp.item(3, 3, banho) from _v;  select pg_temp.item(3, 4, banho) from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select relatorio_prestadores('2026-11-01') as r;
create function pg_temp.p(p_nome text) returns jsonb language sql as
  $$ select x from _r, jsonb_array_elements(r) x where x ->> 'nome' = p_nome $$;

select is((select pg_temp.p('Angela') - 'prestador_id'),
          '{"nome": "Angela", "funcao": "banhista", "dias": 2, "atendimentos": 3, "pets": 4, "pets_por_dia": 2.0,
            "intervalo_min": 60, "espera_entregar_min": 10, "espera_buscar_min": 30, "tempo_servico_min": 55,
            "tempo_servico_n": 2, "tosas": 1, "recados": 1, "problemas": 1}'::jsonb,
          'banhista: números pela escala do dia');
select is((select (pg_temp.p('Angela') ->> 'tempo_servico_n') || ' de ' || (pg_temp.p('Angela') ->> 'atendimentos')), '2 de 3',
          'tempo de serviço só com os dois toques, "em 2 de 3"');
select ok((select pg_temp.p('Rui') -> 'tempo_servico_min' = 'null'::jsonb and pg_temp.p('Rui') -> 'tempo_servico_n' = 'null'::jsonb),
          'motorista sem tempo de serviço');
select is((select (pg_temp.p('Rui') ->> 'pets')::int), 4, 'motorista com os pets da van');
select is((select (pg_temp.p('Angela') ->> 'pets_por_dia')::numeric), 2.0, 'pets por dia');
select ok((select not (r::text ~* 'valor|comiss|diaria|hora_') from _r), 'sem valor de diária nem comissão na resposta');
select is((select jsonb_array_length(relatorio_prestadores('2026-10-01'))), 0, 'mês sem escala: vazio');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_prestadores('2026-11-01')$$, '42501', null, 'van não executa');
reset role;
set local role anon;
select throws_ok($$select relatorio_prestadores('2026-11-01')$$, '42501', null, 'anon não executa');

select * from finish();
rollback;
