-- Histórico do giro (Tata 20/12): um mês por linha, mesma conta do giro_empresa, variação contra o mês anterior
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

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
insert into saldo_conta (empresa_id, mes, saldo, digitado_por) values
  ('00000000-0000-0000-0000-000000000001', '2026-12-01', 1000, 'a0000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000001', '2027-01-01', 1300, 'a0000000-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _h as select giro_historico('2026-12-15', '2027-02-01') as r;
select is((select jsonb_array_length(r) from _h), 3, 'dezembro a fevereiro: 3 meses');
select is((select string_agg(e ->> 'mes', ' ' order by i) from _h, jsonb_array_elements(r) with ordinality x(e, i)),
          '2026-12-01 2027-01-01 2027-02-01', 'do mais antigo ao mais novo');
select is((select r -> 1 -> 'giro' from _h), (select giro_empresa('2027-01-01') -> 'atual' -> 'giro'), 'mesma conta do giro_empresa');
select is((select (r -> 1 ->> 'variacao')::numeric from _h), 300.00, 'janeiro contra dezembro: +300 (só os saldos mudaram)');
select is((select r -> 0 -> 'variacao' from _h), 'null'::jsonb, 'dezembro sem o giro de novembro: sem variação');
select is((select r -> 2 ->> 'giro' from _h), null, 'fevereiro sem saldo: giro em branco');
select throws_ok($$select giro_historico('2020-01-01', '2027-01-01')$$, '22023', null, 'mais de 60 meses: recusa');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select giro_historico('2026-12-01', '2027-01-01')$$, '42501', null, 'a van não vê o histórico do giro');

select * from finish();
rollback;
