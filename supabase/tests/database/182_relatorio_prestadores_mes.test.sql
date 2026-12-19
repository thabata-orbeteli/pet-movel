-- Relatório "Quanto cada prestador fez no mês" (Thábata 19/12/2026): diárias, comissões e G pelos dias do mês
-- (a semana que atravessa a virada entra só com os dias do mês), extra no mês do sábado, só admin.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from tipo_comissao where nome = 'Hidratação') as hidra,
  (select id from tipo_comissao where nome = 'G') as g;
grant select on _v to authenticated;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001'::uuid, emp, 'Aaa Banhista', 'banhista'::funcao_prestador, 'diaria'::forma_pagamento from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000001'::uuid, 150, '2026-01-01'::date from _v;

-- semana de 29/11 a 05/12 (segunda 30/11): sáb 28/11 é da semana anterior; 30/11 em novembro; 01/12 e 02/12 em dezembro
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, d::date, van1, 'f1000000-0000-0000-0000-000000000001', 'banhista'
from _v, unnest(array['2026-11-28', '2026-11-30', '2026-12-01', '2026-12-02']) d;

-- comissões em 30/11 (novembro) e 01/12 (dezembro, com um G)
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001'::uuid, emp, 'c1000000-0000-0000-0000-000000000001'::uuid, 'Rex', cao, 'P'::porte from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001'::uuid, emp, '2026-11-30'::date, van1, 'c1000000-0000-0000-0000-000000000001'::uuid, 'finalizado'::situacao_atendimento, now() from _v union all
select 'a1000000-0000-0000-0000-000000000002', emp, '2026-12-01', van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, prestador_id, valor, pendente)
select emp, 'a1000000-0000-0000-0000-000000000001'::uuid, 'be000000-0000-0000-0000-000000000001'::uuid, hidra, 'f1000000-0000-0000-0000-000000000001'::uuid, 5, false from _v union all
select emp, 'a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000001', hidra, 'f1000000-0000-0000-0000-000000000001', 7, false from _v union all
select emp, 'a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000001', g, 'f1000000-0000-0000-0000-000000000001', 10, false from _v;

-- extra de 30 na semana de 30/11 (sábado 05/12: dezembro)
insert into semana_pagamento (empresa_id, prestador_id, semana)
select emp, 'f1000000-0000-0000-0000-000000000001', '2026-11-30' from _v;
insert into semana_extra (empresa_id, semana_pagamento_id, valor, motivo)
select emp, sp.id, 30, 'Diária de 30/11' from _v, semana_pagamento sp where sp.semana = '2026-11-30';

create function pg_temp.pessoa(r jsonb) returns jsonb language sql as
  $$ select x from jsonb_array_elements(r -> 'pessoas') x where x ->> 'nome' = 'Aaa Banhista' $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _d as select pg_temp.pessoa(relatorio_prestadores_mes('2026-12-01')) as p;
create temporary table _n as select pg_temp.pessoa(relatorio_prestadores_mes('2026-11-15')) as p;

select is((select (p ->> 'diarias')::int from _d), 2, 'dezembro: só as diárias de 01 e 02/12');
select is((select (p ->> 'comissoes')::numeric from _d), 7::numeric, 'dezembro: comissão de 01/12, sem o G');
select is((select (p ->> 'valor_g')::numeric from _d), 10::numeric, 'dezembro: o G do dia');
select is((select (p ->> 'extra')::numeric from _d), 30::numeric, 'extra no mês do sábado da semana');
select is((select (p ->> 'total')::numeric from _d), 347::numeric, 'total = diárias + comissões + G + extra');
select is((select (p ->> 'diarias')::int from _n), 2, 'novembro: 28 e 30/11, a semana da virada entra em parte');
select is((select jsonb_array_length(p -> 'semanas') from _n), 2, 'novembro: uma linha por semana');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_prestadores_mes('2026-12-01')$$, '42501', 'Sem permissão', 'a van não vê');

reset role;
set local role anon;
select throws_ok($$select relatorio_prestadores_mes('2026-12-01')$$, '42501', null, 'sem login não vê');

select * from finish();
rollback;
