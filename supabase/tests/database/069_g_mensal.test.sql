-- Comissão G paga na própria semana (Thábata 18/12/2026, substitui R65 a partir da semana de 30/11/2026),
-- numa linha própria no sábado da semana; o G vai para a van de cada atendimento
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from especie where nome = 'Cão') as cao,
  (select id from tipo_comissao where marcada_pela_equipe order by nome limit 1) as tg,
  (select id from tipo_comissao where nome = 'Hidratação') as th;
grant select on _v to authenticated;

-- ================================================================ datas
-- Desde a semana de 30/11/2026 (Thábata 18/12): o G é pago na própria semana, no dia em que foi feito
select is(priv.pagamento_g('2026-11-30'), '2026-11-30'::date, 'desde a semana de 30/11: o G fica no próprio dia');
select is(priv.pagamento_g('2026-12-05'), '2026-12-05'::date, 'sábado 05/12 também');
select is(priv.pagamento_g('2026-12-31'), '2026-12-31'::date, '31/12 no próprio dia (semana de 27/12 a 02/01)');
select is(priv.pagamento_g('2026-11-29'), '2026-11-29'::date, 'domingo 29/11 no próprio dia (conta na semana de 30/11)');
-- Antes disso continua a regra antiga (R65: último sábado do mês), para não mexer em semanas pagas
select is(priv.pagamento_g('2026-11-28'), '2026-11-28'::date, 'semana de 22/11 a 28/11 → o próprio sábado 28/11');
select is(priv.pagamento_g('2026-11-10'), '2026-11-28'::date, 'novembro (regra antiga): último sábado do mês');

-- ================================================================ dados
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Thor', cao, 'G' from _v;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001', emp, 'G Banhista', 'banhista', 'diaria' from _v;

create function pg_temp.at(p_n int, p_van uuid, p_data date) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, p_van,
         'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v
$$;
create function pg_temp.cm(p_n int, p_tipo uuid, p_valor numeric) returns void language sql as $$
  insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, prestador_id, valor)
  select emp, ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
         'be000000-0000-0000-0000-000000000001', p_tipo, 'f1000000-0000-0000-0000-000000000001', p_valor from _v
$$;
-- 30/11 na Van 1: G 10 + hidratação 5; 03/12 na Van 2: G 10; 31/12 na Van 1: G 10
select pg_temp.at(1, van1, '2026-11-30'), pg_temp.cm(1, tg, 10), pg_temp.cm(1, th, 5) from _v;
select pg_temp.at(2, van2, '2026-12-03'), pg_temp.cm(2, tg, 10) from _v;
select pg_temp.at(3, van1, '2026-12-31'), pg_temp.cm(3, tg, 10) from _v;

create function pg_temp.p(sem date) returns jsonb language sql as $$
  select x from jsonb_array_elements(resumo_semana(sem) -> 'pessoas') x where x ->> 'nome' = 'G Banhista' $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- ================================================================ semanas
select ok((select (pg_temp.p('2026-11-30') ->> 'comissoes')::numeric = 5
              and (pg_temp.p('2026-11-30') ->> 'comissoes_g')::numeric = 20
              and (pg_temp.p('2026-11-30') -> 'g' ->> 'quantidade')::int = 2),
          'semana de 29/11 a 05/12: hidratação (R$ 5) e os 2 G da semana (R$ 20)');
select is((select (pg_temp.p('2026-11-30') ->> 'total')::numeric), 25::numeric, 'o G entra no total da própria semana');
select is((select string_agg(d ->> 'data', ',' order by d ->> 'data') from jsonb_array_elements(pg_temp.p('2026-11-30') -> 'dias') d
           where (d ->> 'comissoes_g')::numeric > 0), '2026-11-30,2026-12-03', 'no dia a dia, cada G no dia em que foi feito');
select is((select pg_temp.p('2026-12-07')), null, 'semana de 06/12 a 12/12 sem G');
select is((select pg_temp.p('2026-12-21')), null, 'semana do último sábado de dezembro não junta mais G do mês');
select is((select pg_temp.p('2026-12-28') -> 'g' ->> 'quantidade'), '1', 'G de 31/12 na semana de 27/12 a 02/01');
select is((select pg_temp.p('2027-01-25')), null, 'e não na última semana de janeiro');

-- ================================================================ pagar, ganho por van e regime de caixa
reset role;
select is(priv.pagar(emp, 'f1000000-0000-0000-0000-000000000001', '2026-11-30'), null, 'paga a semana do G') from _v;
select is((select congelado -> 'vans_ganho' from semana_pagamento
           where prestador_id = 'f1000000-0000-0000-0000-000000000001' and semana = '2026-11-30'),
          (select jsonb_build_object(van1, 15, van2, 10) from _v), 'cada G na van do atendimento');
select is((select sum(f.valor) filter (where f.van_id = van2) from _v, priv.ganho_van(emp, '2026-12-01') f),
          10::numeric, 'regime de caixa: o G entra no mês do sábado da semana (dezembro)');

-- G pendente (sem prestador) de 10/12: aparece só nos pendentes da semana do atendimento
select pg_temp.at(4, van1, '2026-12-10') from _v;
insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, valor, pendente)
select emp, 'a1000000-0000-0000-0000-000000000004', 'be000000-0000-0000-0000-000000000001', tg, 10, true from _v;
set local role authenticated;
select ok((resumo_semana('2026-12-07') ->> 'comissoes_pendentes')::int = 1
          and (resumo_semana('2026-12-21') ->> 'comissoes_pendentes')::int = 0, 'G pendente só na semana do atendimento');
reset role;
-- correção de G depois do pago: vira ajuste na semana aberta da pessoa
update comissao set valor = 15 where atendimento_id = 'a1000000-0000-0000-0000-000000000002';
create temporary table _alvo as
  select priv.semana_alvo('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') as s;
grant select on _alvo to authenticated;
set local role authenticated;
select is((select pg_temp.p(s) -> 'ajuste_semanas' from _alvo),
          '[{"semana": "2026-11-30", "valor": 5, "ganho": 5}]'::jsonb, 'G corrigido depois do pago: + R$ 5 de acerto, todo de ganho');
reset role;

-- D-123 (PROVISÓRIA): a parte de ganho de uma correção vai para a van da semana de origem, não a da semana paga
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2027-03-02', (select id from van where empresa_id = emp and nome = 'Van 3'), 'f1000000-0000-0000-0000-000000000001', 'banhista' from _v;
select is((select jsonb_object_agg(p.van_id, p.valor) filter (where p.valor <> 0) from _v,
             priv.partes_ganho(emp, 'f1000000-0000-0000-0000-000000000001', '2027-03-08',
               '{"dias": [], "ajuste_semanas": [{"semana": "2027-03-01", "valor": 5, "ganho": 5}]}'::jsonb, null) p),
          (select jsonb_build_object(id, 5) from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 3'),
          'correção de ganho na van da semana de origem (Van 3), não na da semana paga (primeira van)');

select * from finish();
rollback;
