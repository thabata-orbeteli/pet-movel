-- Tata 22/12: mensal sem dia fixo de UM pet, com os outros na agenda fixa: os banhos dos outros não empurram a vez
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(3);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}'; -- as datas do teste podem cair num domingo

create temporary table _d as select (select id from servico where nome = 'Banho') as banho, (select id from especie where nome = 'Cão') as cao,
  (select id from van where nome = 'Van 1') as van1;
insert into cliente (empresa_id, id, nome, cep) values ('00000000-0000-0000-0000-000000000001', 'cc000000-0000-0000-0000-000000000001', 'Tres Pets', '01001000');
insert into pet (empresa_id, id, cliente_id, nome, especie_id, porte) values
  ('00000000-0000-0000-0000-000000000001', 'bc000000-0000-0000-0000-000000000001', 'cc000000-0000-0000-0000-000000000001', 'Quinzenal', (select cao from _d), 'P'),
  ('00000000-0000-0000-0000-000000000001', 'bc000000-0000-0000-0000-000000000002', 'cc000000-0000-0000-0000-000000000001', 'Mensal', (select cao from _d), 'P');
-- banho do mensal há 2 meses; banho do quinzenal há 3 dias
insert into atendimento (empresa_id, id, data, van_id, cliente_id, situacao, hora_finalizado) values
  ('00000000-0000-0000-0000-000000000001', 'ac000000-0000-0000-0000-000000000001', (date_trunc('month', priv.hoje()) - interval '2 months')::date + 5, (select van1 from _d), 'cc000000-0000-0000-0000-000000000001', 'finalizado', now()),
  ('00000000-0000-0000-0000-000000000001', 'ac000000-0000-0000-0000-000000000002', greatest(priv.hoje() - 3, date_trunc('month', priv.hoje())::date), (select van1 from _d), 'cc000000-0000-0000-0000-000000000001', 'finalizado', now());
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id) values
  ('00000000-0000-0000-0000-000000000001', 'ac000000-0000-0000-0000-000000000001', 'bc000000-0000-0000-0000-000000000002', (select banho from _d)),
  ('00000000-0000-0000-0000-000000000001', 'ac000000-0000-0000-0000-000000000002', 'bc000000-0000-0000-0000-000000000001', (select banho from _d));
insert into cliente_mensal (empresa_id, id, cliente_id, inicio)
values ('00000000-0000-0000-0000-000000000001', 'dc000000-0000-0000-0000-000000000001', 'cc000000-0000-0000-0000-000000000001', priv.hoje() - 90);

select is(public.mensal_vence('dc000000-0000-0000-0000-000000000001'), (date_trunc('month', priv.hoje()) + interval '1 month')::date,
  'sem pets escolhidos: vale o cliente todo (banho de 3 dias atrás empurra para o mês que vem)');
insert into cliente_mensal_pet (empresa_id, cliente_mensal_id, pet_id)
values ('00000000-0000-0000-0000-000000000001', 'dc000000-0000-0000-0000-000000000001', 'bc000000-0000-0000-0000-000000000002');
select is(public.mensal_vence('dc000000-0000-0000-0000-000000000001'), (date_trunc('month', priv.hoje()) - interval '1 month')::date,
  'só o pet mensal: a vez é o mês seguinte ao banho dele');
select is(public.mensal_ultimo('dc000000-0000-0000-0000-000000000001'), (date_trunc('month', priv.hoje()) - interval '2 months')::date + 5,
  'o banho quinzenal do outro pet não conta');
select * from finish();
rollback;
