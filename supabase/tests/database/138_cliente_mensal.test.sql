-- U63 · Cliente mensal sem dia fixo: entra em "A encaixar" no mês seguinte ao do último atendimento (0180), "pular este mês", atrasado
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);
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

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _d as
select priv.hoje() as h, date_trunc('month', priv.hoje())::date as mt, (select id from van where nome = 'Van 1') as van1;

insert into cliente (id, nome, cep) values
  ('c8000000-0000-0000-0000-000000000001', 'Mensal Sem Banho', '01001000'),
  ('c8000000-0000-0000-0000-000000000002', 'Mensal Banho Recente', '01001000'),
  ('c8000000-0000-0000-0000-000000000003', 'Mensal Atrasado', '01001000'),
  ('c8000000-0000-0000-0000-000000000004', 'Mensal Futuro', '01001000'),
  ('c8000000-0000-0000-0000-000000000005', 'Mensal Desligado', '01001000');

-- 1: começa hoje, sem atendimento → vence hoje
-- 2: banho no dia 1º deste mês → vez no mês que vem, fora da lista
-- 3: banho há 2 meses → a vez era o mês passado: atrasado
-- 4: começa daqui a 30 dias → fora da lista
-- 5: desligado → fora
insert into cliente_mensal (id, cliente_id, inicio, ativo)
select v.id::uuid, v.cli::uuid, v.ini, v.ativo from _d, lateral (values
  ('d8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', h, true),
  ('d8000000-0000-0000-0000-000000000002', 'c8000000-0000-0000-0000-000000000002', h - 90, true),
  ('d8000000-0000-0000-0000-000000000003', 'c8000000-0000-0000-0000-000000000003', h - 90, true),
  ('d8000000-0000-0000-0000-000000000004', 'c8000000-0000-0000-0000-000000000004', h + 30, true),
  ('d8000000-0000-0000-0000-000000000005', 'c8000000-0000-0000-0000-000000000005', h - 90, false)) v(id, cli, ini, ativo);

insert into atendimento (data, van_id, cliente_id, situacao, hora_finalizado, origem)
select mt, van1, 'c8000000-0000-0000-0000-000000000002'::uuid, 'finalizado'::situacao_atendimento, now(), 'encaixe'::origem_atendimento from _d
union all
select (mt - interval '2 months')::date + 14, van1, 'c8000000-0000-0000-0000-000000000003', 'finalizado', now(), 'encaixe' from _d
union all -- cancelado não conta como último banho
select h - 3, van1, 'c8000000-0000-0000-0000-000000000003', 'cancelado', null, 'encaixe' from _d;

create function pg_temp.lista() returns text[] language sql as $$
  select coalesce(array_agg(c.nome order by c.nome), '{}') from mensais_a_encaixar() m join cliente c on c.id = m.cliente_id
  where m.vence <= priv.hoje() -- os do mês que vem (desde o dia 15) ficam no teste 222
$$;

select is(pg_temp.lista(), array['Mensal Atrasado', 'Mensal Sem Banho'], 'na lista: quem já está no mês da vez');
select is((select vence from mensais_a_encaixar() where cliente_id = 'c8000000-0000-0000-0000-000000000001'),
          (select h from _d), 'sem atendimento: vence no início');
select is((select atrasado from mensais_a_encaixar() where cliente_id = 'c8000000-0000-0000-0000-000000000001'),
          false, 'vence hoje ainda não é atrasado');
select is((select vence from mensais_a_encaixar() where cliente_id = 'c8000000-0000-0000-0000-000000000003'),
          (select (mt - interval '1 month')::date from _d), 'vez = 1º dia do mês seguinte ao último banho; o cancelado não conta');
select is(mensal_vence('d8000000-0000-0000-0000-000000000002'),
          (select (mt + interval '1 month')::date from _d), 'banho neste mês: vez no mês que vem');

-- a vez era o mês passado e ninguém encaixou → atrasado
update cliente_mensal set inicio = (select mt - 1 from _d) where id = 'd8000000-0000-0000-0000-000000000001';
select is((select atrasado from mensais_a_encaixar() where cliente_id = 'c8000000-0000-0000-0000-000000000001'),
          true, 'mês da vez acabou sem banho: atrasado');

-- pular este mês
select is(pular_mes_mensal('d8000000-0000-0000-0000-000000000003'),
          (select (mt + interval '1 month')::date from _d), 'pular atrasado: volta no mês que vem');
select is(pg_temp.lista(), array['Mensal Sem Banho'], 'pulado sai da lista');

-- encaixado num dia futuro → sai da lista; volta 1 mês depois desse dia
insert into atendimento (data, van_id, cliente_id, origem)
select h + 5, van1, 'c8000000-0000-0000-0000-000000000001', 'encaixe' from _d;
select is(pg_temp.lista(), '{}'::text[], 'com atendimento marcado, sai da lista');
select is(mensal_vence('d8000000-0000-0000-0000-000000000001'),
          (select (date_trunc('month', h + 5) + interval '1 month')::date from _d), 'próxima vez: mês seguinte ao do encaixe');
-- o encaixe foi cancelado → volta para a lista
update atendimento set situacao = 'cancelado' where cliente_id = 'c8000000-0000-0000-0000-000000000001';
select is(pg_temp.lista(), array['Mensal Sem Banho'], 'encaixe cancelado: volta para a lista');

-- cliente inativo sai
update cliente set ativo = false where id = 'c8000000-0000-0000-0000-000000000001';
select is(pg_temp.lista(), '{}'::text[], 'cliente inativo não aparece');

select throws_ok($$select pular_mes_mensal('d8000000-0000-0000-0000-000000000005')$$, 'P0002', null, 'desligado não pula');
select throws_ok($$insert into cliente_mensal (cliente_id) values ('c8000000-0000-0000-0000-000000000002')$$,
                 '23505', null, 'um registro por cliente');

-- a van não vê nem chama
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from cliente_mensal), 0, 'van não lê cliente_mensal');
select throws_ok($$select * from mensais_a_encaixar()$$, '42501', null, 'van não chama a lista');

select * from finish();
rollback;
