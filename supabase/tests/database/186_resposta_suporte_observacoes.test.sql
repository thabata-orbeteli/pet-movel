-- Tata 19/12: resposta do Carlos ao Suporte (a van lê no card) e histórico das observações da equipe
-- (recado e anotação no pet), com aviso sem som para o recado que não é "Problema".
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin', null);
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into cliente (id, empresa_id, nome, rua, numero, bairro, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', 'Rua Sete', '7', 'Jardim', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'd1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Rex',
       (select id from especie where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1), 'M';
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select x.id, '00000000-0000-0000-0000-000000000001', priv.hoje(),
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000001', x.ordem, 'agendado'
from (values ('a1000000-0000-0000-0000-000000000001'::uuid, 1), ('a1000000-0000-0000-0000-000000000002'::uuid, 2)) x(id, ordem);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select '00000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001',
       (select id from servico where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1);
insert into aviso (empresa_id, tipo, atendimento_id, data, texto)
values ('00000000-0000-0000-0000-000000000001', 'zona_azul', 'a1000000-0000-0000-0000-000000000001', priv.hoje(), 'Van 1 pediu zona azul');

-- anotação no pet entra no histórico
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(anotar_pet('a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Usar focinheira', now()),
          'aplicado', 'van anota no pet');
reset role;
select is((select (origem, pet_id, texto) from observacao_equipe where origem = 'pet'),
          ('pet'::text, 'd1000000-0000-0000-0000-000000000001'::uuid, 'Usar focinheira'::text), 'anotação no pet fica no histórico');

-- recado vindo da van (sem Problema): histórico + aviso sem som; o mesmo recado de novo não duplica
update atendimento set recado_equipe = 'Cliente pediu para ligar antes' where id = 'a1000000-0000-0000-0000-000000000001';
update atendimento set recado_equipe = 'Cliente pediu para ligar antes', ordem = 3 where id = 'a1000000-0000-0000-0000-000000000001';
select is((select count(*)::int from observacao_equipe where origem = 'recado'), 1, 'recado entra uma vez no histórico');
select is((select texto from aviso where tipo = 'observacao_van'),
          format('Observação · Van 1 · Ana em %s: Cliente pediu para ligar antes', to_char(priv.hoje(), 'DD/MM')), 'recado da van vira aviso de observação');
-- recado com Problema: só histórico (o aviso é o de Problema)
update atendimento set recado_equipe = 'Pet machucou', recado_problema = true where id = 'a1000000-0000-0000-0000-000000000002';
select is((select count(*)::int from aviso where tipo = 'observacao_van'), 1, 'recado com Problema não vira aviso de observação');
select is((select count(*)::int from observacao_equipe where origem = 'recado'), 2, 'recado com Problema fica no histórico');

-- resposta ao suporte: só o administrador grava; a van lê
set local role authenticated;
select throws_ok($$ select responder_suporte('a1000000-0000-0000-0000-000000000001', 'Liguei') $$,
          '42501', 'Sem permissão', 'a van não responde suporte');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
set local role authenticated;
select throws_ok($$ select responder_suporte('a1000000-0000-0000-0000-000000000001', '  ') $$,
          '22023', 'Escolha ou escreva a resposta', 'resposta vazia recusada');
select lives_ok($$ select responder_suporte('a1000000-0000-0000-0000-000000000001', 'Liguei, o cliente está descendo') $$, 'Carlos responde');
reset role;
select is((select count(*)::int from aviso where tipo = 'zona_azul' and resolvido_em is null), 0, 'responder tira o pedido de zona azul do sino');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
set local role authenticated;
select is((select resposta_suporte from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
          'Liguei, o cliente está descendo', 'a van lê a resposta no atendimento');
reset role;

select * from finish();
rollback;
