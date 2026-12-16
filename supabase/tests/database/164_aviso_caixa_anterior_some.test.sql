-- 200600 · O aviso "caixa anterior não foi fechado" some quando esse caixa é fechado (QA 16/12).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina;
grant select on _v to authenticated;

insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'cc000000-0000-0000-0000-000000000002', emp, van2, priv.hoje() - 1, 80 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(registrar_gasto('ee000000-0000-0000-0000-000000000002', 5, (select gasolina from _v), now()), 'aplicado', 'Van 2 gasta hoje');
reset role;
select is((select count(*)::int from aviso where tipo = 'caixa_anterior_aberto' and van_id = (select van2 from _v) and resolvido_em is null), 1,
  'caixa de ontem aberto: o Carlos recebe o aviso');
update caixa_van set fechado_em = now(), fechado_por = 'a0000000-0000-0000-0000-000000000001', saldo_calculado = 80, saldo_conferido = 80
where id = 'cc000000-0000-0000-0000-000000000002';
select is((select count(*)::int from aviso where tipo = 'caixa_anterior_aberto' and van_id = (select van2 from _v) and resolvido_em is null), 0,
  'fechou o caixa de ontem: o aviso some');

select * from finish();
rollback;
