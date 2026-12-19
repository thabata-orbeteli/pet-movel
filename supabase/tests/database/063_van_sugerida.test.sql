-- R62 · A van do cliente fixo é só sugestão: o Carlos troca a van de um dia no planejamento e a projeção
-- diária não devolve o atendimento à van sugerida; a posição-padrão não muda.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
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

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Cond. A', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-000000000001', 'Cliente Hoje', 'c0000000-0000-0000-0000-000000000001', '1', '11'),
  ('c1000000-0000-0000-0000-000000000002', 'Cliente Quinzenal', 'c0000000-0000-0000-0000-000000000001', '1', '12'),
  ('c1000000-0000-0000-0000-000000000003', 'Cliente Longe', 'c0000000-0000-0000-0000-000000000001', '1', '13');
insert into contato (cliente_id, nome, whatsapp, quem_e, paga, agenda, leva_busca, principal_paga, principal_agenda, principal_leva_busca)
values ('c1000000-0000-0000-0000-000000000001', 'Dona', '+5511900000001', 'dono', true, true, true, true, true, true),
       ('c1000000-0000-0000-0000-000000000001', 'Porteiro', '+5511900000002', 'portaria', false, false, true, false, false, false);
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Thor', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'Lulu', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000003', 'Rex', (select cao from _v), 'G');

insert into recorrencia (id, cliente_id, frequencia, dia_semana, van_id, posicao, vigencia_inicio)
values ('d0000000-0000-0000-0000-000000000009', 'c1000000-0000-0000-0000-000000000002', 'semanal', 3,
        (select van1 from _v), 1, priv.hoje());
insert into recorrencia_item (recorrencia_id, pet_id, servico_id)
values ('d0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000002', (select banho from _v));

select ok(projetar_agenda(priv.hoje() + 55) > 0, 'projeção cria os atendimentos na van sugerida');
create temporary table _a as
  select id, data from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000009' order by data limit 1;
grant select on _a to authenticated;
select is((select van_id from atendimento where id = (select id from _a)), (select van1 from _v), 'nasce na Van 1');

select mover_atendimento((select id from _a), (select van2 from _v), 1);
select projetar_agenda(priv.hoje() + 55);
select projetar_agenda(priv.hoje() + 55, 'd0000000-0000-0000-0000-000000000009');
select is((select van_id from atendimento where id = (select id from _a)), (select van2 from _v),
          'a projeção diária não devolve à van sugerida o dia que o Carlos moveu');
select is((select count(*)::int from atendimento a, _a where a.recorrencia_id = 'd0000000-0000-0000-0000-000000000009'
           and a.data = _a.data and a.situacao <> 'cancelado'), 1, 'nem cria outro na Van 1 no mesmo dia');
select is((select van_id from recorrencia where id = 'd0000000-0000-0000-0000-000000000009'), (select van1 from _v),
          'a posição-padrão continua com a van sugerida');
select is((select count(*)::int from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000009'
           and data > (select data from _a) and van_id = (select van1 from _v)),
          (select count(*)::int from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000009'
           and data > (select data from _a)), 'os outros dias continuam na van sugerida');

select * from finish();
rollback;
