-- U98 · Motivo ao inativar o pet: data automática, sai da agenda fixa e dos agendamentos futuros, reativar limpa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _d as
select (select id from van where nome = 'Van 1') as van1, (select id from servico where nome = 'Banho') as banho,
       (select id from especie where nome = 'Cão') as cao;

insert into cliente (id, nome, cep) values ('c8000000-0000-0000-0000-000000000001', 'Cliente Inativa', '01001000');
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'Bidu', (select cao from _d), 'P'),
  ('b8000000-0000-0000-0000-000000000002', 'c8000000-0000-0000-0000-000000000001', 'Mel', (select cao from _d), 'P');
-- agenda fixa só com o Bidu e outra com os dois
insert into recorrencia (id, cliente_id, frequencia, dia_semana, van_id, posicao, vigencia_inicio) values
  ('d8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'semanal', 1, (select van1 from _d), 1, priv.hoje() - 30),
  ('d8000000-0000-0000-0000-000000000002', 'c8000000-0000-0000-0000-000000000001', 'semanal', 3, (select van1 from _d), 1, priv.hoje() - 30);
insert into recorrencia_item (recorrencia_id, pet_id, servico_id) values
  ('d8000000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-000000000001', (select banho from _d)),
  ('d8000000-0000-0000-0000-000000000002', 'b8000000-0000-0000-0000-000000000001', (select banho from _d)),
  ('d8000000-0000-0000-0000-000000000002', 'b8000000-0000-0000-0000-000000000002', (select banho from _d));
-- atendimentos: futuro só com o Bidu, futuro com os dois, passado finalizado com o Bidu
insert into atendimento (id, data, van_id, cliente_id, situacao, hora_finalizado) values
  ('a8000000-0000-0000-0000-000000000001', priv.hoje() + 2, (select van1 from _d), 'c8000000-0000-0000-0000-000000000001', 'agendado', null),
  ('a8000000-0000-0000-0000-000000000002', priv.hoje() + 3, (select van1 from _d), 'c8000000-0000-0000-0000-000000000001', 'agendado', null),
  ('a8000000-0000-0000-0000-000000000003', priv.hoje() - 3, (select van1 from _d), 'c8000000-0000-0000-0000-000000000001', 'finalizado', now() - interval '3 days');
insert into atendimento_item (atendimento_id, pet_id, servico_id) values
  ('a8000000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-000000000001', (select banho from _d)),
  ('a8000000-0000-0000-0000-000000000002', 'b8000000-0000-0000-0000-000000000001', (select banho from _d)),
  ('a8000000-0000-0000-0000-000000000002', 'b8000000-0000-0000-0000-000000000002', (select banho from _d)),
  ('a8000000-0000-0000-0000-000000000003', 'b8000000-0000-0000-0000-000000000001', (select banho from _d));

select is((select row(agendamentos, cancelados, agenda_fixa)::text from inativar_pet('b8000000-0000-0000-0000-000000000001', null, false)),
          '(2,1,2)', 'prévia: sai de 2 agendamentos (1 fica sem pet) e de 2 posições da agenda fixa');
select is((select ativo from pet where id = 'b8000000-0000-0000-0000-000000000001'), true, 'prévia não muda nada');
select throws_ok($$select * from inativar_pet('b8000000-0000-0000-0000-000000000001', '', true)$$, '22023', 'Escolha o motivo', 'sem motivo não inativa');

select * from inativar_pet('b8000000-0000-0000-0000-000000000001', 'Faleceu', true);
select is((select inativo_motivo || ' ' || (inativo_em = priv.hoje())::text from pet where id = 'b8000000-0000-0000-0000-000000000001'),
          'Faleceu true', 'grava o motivo e a data de hoje');
select is((select situacao::text from atendimento where id = 'a8000000-0000-0000-0000-000000000001'), 'cancelado', 'atendimento só com ele é cancelado');
select is((select array_agg(pet_id) from atendimento_item where atendimento_id = 'a8000000-0000-0000-0000-000000000002'),
          array['b8000000-0000-0000-0000-000000000002'::uuid], 'no atendimento com os dois, só ele sai');
select is((select count(*)::int from atendimento_item where atendimento_id = 'a8000000-0000-0000-0000-000000000003'), 1, 'passado não muda');
select is((select vigencia_fim = priv.hoje() from recorrencia where id = 'd8000000-0000-0000-0000-000000000001'), true, 'posição fixa só com ele termina hoje');
select is((select array_agg(pet_id) from recorrencia_item where recorrencia_id = 'd8000000-0000-0000-0000-000000000002'),
          array['b8000000-0000-0000-0000-000000000002'::uuid], 'posição com os dois fica só com o outro pet');

update pet set ativo = true where id = 'b8000000-0000-0000-0000-000000000001';
select is((select row(inativo_motivo, inativo_em)::text from pet where id = 'b8000000-0000-0000-0000-000000000001'), '(,)', 'reativar limpa motivo e data');
update pet set ativo = false where id = 'b8000000-0000-0000-0000-000000000002';
select is((select inativo_em = priv.hoje() from pet where id = 'b8000000-0000-0000-0000-000000000002'), true, 'desmarcar direto também grava a data');
select throws_ok($$update pet set inativo_motivo = 'Sumiu' where id = 'b8000000-0000-0000-0000-000000000002'$$, '23514', null, 'motivo só da lista');

select * from finish();
rollback;
