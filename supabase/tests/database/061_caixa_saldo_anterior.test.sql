-- R60 · O caixa do dia nasce com o que sobrou no caixa anterior da mesma van (D-042): fechado → contado +
-- reposição; não fechado → saldo calculado, com aviso; sem anterior → 0. A van não digita o saldo inicial.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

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

-- Van 1: caixa de anteontem fechado (contou 130, repôs 70) → ontem nasce com 200
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select emp, van1, priv.hoje() - 3, 150, now(), 'a0000000-0000-0000-0000-000000000001', 130, 130, 70 from _v;
-- Van 2: caixa de ontem aberto, 80 de emergência e 30 de gasto (calculado 50)
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'cc000000-0000-0000-0000-000000000002', emp, van2, priv.hoje() - 1, 80 from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, hora_celular)
select 'ee000000-0000-0000-0000-000000000099', emp, 'cc000000-0000-0000-0000-000000000002', 'gasto', 30, gasolina, now() - interval '1 day' from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select ok(abrir_caixa(999, now()) is not null, 'Van 1 abre o caixa (o valor digitado é ignorado)');
select is((select saldo_inicial from caixa_van where data = priv.hoje()), 200.00::numeric(10,2),
          'começa com contado + reposição do último caixa fechado (de 3 dias atrás)');
-- gasto de ontem: o caixa de ontem abre sozinho, também com o último anterior a ele
select is(registrar_gasto('ee000000-0000-0000-0000-000000000001', 10, (select gasolina from _v), now() - interval '1 day'), 'aplicado', 'gasto de ontem');
select is((select saldo_inicial from caixa_van where data = priv.hoje() - 1), 200.00::numeric(10,2),
          'o caixa que abre sozinho segue a mesma regra');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(registrar_gasto('ee000000-0000-0000-0000-000000000002', 5, (select gasolina from _v), now()), 'aplicado', 'Van 2 gasta hoje');
select is((select saldo_inicial from caixa_van where data = priv.hoje()), 50.00::numeric(10,2),
          'anterior não fechado: começa com o saldo calculado dele');

reset role;
select is((select count(*)::int from aviso where tipo = 'caixa_anterior_aberto' and van_id = (select van2 from _v)
           and texto like 'O caixa de % da Van 2 não foi fechado%R$ 50,00%'), 1, 'e o Carlos recebe aviso');
select is((select count(*)::int from aviso where tipo = 'caixa_anterior_aberto' and van_id = (select van1 from _v)), 0,
          'anterior fechado não avisa');
-- Van 1: o caixa de ontem nasceu depois do de hoje (movimento atrasado) → aviso, um só por dia
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_gasto('ee000000-0000-0000-0000-000000000003', 5, (select gasolina from _v), now() - interval '1 day'), 'aplicado', 'outro gasto atrasado');
reset role;
-- 1002 (Thábata 16/12): o caixa seguinte, aberto, se ajusta sozinho; sem aviso
select is((select count(*)::int from aviso where tipo = 'caixa_seguinte_desatualizado' and van_id = (select van1 from _v)
           and data = priv.hoje() - 1), 0, 'movimento em dia que já tem caixa depois (aberto) não avisa');
select is((select saldo_inicial from caixa_van where van_id = (select van1 from _v) and data = priv.hoje()),
          (select round(greatest(saldo_caixa(id), 0), 2) from caixa_van where van_id = (select van1 from _v) and data = priv.hoje() - 1),
          'o caixa de hoje começa com o que sobrou de ontem, já contando o gasto atrasado');

-- primeiro caixa da van: começa com 0
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000009', 'van03@teste.local');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000009', emp, 'VAN 03', 'Van 3', 'van', (select id from van where nome = 'Van 3') from _v;
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000009');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000009","session_id":"e0000000-0000-0000-0000-000000000009"}';
select ok(abrir_caixa(50, now()) is not null, 'Van 3 abre o primeiro caixa');
select is((select saldo_inicial from caixa_van where data = priv.hoje()), 0.00::numeric(10,2), 'sem caixa anterior: R$ 0');

select * from finish();
rollback;
