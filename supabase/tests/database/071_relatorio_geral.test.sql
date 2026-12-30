-- T74 · Relatórios: números do mês (com o mês anterior) e procedimentos; visita = parada; pets à parte
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);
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
  (select id from van where nome = 'Van 2') as v2,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from servico where nome = 'Hidratação') as hid,
  (select id from servico where nome = 'Tosa da raça') as tosa;
grant select on _v to authenticated;

select ok((select banho is not null and hid is not null and tosa is not null from _v), 'serviços do seed');

insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
select 'cd000000-0000-0000-0000-000000000001', emp, 'Swiss Park', '09010000', 'Rua A', '1', 'Centro', 'SAO BERNARDO DO CAMPO' from _v;
insert into cliente (id, empresa_id, nome, cep, condominio_id)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000',
       case when n <= 2 then 'cd000000-0000-0000-0000-000000000001'::uuid end
from _v, (values (1, 'Ana'), (2, 'Bia'), (3, 'Cris')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, nome, cao, porte::porte
from _v, (values (1, 1, 'Rex', 'P'), (2, 2, 'Mel', 'G'), (3, 3, 'Tom', 'M')) x(n, c, nome, porte);

create function pg_temp.at(p_n int, p_cli int, p_van uuid, p_data date, p_ordem int, p_sit text) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid, emp, p_data, p_van, ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid,
         p_ordem, p_sit::situacao_atendimento, case when p_sit = 'finalizado' then now() end from _v
$$;
create function pg_temp.item(p_n int, p_pet int, p_serv uuid, p_valor numeric, p_feito boolean) returns void language sql as $$
  with i as (
    insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
    select emp, ('a1000000-0000-0000-0000-00000000000' || p_n)::uuid, ('be000000-0000-0000-0000-00000000000' || p_pet)::uuid, p_serv, p_feito
    from _v returning id, empresa_id)
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original) select empresa_id, id, p_valor, p_valor from i
$$;

-- dezembro, Van 1: Ana e Bia seguidas no Swiss Park (1 parada, 2 atendimentos)
select pg_temp.at(1, 1, v1, '2026-12-02', 1, 'finalizado') from _v;
select pg_temp.item(1, 1, banho, 60, true) from _v;
select pg_temp.item(1, 1, hid, 15, true) from _v;          -- Rex: 1 pet, 2 procedimentos
select pg_temp.at(2, 2, v1, '2026-12-02', 2, 'finalizado') from _v;
select pg_temp.item(2, 2, banho, 90, true) from _v;
select pg_temp.item(2, 2, tosa, 20, false) from _v;        -- desmarcado: fora
-- dezembro, Van 2: Cris em casa, Ana cancelada no mesmo dia
select pg_temp.at(3, 3, v2, '2026-12-03', 1, 'finalizado') from _v;
select pg_temp.item(3, 3, banho, 70, true) from _v;
select pg_temp.at(4, 1, v2, '2026-12-03', 2, 'cancelado') from _v;
select pg_temp.item(4, 1, banho, 60, null) from _v;
-- novembro: Ana na Van 2
select pg_temp.at(5, 1, v2, '2026-11-10', 1, 'finalizado') from _v;
select pg_temp.item(5, 1, banho, 60, true) from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');
select gerar_faturas('2026-12-01');

create temporary table _r as select relatorio_geral('2026-12-15') as g, relatorio_procedimentos('2026-12-01') as p;

select is((select g -> 'atual' ->> 'faturamento' from _r)::numeric, 235::numeric, 'faturamento de dezembro: só o feito dos finalizados');
select is((select (g -> 'atual' ->> 'visitas')::int from _r), 2, 'parada com 2 clientes conta 1 visita (+ 1 casa)');
select is((select (g -> 'atual' ->> 'atendimentos')::int from _r), 3, 'e 2 atendimentos (+ 1); cancelado fora');
select is((select (g -> 'atual' ->> 'pets_atendidos')::int from _r), 3, 'pet com 2 serviços conta 1 pet');
select is((select (g -> 'atual' ->> 'servicos')::int from _r), 4, 'total de serviços: 2 do Rex + 1 da Mel + 1 do Tom; desmarcado e cancelado fora');
select is((select (g -> 'atual' ->> 'clientes_ativos')::int from _r), 3, 'clientes ativos');
select is((select (g -> 'atual' ->> 'media_por_cliente')::numeric from _r), 78.33, 'média por cliente');
select is((select (g -> 'atual' ->> 'em_aberto')::numeric from _r), 295::numeric, 'em aberto acumulado (novembro ainda devido)');
select is((select g -> 'anterior' from _r),
          '{"mes": "2026-11-01", "faturamento": 60, "visitas": 1, "atendimentos": 1, "pets_atendidos": 1, "servicos": 1, "clientes_ativos": 1, "media_por_cliente": 60.00, "em_aberto": 60}'::jsonb,
          'comparação com o mês anterior');

select is((select (p -> 0 ->> 'servico') || ':' || (p -> 0 ->> 'quantidade') from _r), 'Banho:3', 'banho é o mais feito');
select is((select jsonb_array_length(p) from _r), 2, 'pet com 2 serviços conta 2 procedimentos; desmarcado fora');
select is((select p -> 0 -> 'por_porte' from _r), '{"P": 1, "M": 1, "G": 1, "GG": 0}'::jsonb, 'detalhe por porte (com GG)');
select is((select jsonb_agg(x ->> 'van' || ':' || (x ->> 'quantidade') order by x ->> 'van') from _r, jsonb_array_elements(p -> 0 -> 'por_van') x),
          '["Van 1:2", "Van 2:1"]'::jsonb, 'detalhe por van');

-- van não executa
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_geral('2026-12-01')$$, '42501', null, 'van não executa relatório');
select throws_ok($$select relatorio_procedimentos('2026-12-01')$$, '42501', null, 'nem o de procedimentos');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select relatorio_geral('2027-01-01') -> 'atual' -> 'em_aberto')::text, 'null', 'mês sem faturas: em aberto vazio, não 0');

select * from finish();
rollback;
