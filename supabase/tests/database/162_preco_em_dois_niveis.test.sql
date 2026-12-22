-- 130002 · Preço do pet a partir de uma data (guardar_preco_pet): valor novo vale do dia em diante, antes vale o
-- que já valia; mesmo valor não grava; valores futuros marcados continuam; só o administrador.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id) values
  ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
       'Rex', e.id, 'P' from especie e where e.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão';
create temporary table _v as select
  (select id from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome like 'Banho%' limit 1) as banho,
  (select id from especie where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Cão') as cao;
grant select on _v to authenticated;
insert into tabela_preco (id, empresa_id, nome, vigencia_inicio)
values ('d0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Tabela 2026', '2026-01-01');
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select '00000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', banho, cao, 'P', 93 from _v;

create function pg_temp.p(d date) returns numeric language sql as $$
  select public.preco_vigente('b0000000-0000-0000-0000-000000000001', (select banho from _v), d) $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 93, '2026-12-10');
select is((select count(*)::int from preco_cliente), 0, 'mesmo valor da tabela: nada gravado');

select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 100, '2026-12-10');
select is(pg_temp.p('2026-12-09'), 93::numeric, 'antes do dia do ajuste: tabela');
select is(pg_temp.p('2026-12-10'), 100::numeric, 'do dia do ajuste em diante: preço do pet');

select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 110, '2026-12-20');
select is(pg_temp.p('2026-12-19'), 100::numeric, 'segundo ajuste: antes dele, o primeiro');
select is(pg_temp.p('2026-12-20'), 110::numeric, 'segundo ajuste: a partir dele, o novo');

select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 95, '2026-12-05');
select is(pg_temp.p('2026-12-04'), 93::numeric, 'ajuste mais cedo: antes dele continua a tabela');
select is(array[pg_temp.p('2026-12-05'), pg_temp.p('2026-12-10'), pg_temp.p('2026-12-20')], array[95, 100, 110]::numeric[],
  'ajuste mais cedo: os valores de depois continuam');

select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 120, '2026-12-10');
select is(array[pg_temp.p('2026-12-10'), pg_temp.p('2026-12-20')], array[120, 110]::numeric[],
  'mesmo dia: troca o valor daquele dia; o marcado para depois continua');

select throws_ok($$select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), -1, '2026-12-10')$$,
  '22023', null, 'valor negativo é recusado');

-- 200400: reajuste da tabela sobe os preços dos pets junto; o que o Carlos anotou para a data fica
select criar_reajuste('Tabela 2099', '2099-01-01', 10);
select is(pg_temp.p('2099-01-02'), 121::numeric, 'reajuste da tabela: preço do pet sobe 10% (110 → 121)');
select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 125, '2099-02-01');
select criar_reajuste('Tabela 2100', '2099-02-01', 50);
select is(pg_temp.p('2099-02-02'), 125::numeric, 'valor anotado pelo Carlos na data prevalece sobre o reajuste');
select criar_reajuste('Tabela digitada', '2099-03-01', 0);
select is((select count(*)::int from preco_cliente_vigencia where vigencia_inicio = '2099-03-01'), 0,
  'tabela nova com 0% não mexe nos preços dos pets');
-- U96: o Carlos desmarca quem não sobe (p_precos vazio = nenhum pet; com o id = só ele)
select criar_reajuste('Tabela sem pets', '2099-04-01', 10, '{}'::uuid[]);
select is((select count(*)::int from preco_cliente_vigencia where vigencia_inicio = '2099-04-01'), 0,
  'pet desmarcado não sobe com o reajuste');
select criar_reajuste('Tabela com o pet', '2099-05-01', 10, array(select id from preco_cliente));
select is((select count(*)::int from preco_cliente_vigencia where vigencia_inicio = '2099-05-01'),
  (select count(*)::int from preco_cliente), 'pet marcado sobe com o reajuste');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select guardar_preco_pet('b0000000-0000-0000-0000-000000000001', (select banho from _v), 1, '2026-12-10')$$,
  '42501', null, 'a van não muda preço');

select * from finish();
rollback;
