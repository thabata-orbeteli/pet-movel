-- 0188 · Dono na escala, sem custo (Thábata 16/12): o Carlos entra como motorista na escala, mas não gera diária,
-- vale nem linha no pagamento semanal; o motorista comum continua igual.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2;
grant select on _v to authenticated;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento, sem_custo)
select 'f1000000-0000-0000-0000-000000000001'::uuid, emp, 'Carlos', 'motorista'::funcao_prestador, 'diaria'::forma_pagamento, true from _v union all
select 'f1000000-0000-0000-0000-000000000002', emp, 'Leonardo', 'motorista', 'diaria', false from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000002'::uuid, 140, '2026-01-01'::date from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-17'::date, van1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'motorista'::funcao_prestador from _v union all
select emp, '2026-11-17', van2, 'f1000000-0000-0000-0000-000000000002', 'motorista' from _v;

select has_column('public', 'prestador', 'sem_custo', 'prestador tem "sem custo" (dono)');
select is((select count(*)::int from escala where prestador_id = 'f1000000-0000-0000-0000-000000000001'), 1,
  'o dono entra na escala como motorista');
select is((select count(*)::int from priv.dias_semana('00000000-0000-0000-0000-000000000001', '2026-11-16')
           where prestador_id = 'f1000000-0000-0000-0000-000000000001'), 0, 'dono não tem dia de pagamento');
select is((select diaria from priv.dias_semana('00000000-0000-0000-0000-000000000001', '2026-11-16')
           where prestador_id = 'f1000000-0000-0000-0000-000000000002'), 140::numeric, 'motorista comum segue com a diária');

-- vale para o dono é recusado
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'cc000000-0000-0000-0000-000000000001', emp, van1, '2026-11-17', 0 from _v;
select throws_ok($$insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'cc000000-0000-0000-0000-000000000001', 'vale', 50,
          'f1000000-0000-0000-0000-000000000001', '2026-11-17 15:00-03')$$,
  '22023', 'O dono não recebe vale: dinheiro que ele pega é retirada', 'vale para o dono é recusado');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select ok(not (public.resumo_semana('2026-11-16') -> 'pessoas') @> '[{"nome":"Carlos"}]'::jsonb,
  'dono fica fora do pagamento semanal');
select ok((public.resumo_semana('2026-11-16') -> 'pessoas') @> '[{"nome":"Leonardo"}]'::jsonb,
  'motorista comum aparece no pagamento semanal');

select * from finish();
rollback;
