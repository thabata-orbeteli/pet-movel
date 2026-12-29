-- 1002 · Lançar num dia anterior refaz o saldo inicial dos caixas seguintes; o dinheiro contado de um caixa fechado não muda (20261229020000).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Caio', '09010000');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and uso <> 'mes' and ativa limit 1) as cat,
  priv.hoje() - 6 as d1, priv.hoje() - 5 as d2, priv.hoje() - 4 as d3, priv.hoje() - 3 as d4;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- dia 1: recebe 93; dia 2: gasta 10 (abre com 93); dia 3: gasta 5
select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select d1 from _v), 'recebimento', 93, null,
  'c1000000-0000-0000-0000-000000000001', 'avulso', null, null);
select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select d2 from _v), 'gasto', 10, (select cat from _v), null, null, null, null);
select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select d3 from _v), 'gasto', 5, (select cat from _v), null, null, null, null);
select is((select saldo_inicial from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)), 83.00, 'dia 3 começa com 83');

-- o Carlos lembra de um gasto de 50 no dia 1: dias 2 e 3 se ajustam
select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select d1 from _v), 'gasto', 50, (select cat from _v), null, null, null, null);
select is((select saldo_inicial from caixa_van where data = (select d2 from _v) and van_id = (select van1 from _v)), 43.00, 'dia 2 passa a começar com 43');
select is((select saldo_inicial from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)), 33.00, 'dia 3 passa a começar com 33');

-- dia 3 fechado com 30 contados; um dia 4 aberto começa com 30
select fechar_caixa((select id from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)), 30, null, null);
select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select d4 from _v), 'gasto', 1, (select cat from _v), null, null, null, null);
select is((select saldo_inicial from caixa_van where data = (select d4 from _v) and van_id = (select van1 from _v)), 30.00, 'dia 4 começa com o conferido do dia 3');

-- novo gasto no dia 1: o dia 3 (fechado com o contado) refaz o saldo inicial; o contado fica
select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select d1 from _v), 'gasto', 3, (select cat from _v), null, null, null, null);
select is((select saldo_inicial from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)), 30.00,
          'caixa fechado também refaz o saldo inicial');
reset role;
select is((select count(*)::int from aviso where tipo = 'caixa_seguinte_desatualizado' and data = (select d1 from _v)), 0,
          'o seguinte imediato (dia 2) está aberto: se ajustou, sem aviso');

-- 200300: reabrir o dia 3 refaz o saldo inicial dele (o dia 2 mudou depois que ele foi fechado) e o do dia 4
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select reabrir_caixa((select id from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)), 'conferir');
select is((select saldo_inicial from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)),
          (select saldo_caixa(id) from caixa_van where data = (select d2 from _v) and van_id = (select van1 from _v)),
          'reaberto: começa com o que sobrou do dia 2 de agora');
select is((select saldo_inicial from caixa_van where data = (select d4 from _v) and van_id = (select van1 from _v)),
          (select saldo_caixa(id) from caixa_van where data = (select d3 from _v) and van_id = (select van1 from _v)),
          'o dia 4 segue o dia 3 reaberto');

select * from finish();
rollback;
