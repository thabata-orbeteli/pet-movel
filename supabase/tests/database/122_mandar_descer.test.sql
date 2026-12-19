-- U48 · "Pode mandar descer": evento mandar_descer grava o alerta próprio (sem mexer em alerta_motivo, horas e
-- situação) e um aviso no sino; repetição em 15 min não duplica o aviso; a van lê cliente.demora_descer
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into cliente (id, empresa_id, nome, rua, numero, bairro, cep, demora_descer) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', 'Rua Sete', '7', 'Jardim', '09010000', true);
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select 'a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', priv.hoje(),
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000001', 1, 'agendado';

create function pg_temp.e(n int) returns uuid language sql as
  $$ select ('2b000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function pg_temp.e(int) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select demora_descer from cliente where id = 'c1000000-0000-0000-0000-000000000001'), true, 'van lê "Demora para descer"');
select is(registrar_evento(pg_temp.e(1), 'a1000000-0000-0000-0000-000000000001', 'mandar_descer', now() - interval '20 minutes'),
          'aplicado', 'Pode mandar descer');
select is(registrar_evento(pg_temp.e(1), 'a1000000-0000-0000-0000-000000000001', 'mandar_descer', now() - interval '20 minutes'),
          'repetido', 'reenvio do mesmo id');
select is(registrar_evento(pg_temp.e(2), 'a1000000-0000-0000-0000-000000000001', 'mandar_descer', now() - interval '10 minutes'),
          'aplicado', 'segundo toque em 15 min é aceito (só não gera outro aviso)');
reset role;

select is((select (situacao::text, hora_no_local, alerta_motivo, alerta_em) from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
          ('agendado'::text, null::timestamptz, null::text, null::timestamptz), 'situação, horas e alerta de espera intactos');
select ok((select mandar_descer_em between now() - interval '21 minutes' and now() - interval '19 minutes'
             from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'alerta próprio com a hora do primeiro toque');
select is((select count(*)::int from aviso where tipo = 'mandar_descer'), 1, 'um aviso no sino (repetição em 15 min não duplica)');
select matches((select texto from aviso where tipo = 'mandar_descer'), '^Van 1: pode mandar Ana descer · \d\d:\d\d$', 'texto do aviso');

set local role authenticated;
select is(registrar_evento(pg_temp.e(3), 'a1000000-0000-0000-0000-000000000001', 'mandar_descer', now()),
          'aplicado', 'depois de 15 min');
reset role;
select is((select count(*)::int from aviso where tipo = 'mandar_descer'), 2, 'depois de 15 min, novo aviso');

select * from finish();
rollback;
