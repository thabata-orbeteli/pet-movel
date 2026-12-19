-- T75 · Relatório de clientes: novos, pararam, frequências, condomínios, maiores faturas e esperas
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);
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
create function pg_temp.at(p_n int, p_cli int, p_data date, p_sit text, p_valor numeric,
                           p_ini int default null, p_fin int default null, p_ent int default null) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_no_local, hora_iniciado, hora_finalizado, hora_entregue)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, v1,
         ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_n, p_sit::situacao_atendimento,
         case when p_sit = 'finalizado' then (p_data + time '10:00') at time zone 'America/Sao_Paulo' end,
         case when p_ini is not null then (p_data + time '10:00') at time zone 'America/Sao_Paulo' + make_interval(mins => p_ini) end,
         case when p_sit = 'finalizado' then (p_data + time '10:00') at time zone 'America/Sao_Paulo' + make_interval(mins => coalesce(p_fin, 60)) end,
         case when p_ent is not null then (p_data + time '10:00') at time zone 'America/Sao_Paulo' + make_interval(mins => p_ent) end
  from _v;
  with i as (
    insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
    select emp, ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
           ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, banho, case when p_sit = 'finalizado' then true end
    from _v returning id, empresa_id)
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  select empresa_id, id, p_valor, p_valor from i where p_valor is not null;
$$;

select pg_temp.at(1, 1, '2026-11-05', 'finalizado', 100, 30, 60, 80);  -- Ana: nova; espera 30 para entregar e 20 para buscar
select pg_temp.at(2, 2, '2026-10-01', 'finalizado', 70);
select pg_temp.at(3, 2, '2026-11-10', 'finalizado', 70, null, 60, 70);  -- Bia: só "No local" (sem Iniciado); buscar 10
select pg_temp.at(4, 3, '2026-08-31', 'finalizado', 50);               -- Cris: parou (91 dias)
select pg_temp.at(9, 7, '2026-09-02', 'finalizado', 50);               -- Gil: 89 dias, ainda não parou
select pg_temp.at(5, 4, '2026-08-20', 'finalizado', 50);               -- Duda: agendado à frente
select pg_temp.at(6, 4, '2026-12-10', 'agendado', null);
select pg_temp.at(7, 5, '2026-08-20', 'finalizado', 50);               -- Edu: agenda fixa ativa
select pg_temp.at(8, 6, '2026-11-20', 'finalizado', 50);               -- Fabi: avulsa

insert into recorrencia (empresa_id, cliente_id, frequencia, quinzena, semana_do_mes, dia_semana, van_id, vigencia_inicio)
select emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, f::frequencia, q::quinzena, s::smallint, 2, v1, '2026-01-01'
from _v, (values (1, 'semanal', null, null), (2, 'quinzenal', 'AC', null), (2, 'quinzenal', 'BD', null),
                 (5, 'mensal', null, 1)) x(c, f, q, s);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-08-01');
select gerar_faturas('2026-09-01');
select gerar_faturas('2026-10-01');
select gerar_faturas('2026-11-01');
create temporary table _r as select relatorio_clientes('2026-11-01') as r;

select is((select r ->> 'referencia' from _r), '2026-11-30', 'referência = último dia do mês');
select is((select jsonb_agg(x ->> 'nome') from _r, jsonb_array_elements(r -> 'novos') x), '["Ana", "Fabi"]'::jsonb,
          'novo = primeiro atendimento finalizado no mês');
select is((select r -> 'pararam' from _r),
          '[{"cliente_id": "c1000000-0000-0000-0000-000000000003", "nome": "Cris", "ultimo": "2026-08-31", "dias": 91}]'::jsonb,
          'parou = último finalizado há mais de 90 dias (91 entra, 89 não; D-108), sem agenda fixa nem agendado à frente');
select is((select r -> 'frequencias' from _r), '{"semanal": 2, "quinzenal": 0, "mensal": 0, "avulso": 1}'::jsonb,
          'frequência pela posição vigente; duas quinzenais = semanal; sem posição = avulso');
select is((select r -> 'condominios' -> 0 ->> 'nome' || ':' || (r -> 'condominios' -> 0 ->> 'clientes') from _r), 'Swiss Park:2',
          'condomínio com mais clientes atendidos');
select is((select jsonb_agg(x ->> 'nome') from _r, jsonb_array_elements(r -> 'maiores_faturas') x), '["Ana", "Bia", "Fabi"]'::jsonb,
          'maiores faturas do mês');
select is((select r -> 'esperam_entregar' from _r),
          '[{"cliente_id": "c1000000-0000-0000-0000-000000000001", "nome": "Ana", "minutos": 30, "n": 1}]'::jsonb,
          'espera para entregar só com os dois toques');
select is((select jsonb_agg((x ->> 'nome') || ':' || (x ->> 'minutos')) from _r, jsonb_array_elements(r -> 'esperam_buscar') x),
          '["Ana:20", "Bia:10"]'::jsonb, 'espera para buscar, do "Finalizado" ao "Entregue"');
select ok((select not (r::text ~* 'whatsapp|telefone|endereco|cep|rua') from _r), 'sem telefone nem endereço na resposta');
select is((select jsonb_array_length(relatorio_clientes('2026-12-01') -> 'novos')), 0, 'dezembro sem novos');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_clientes('2026-11-01')$$, '42501', null, 'van não executa');
reset role;
set local role anon;
select throws_ok($$select relatorio_clientes('2026-11-01')$$, '42501', null, 'anon não executa');

select * from finish();
rollback;
