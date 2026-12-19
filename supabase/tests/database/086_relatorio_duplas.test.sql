-- Relatório por dupla (Thábata 04/12): quem estava junto na escala da mesma van e dia; mesmas medidas do
-- relatório de prestadores, mais "Avisar o Carlos" e faturamento; só o Carlos
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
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
from _v, (values (1, 'Angela', 'banhista'), (2, 'Rui', 'motorista'), (3, 'Zeca', 'motorista')) x(n, nome, funcao);
-- 05/11: Angela com outro motorista (outra dupla)
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-05', v1, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, f::funcao_prestador
from _v, (values (1, 'banhista'), (3, 'motorista')) x(n, f);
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

select pg_temp.at(4, 1, '2026-11-05', '09:00', '09:05', '10:05', null);
select pg_temp.item(4, 1, banho) from _v;
-- valores dos serviços: 50 em cada item da primeira dupla, 70 no da segunda
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select i.empresa_id, i.id, case when i.atendimento_id = 'a1000000-0000-0000-0000-000000000004' then 70 else 50 end, 50
from atendimento_item i where i.atendimento_id::text like 'a1000000-%'
on conflict (atendimento_item_id) do update set valor = excluded.valor;
-- um "Avisar o Carlos" no dia 04/11 (num atendimento não finalizado) e um recusado (não conta)
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select 'a1000000-0000-0000-0000-000000000009', emp, '2026-11-04', v1, 'c1000000-0000-0000-0000-000000000002', 9, 'agendado' from _v;
insert into atendimento_evento (id, empresa_id, atendimento_id, tipo, hora_celular, resultado, van_id)
select gen_random_uuid(), emp, 'a1000000-0000-0000-0000-000000000009', 'avisar_carlos', now(), r::resultado_evento, v1
from _v, unnest(array['aplicado', 'conflito']) r;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select relatorio_duplas('2026-11-01') as r;
create function pg_temp.d(p_motorista text) returns jsonb language sql as
  $$ select x from _r, jsonb_array_elements(r) x where x ->> 'motorista' = p_motorista $$;

select is((select jsonb_array_length(r) from _r), 2, 'duas duplas no mês');
select is((select pg_temp.d('Rui') - 'motorista_id' - 'profissionais'),
          '{"motorista": "Rui", "profissional": "Angela", "dias": 2, "atendimentos": 3, "pets": 4, "pets_por_dia": 2.0,
            "intervalo_min": 60, "espera_entregar_min": 10, "espera_buscar_min": 30, "tempo_servico_min": 55,
            "tempo_servico_n": 2, "tosas": 1, "recados": 1, "problemas": 1, "avisos": 1,
            "faturamento": 250, "faturamento_por_dia": 125.00}'::jsonb,
          'Angela + Rui: números pela escala do dia, avisos e faturamento');
select is((select (pg_temp.d('Zeca') ->> 'dias')::int), 1, 'Angela + Zeca: um dia');
select is((select (pg_temp.d('Zeca') ->> 'faturamento')::numeric), 70::numeric, 'Angela + Zeca: faturamento só do dia deles');
select is((select (pg_temp.d('Zeca') ->> 'tempo_servico_min')::int), 60, 'Angela + Zeca: tempo de serviço');
select is((select jsonb_array_length(relatorio_duplas('2026-10-01'))), 0, 'mês sem escala: vazio');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_duplas('2026-11-01')$$, '42501', null, 'van não executa');
reset role;
set local role anon;
select throws_ok($$select relatorio_duplas('2026-11-01')$$, '42501', null, 'anon não executa');

select * from finish();
rollback;
