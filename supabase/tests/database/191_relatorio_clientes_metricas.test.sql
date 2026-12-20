-- Relatório de clientes: atendidos, voltaram e cancelados (Thábata 20/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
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
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to authenticated;

insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
select 'cd000000-0000-0000-0000-000000000001', emp, 'Swiss Park', '09010000', 'Rua A', '1', 'Centro', 'SAO BERNARDO DO CAMPO' from _v;
insert into cliente (id, empresa_id, nome, cep, condominio_id)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000',
       case when n <= 2 then 'cd000000-0000-0000-0000-000000000001'::uuid end
from _v, (values (1, 'Ana'), (2, 'Bia'), (3, 'Cris'), (4, 'Duda'), (5, 'Edu'), (6, 'Fabi'), (7, 'Gil')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 7) n;

-- atendimento n do cliente c, com banho de valor v e horas (minutos depois das 10h; nulo = sem toque)
create function pg_temp.at(p_n int, p_cli int, p_data date, p_sit text, p_motivo text default null) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado, motivo_cancelamento)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, v1,
         ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_n, p_sit::situacao_atendimento,
         case when p_sit = 'finalizado' then (p_data + time '11:00') at time zone 'America/Sao_Paulo' end, p_motivo
  from _v;
$$;

select pg_temp.at(1, 1, '2026-11-05', 'finalizado');                 -- Ana: 2 no mês
select pg_temp.at(2, 1, '2026-11-19', 'finalizado');
select pg_temp.at(3, 2, '2026-07-10', 'finalizado');                 -- Bia: voltou depois de 118 dias
select pg_temp.at(4, 2, '2026-11-05', 'finalizado');
select pg_temp.at(5, 3, '2026-10-20', 'finalizado');                 -- Cris: veio em outubro, não "voltou"
select pg_temp.at(6, 3, '2026-11-17', 'finalizado');
select pg_temp.at(7, 4, '2026-11-03', 'cancelado', 'Cliente viajou'); -- Duda: 2 cancelados
select pg_temp.at(8, 4, '2026-11-10', 'cancelado', 'Não trouxe o pet');
select pg_temp.at(9, 5, '2026-12-03', 'cancelado');                  -- Edu: cancelado em outro mês

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select relatorio_clientes_metricas('2026-11-01') as r;

select is((select jsonb_agg(x ->> 'nome' || ' ' || (x ->> 'n')) from _r, jsonb_array_elements(r -> 'atendidos') x),
          '["Ana 2", "Bia 1", "Cris 1"]'::jsonb, 'atendidos no mês, com quantos atendimentos');
select is((select jsonb_agg(x ->> 'nome' || ' ' || (x ->> 'dias')) from _r, jsonb_array_elements(r -> 'voltaram') x),
          '["Bia 118"]'::jsonb, 'voltou depois de mais de 90 dias sem vir');
select is((select (x ->> 'n')::int from _r, jsonb_array_elements(r -> 'cancelados') x where x ->> 'nome' = 'Duda'), 2,
          'cancelados no mês');
select is((select x -> 'motivos' from _r, jsonb_array_elements(r -> 'cancelados') x where x ->> 'nome' = 'Duda'),
          '["Cliente viajou", "Não trouxe o pet"]'::jsonb, 'com os motivos');
select is((select jsonb_array_length(r -> 'cancelados') from _r), 1, 'cancelado de outro mês fica fora');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_clientes_metricas('2026-11-01')$$, '42501', null, 'van não chama');
reset role;

select * from finish();
rollback;
