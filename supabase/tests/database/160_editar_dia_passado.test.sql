-- 130000 · "Editar este dia" vale também em dia passado, desde o início dos dados reais; antes disso continua recusado.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  -- dia passado que não é domingo (domingo não tem atendimento; hoje - 5 cai num domingo às sextas)
  (select d::date from generate_series(priv.hoje() - 7, priv.hoje() - 5, '1 day') d
    where extract(isodow from d) < 7 order by d desc limit 1) as passado, (select d::date from generate_series(priv.hoje() - 4, priv.hoje() - 1, '1 day') d
    where extract(isodow from d) < 7 limit 1) as outro;
grant select on _v to authenticated;

update empresa set dados_reais_desde = priv.hoje() - 10 where id = '00000000-0000-0000-0000-000000000001';

insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem)
select 'd1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', passado, van1,
       'c1000000-0000-0000-0000-000000000001', 1 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lives_ok(
  $$select editar_atendimento('d1000000-0000-0000-0000-000000000001', jsonb_build_object('van_id', (select van2 from _v)))$$,
  'edita atendimento de dia passado depois dos dados reais');
select lives_ok(
  $$select editar_atendimento('d1000000-0000-0000-0000-000000000001', jsonb_build_object('data', (select outro from _v)))$$,
  'reagenda para outro dia passado depois dos dados reais');
select is((select data from atendimento where id = 'd1000000-0000-0000-0000-000000000001'), (select outro from _v),
  'o dia mudou');
select throws_ok(
  $$select editar_atendimento('d1000000-0000-0000-0000-000000000001', jsonb_build_object('data', priv.hoje() - 20))$$,
  null, null, 'antes dos dados reais continua recusado');

select * from finish();
rollback;
