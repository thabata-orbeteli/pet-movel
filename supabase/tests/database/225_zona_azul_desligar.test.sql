-- Tata 23/12: finalizou atendimento com zona azul → aviso para o Carlos desativar
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin', null),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
   (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1'));
insert into cliente (id, empresa_id, nome, rua, numero, bairro, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', 'Rua Sete', '7', 'Jardim', '09010000');
-- 1 e 2: hoje · 3: ontem
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', priv.hoje() - d,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000001', n
from (values (1, 0), (2, 0), (3, 1)) x(n, d);
create function pg_temp.at(n int) returns uuid language sql as $$ select ('a1000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.abertos(t text) returns int language sql security definer as
  $$ select count(*)::int from public.aviso where tipo = t and resolvido_em is null $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(pedir_zona_azul('0e000000-0000-0000-0000-000000000001', pg_temp.at(1), now()), 'aplicado', 'a van pede zona azul');
reset role;
insert into aviso (empresa_id, tipo, atendimento_id, data, texto)
values ('00000000-0000-0000-0000-000000000001', 'zona_azul', pg_temp.at(3), priv.hoje() - 1, 'Van 1 pede zona azul · Ana · 10:00');

update atendimento set situacao = 'em_andamento' where id = pg_temp.at(1);
select is(pg_temp.abertos('zona_azul_desligar'), 0, 'começar não avisa');
update atendimento set situacao = 'finalizado', hora_finalizado = now() where id = pg_temp.at(1);
select is(pg_temp.abertos('zona_azul_desligar'), 1, 'finalizar avisa para desativar');
select is((select texto from aviso where tipo = 'zona_azul_desligar'),
          'Van 1 finalizou: desative a zona azul · Ana · Rua Sete, 7 · Jardim', 'texto com cliente e endereço, sem a hora do pedido');
select is((select count(*)::int from aviso where tipo = 'zona_azul' and atendimento_id = pg_temp.at(1) and resolvido_em is null), 0,
          'o pedido de ligar sai');
update atendimento set hora_entregue = now() where id = pg_temp.at(1);
select is(pg_temp.abertos('zona_azul_desligar'), 1, 'entregar não tira nem repete');

update atendimento set situacao = 'finalizado', hora_finalizado = now() where id = pg_temp.at(2);
select is(pg_temp.abertos('zona_azul_desligar'), 1, 'sem zona azul pedida: não avisa');
update atendimento set situacao = 'finalizado', hora_finalizado = now() where id = pg_temp.at(3);
select is(pg_temp.abertos('zona_azul_desligar'), 1, 'de ontem: não avisa');

update atendimento set situacao = 'em_andamento', hora_finalizado = null, hora_entregue = null where id = pg_temp.at(1);
select is(pg_temp.abertos('zona_azul_desligar'), 0, 'finalização desfeita: o aviso sai');
update atendimento set situacao = 'finalizado', hora_finalizado = now() where id = pg_temp.at(1);
select is(pg_temp.abertos('zona_azul_desligar'), 1, 'finalizou de novo: avisa de novo');

set local role authenticated;
select throws_ok($$ select responder_suporte(pg_temp.at(1), 'Desligado', 'zona_azul_desligar') $$, '42501', null, 'a van não responde');
select is((select count(*)::int from aviso), 0, 'a van não lê o aviso');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select responder_suporte(pg_temp.at(1), 'Desligado', 'zona_azul_desligar');
reset role;
select is(pg_temp.abertos('zona_azul_desligar'), 0, '"Desligado" fecha');
select is((select resposta_suporte from atendimento where id = pg_temp.at(1)), null, 'e não vira resposta no card da van');

select * from finish();
rollback;
