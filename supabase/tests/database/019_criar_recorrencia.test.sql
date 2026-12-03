-- R23 · criar_recorrencia (posição-padrão nova pela ficha do cliente) e pet da posição sempre do cliente
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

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
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Cond. A', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-000000000001', 'Cliente Um', 'c0000000-0000-0000-0000-000000000001', '1', '11'),
  ('c1000000-0000-0000-0000-000000000002', 'Cliente Dois', 'c0000000-0000-0000-0000-000000000001', '1', '12');
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Thor', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'Lulu', (select cao from _v), 'P');

create temporary table _r (id uuid);
insert into _r select criar_recorrencia('c1000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 3, 'van_id', (select van1 from _v), 'posicao', 2,
                     'janela_inicio', '09:00', 'janela_fim', '11:00', 'vigencia_inicio', priv.hoje()),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v)),
                    jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))));

select is((select (frequencia, dia_semana, posicao, janela_inicio, vigencia_inicio)::text from recorrencia where id = (select id from _r)),
          (select ('semanal', 3, 2, '09:00'::time, priv.hoje())::text), 'cria a posição com os campos enviados');
select is((select count(*)::int from recorrencia_item where recorrencia_id = (select id from _r)), 1,
          'item repetido entra uma vez só');
select ok((select count(*) from atendimento where recorrencia_id = (select id from _r)) between 8 and 9,
          'já projeta as 8 semanas');
select is((select count(*)::int from atendimento_item i join atendimento a on a.id = i.atendimento_id
           where a.recorrencia_id = (select id from _r)),
          (select count(*)::int from atendimento where recorrencia_id = (select id from _r)),
          'cada dia projetado leva o pet e o serviço');

select is(criar_recorrencia('c1000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'quinzenal', 'quinzena', 'BD', 'dia_semana', 5, 'van_id', (select van1 from _v),
                     'vigencia_inicio', priv.hoje() + 1),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))
  is not null, true, 'posição sem número de ordem vai para o fim (99)');
select is((select posicao from recorrencia where dia_semana = 5), 99, 'posição padrão 99');

select throws_ok(
  $$select criar_recorrencia('c1000000-0000-0000-0000-000000000001',
      jsonb_build_object('frequencia', 'semanal', 'dia_semana', 2, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje() - 1),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))$$,
  '22023', 'A data de início não pode ser no passado', 'data no passado recusada em português');
select throws_ok(
  $$select criar_recorrencia('c1000000-0000-0000-0000-000000000001',
      jsonb_build_object('frequencia', 'semanal', 'dia_semana', 2, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje()),
      '[]'::jsonb)$$,
  '22023', 'Escolha pelo menos um pet e um serviço', 'sem pet e serviço recusado');

-- Falha no meio (pet de outro cliente): nada fica gravado
select throws_ok(
  $$select criar_recorrencia('c1000000-0000-0000-0000-000000000001',
      jsonb_build_object('frequencia', 'semanal', 'dia_semana', 4, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje()),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v))))$$,
  '23514', 'O pet escolhido não é deste cliente', 'pet de outro cliente recusado');
select is((select count(*)::int from recorrencia where dia_semana = 4), 0, 'a falha não deixa posição pela metade');

-- A van não cria posição
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok(
  $$select criar_recorrencia('c1000000-0000-0000-0000-000000000001',
      jsonb_build_object('frequencia', 'semanal', 'dia_semana', 6, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje()),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))$$,
  '42501', null, 'a van não cria posição-padrão');

select * from finish();
rollback;
