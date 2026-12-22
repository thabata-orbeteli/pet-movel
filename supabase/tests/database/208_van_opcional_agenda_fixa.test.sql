-- U105 · Posição da agenda fixa sem van: o dia nasce na última van do cliente; sem histórico, na van com mais vaga
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _d as
select (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
       (select id from servico where nome = 'Banho') as banho, (select id from especie where nome = 'Cão') as cao;

insert into cliente (id, nome, cep) values
  ('c9000000-0000-0000-0000-000000000001', 'Cliente Com Historico', '01001000'),
  ('c9000000-0000-0000-0000-000000000002', 'Cliente Novo', '01001000');
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', 'Bidu', (select cao from _d), 'P'),
  ('b9000000-0000-0000-0000-000000000002', 'c9000000-0000-0000-0000-000000000002', 'Rex', (select cao from _d), 'P');
-- último atendimento finalizado do primeiro cliente foi na Van 2
insert into atendimento (data, van_id, cliente_id, situacao, hora_finalizado)
values (priv.hoje() - 7, (select van2 from _d), 'c9000000-0000-0000-0000-000000000001', 'finalizado', now() - interval '7 days');

select lives_ok($$select public.criar_recorrencia('c9000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 1, 'vigencia_inicio', priv.hoje() + (8 - extract(isodow from priv.hoje())::int)),
  jsonb_build_array(jsonb_build_object('pet_id', 'b9000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _d))))$$,
  'posição criada sem van');
select is((select van_id from recorrencia where cliente_id = 'c9000000-0000-0000-0000-000000000001'), null, 'a posição não guarda van');
select ok((select bool_and(van_id = (select van2 from _d)) from atendimento
            where cliente_id = 'c9000000-0000-0000-0000-000000000001' and situacao = 'agendado'), 'dias nascem na última van do cliente (Van 2)');

select is(priv.van_da_projecao('c9000000-0000-0000-0000-000000000002', priv.hoje() + 1, null) is not null, true,
          'cliente sem histórico e sem van na posição: cai numa van ativa (a com mais vaga)');

select * from finish();
rollback;
