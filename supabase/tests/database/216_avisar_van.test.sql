-- U119: observação da van (várias por atendimento, com foto), e responder fecha só o pedido respondido
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);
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
-- 1 e 4: Van 1 hoje · 2: Van 2 hoje · 3: Van 1 há 3 dias
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001'::uuid,
       priv.hoje() - d, (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = v),
       'c1000000-0000-0000-0000-000000000001'::uuid, n, 'agendado'
from (values (1, 0, 'Van 1'), (2, 0, 'Van 2'), (3, 3, 'Van 1'), (4, 0, 'Van 1')) x(n, d, v);

create function pg_temp.at(n int) returns uuid language sql as $$ select ('a1000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.o(n int) returns uuid language sql as $$ select ('0b000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.f(n int) returns uuid language sql as $$ select ('f0700000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.cam(n int) returns text language sql as
  $$ select '00000000-0000-0000-0000-000000000001/' || (select id from public.van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')::text
            || '/' || pg_temp.f(n)::text || '.jpg' $$;

set local role anon;
select throws_ok($$ select enviar_observacao(pg_temp.o(9), pg_temp.at(1), 'x', now()) $$, '42501', null, 'anon não executa');
reset role;

-- ================================================================ a van avisa
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(enviar_observacao(pg_temp.o(1), pg_temp.at(1), ' Pet com alergia ', now()), 'aplicado', 'observação antes do banho');
select is(enviar_observacao(pg_temp.o(1), pg_temp.at(1), 'Pet com alergia', now()), 'repetido', 'reenvio não duplica');
select is(enviar_observacao(pg_temp.o(2), pg_temp.at(1), 'Dona pediu outro dia', now()), 'aplicado', 'segunda observação no mesmo atendimento');
select throws_ok($$ select enviar_observacao(pg_temp.o(3), pg_temp.at(1), '  ', now()) $$, '22023', 'Escreva a observação', 'vazia é recusada');
select throws_ok($$ select enviar_observacao(pg_temp.o(3), pg_temp.at(2), 'x', now()) $$, '22023', 'Atendimento de hoje não encontrado', 'outra van não');
select throws_ok($$ select enviar_observacao(pg_temp.o(3), pg_temp.at(3), 'x', now()) $$, '22023', 'Atendimento de hoje não encontrado', 'outro dia não');
select throws_ok($$ select enviar_observacao(pg_temp.o(1), pg_temp.at(4), 'x', now()) $$, '22023', 'Atendimento de hoje não encontrado', 'id de outro atendimento não');
select is(anexar_foto_atendimento(pg_temp.f(1), pg_temp.at(1), pg_temp.cam(1), now(), pg_temp.o(2)), 'aplicado', 'foto da observação');
select is(anexar_foto_atendimento(pg_temp.f(2), pg_temp.at(1), pg_temp.cam(2), now(), pg_temp.o(8)), 'aplicado', 'observação que não existe: a foto entra solta');
select is((select count(*)::int from observacao_equipe), 0, 'a van não lê o histórico de observações');
reset role;
select is((select array_agg(texto order by id) from observacao_equipe where atendimento_id = pg_temp.at(1)),
          array['Pet com alergia', 'Dona pediu outro dia'], 'uma linha por envio, sem repetir pelo recado');
select is((select count(*)::int from aviso where tipo = 'observacao_van'), 2, 'um aviso por observação');
select is((select recado_equipe from atendimento where id = pg_temp.at(1)), 'Pet com alergia', 'os relatórios seguem contando o recado');
select is((select array_agg(observacao_id order by id) from atendimento_foto), array[pg_temp.o(2), null], 'a foto aponta para a observação dela');

-- ================================================================ responder fecha só o pedido respondido
set local role authenticated;
select is(registrar_evento('0e000000-0000-0000-0000-000000000001', pg_temp.at(1), 'avisar_carlos', now(), '{"motivo":"Chamar o cliente"}')::text,
          'aplicado', 'a van pede para chamar o cliente');
select is(pedir_zona_azul('0e000000-0000-0000-0000-000000000002', pg_temp.at(1), now()), 'aplicado', 'e pede zona azul');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select responder_suporte(pg_temp.at(1), 'Ligado', 'zona_azul');
reset role;
select is((select alerta_respondido_em from atendimento where id = pg_temp.at(1)), null, 'responder a zona azul não fecha o "Chamar o cliente"');
select is((select count(*)::int from aviso where tipo = 'zona_azul' and resolvido_em is null), 0, 'a zona azul fecha');
set local role authenticated;
select responder_suporte(pg_temp.at(1), 'Descendo', 'chamar_cliente');
reset role;
select isnt((select alerta_respondido_em from atendimento where id = pg_temp.at(1)), null, 'responder fecha o "Chamar o cliente"');
update atendimento set alerta_em = now() + interval '1 minute' where id = pg_temp.at(1);
select is((select alerta_respondido_em from atendimento where id = pg_temp.at(1)), null, 'pedido novo reabre');
update atendimento set hora_iniciado = now() + interval '2 minutes' where id = pg_temp.at(1);
select isnt((select alerta_respondido_em from atendimento where id = pg_temp.at(1)), null, 'a van seguiu: o pedido fecha sozinho');
set local role authenticated;
select throws_ok($$ select responder_suporte(pg_temp.at(1), 'x', 'outro') $$, '22023', 'Tipo de aviso inválido', 'tipo desconhecido é recusado');
reset role;

select * from finish();
rollback;
