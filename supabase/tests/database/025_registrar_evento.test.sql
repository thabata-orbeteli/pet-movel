-- T21 · Toques da van: registrar_evento (idempotência, ordem, parada, a caminho, conflitos)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(39);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- R85: base de tempo do teste. De madrugada (antes das 4h de Brasília) os toques "há 30 minutos" cairiam no dia
-- anterior ao do atendimento; então o cenário inteiro vai para ontem às 23:59 (dia() = ontem). No resto do dia, now().
create function pg_temp.base() returns timestamptz language sql stable as $$
  select case when (now() at time zone 'America/Sao_Paulo')::time < time '04:00'
              then (date_trunc('day', now() at time zone 'America/Sao_Paulo') - interval '1 minute') at time zone 'America/Sao_Paulo'
              else now() end $$;
create function pg_temp.dia() returns date language sql stable as
  $$ select (pg_temp.base() at time zone 'America/Sao_Paulo')::date $$;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- Van 1 hoje: A e B no Cond. 1 (parada 1), C casa (parada 2), D no Cond. 2 (parada 3),
-- E casa (será cancelado), F casa (vai para a Van 2), G casa (Carlos muda os serviços)
insert into condominio (id, nome, cep) values
  ('c0000000-0000-0000-0000-000000000001', 'Cond. 1', '09010000'),
  ('c0000000-0000-0000-0000-000000000002', 'Cond. 2', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto, cep) values
  ('c1000000-0000-0000-0000-00000000000a', 'A', 'c0000000-0000-0000-0000-000000000001', '1', '1', null),
  ('c1000000-0000-0000-0000-00000000000b', 'B', 'c0000000-0000-0000-0000-000000000001', '1', '2', null),
  ('c1000000-0000-0000-0000-00000000000c', 'C', null, null, null, '09010000'),
  ('c1000000-0000-0000-0000-00000000000d', 'D', 'c0000000-0000-0000-0000-000000000002', '1', '3', null),
  ('c1000000-0000-0000-0000-00000000000e', 'E', null, null, null, '09010000'),
  ('c1000000-0000-0000-0000-00000000000f', 'F', null, null, null, '09010000'),
  ('c1000000-0000-0000-0000-000000000010', 'G', null, null, null, '09010000'),
  ('c1000000-0000-0000-0000-000000000011', 'H', null, null, null, '09010000');
insert into atendimento (id, data, van_id, cliente_id, ordem)
select ('a1000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, pg_temp.dia(), (select van1 from _v),
       ('c1000000-0000-0000-0000-0000000000' || c)::uuid, n
from (values (1, '0a'), (2, '0b'), (3, '0c'), (4, '0d'), (5, '0e'), (6, '0f'), (7, '10')) x(n, c);
-- H: atendimento de hoje de verdade, para o toque com hora no futuro (que vira a hora do servidor, now())
insert into atendimento (id, data, van_id, cliente_id, ordem)
select 'a1000000-0000-0000-0000-000000000008'::uuid, priv.hoje(), (select van1 from _v), 'c1000000-0000-0000-0000-000000000011', 8;
update atendimento set created_at = pg_temp.base() - interval '1 day';

create function pg_temp.ev(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.at(n int) returns uuid language sql as
  $$ select ('a1000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;

-- ================================================================ a van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

-- No local em A vale para a parada (A e B), não para C
select is(registrar_evento(pg_temp.ev(1), pg_temp.at(1), 'no_local', pg_temp.base() - interval '30 minutes'), 'aplicado',
          'No local aplicado');
select is(registrar_evento(pg_temp.ev(1), pg_temp.at(1), 'no_local', pg_temp.base() - interval '30 minutes'), 'repetido',
          'reenvio do mesmo id é repetido');
reset role;
select is((select count(*)::int from atendimento_evento where id = pg_temp.ev(1)), 1, 'reenvio não duplica o evento');
select is((select array_agg(c.nome || ':' || (a.hora_no_local is not null) || ':' || a.situacao order by a.ordem)
             from atendimento a join cliente c on c.id = a.cliente_id where a.ordem <= 3)::text,
          '{A:true:em_andamento,B:true:em_andamento,C:false:agendado}',
          'No local vale para a parada inteira e põe em andamento');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

-- fora de ordem: Entregue de A chega antes do Iniciado
select is(registrar_evento(pg_temp.ev(2), pg_temp.at(1), 'entregue', pg_temp.base() - interval '5 minutes'), 'aplicado',
          'Entregue antes do Iniciado é aceito');
select is(registrar_evento(pg_temp.ev(3), pg_temp.at(1), 'iniciado', pg_temp.base() - interval '25 minutes'), 'aplicado',
          'Iniciado chegando depois é aceito');
reset role;
select ok((select hora_iniciado = pg_temp.base() - interval '25 minutes' and hora_entregue = pg_temp.base() - interval '5 minutes'
             from atendimento where id = pg_temp.at(1)), 'cada hora com a hora do celular');
select ok((select hora_a_caminho is null from atendimento where id = pg_temp.at(3)),
          'B ainda não terminou: C não está a caminho');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

-- não sobrescreve hora
select is(registrar_evento(pg_temp.ev(4), pg_temp.at(1), 'iniciado', pg_temp.base() - interval '1 minute'), 'aplicado',
          'segundo Iniciado é registrado');
reset role;
select ok((select hora_iniciado = pg_temp.base() - interval '25 minutes' from atendimento where id = pg_temp.at(1)),
          'segundo Iniciado não sobrescreve a hora');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

-- B entregue: a parada 1 terminou, C fica a caminho
select is(registrar_evento(pg_temp.ev(5), pg_temp.at(2), 'entregue', pg_temp.base() - interval '2 minutes'), 'aplicado',
          'Entregue de B');
reset role;
select ok((select hora_a_caminho = pg_temp.base() - interval '2 minutes' from atendimento where id = pg_temp.at(3)),
          'parada terminada: a próxima fica a caminho');
select ok((select hora_a_caminho is null from atendimento where id = pg_temp.at(4)),
          'só a parada seguinte fica a caminho');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

-- hora do celular no futuro: vale a do servidor (e as duas ficam no evento)
select is(registrar_evento(pg_temp.ev(6), pg_temp.at(8), 'no_local', now() + interval '2 hours'), 'aplicado',
          'hora no futuro aceita');
reset role;
select ok((select a.hora_no_local = now() and e.hora_celular = now() + interval '2 hours' and e.hora_servidor = now()
             from atendimento a join atendimento_evento e on e.atendimento_id = a.id
            where a.id = pg_temp.at(8) and e.id = pg_temp.ev(6)), 'hora no futuro vira a do servidor; celular guardado');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

-- Avisar o Carlos com motivo
select throws_ok($$select registrar_evento(pg_temp.ev(7), pg_temp.at(3), 'avisar_carlos', pg_temp.base(), '{}')$$,
                 '22023', 'Diga o motivo do aviso', 'Avisar o Carlos sem motivo é recusado');
select is(registrar_evento(pg_temp.ev(7), pg_temp.at(3), 'avisar_carlos', pg_temp.base(), '{"motivo":"Cliente não trouxe o pet"}'),
          'aplicado', 'Avisar o Carlos aplicado');
select throws_ok($$select registrar_evento(pg_temp.ev(8), pg_temp.at(3), 'finalizado', pg_temp.base())$$,
                 '22023', null, 'Finalizado não passa por aqui');
select throws_ok($$select registrar_evento(pg_temp.ev(9), pg_temp.at(3), 'iniciado', pg_temp.base() - interval '8 days')$$,
                 '22023', 'Toque com mais de 7 dias não é aceito', 'toque com mais de 7 dias é recusado');
-- id já usado em outro atendimento: mesma resposta de "não encontrado" (não vira oráculo)
select throws_ok($$select registrar_evento(pg_temp.ev(1), pg_temp.at(3), 'iniciado', pg_temp.base())$$,
                 '22023', 'Atendimento não encontrado', 'id usado em outro atendimento não é repetido');

-- ================================================================ outra van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select throws_ok($$select registrar_evento(pg_temp.ev(10), pg_temp.at(4), 'no_local', pg_temp.base())$$,
                 '22023', 'Atendimento não encontrado', 'outra van não registra');

-- ================================================================ Carlos e a van se cruzam
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update atendimento set situacao = 'cancelado' where id = pg_temp.at(5);
update atendimento set van_id = (select van2 from _v) where id = pg_temp.at(6);
update atendimento set data = pg_temp.dia() + 1 where id = pg_temp.at(7);
update atendimento set data = pg_temp.dia() where id = pg_temp.at(7);

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_evento(pg_temp.ev(11), pg_temp.at(5), 'no_local', pg_temp.base() - interval '10 minutes'), 'conflito',
          'toque num cancelado é conflito');
select is(registrar_evento(pg_temp.ev(12), pg_temp.at(6), 'iniciado', pg_temp.base() - interval '10 minutes'), 'conflito',
          'toque no que foi para outra van é conflito (registro guardado)');
select is(registrar_evento(pg_temp.ev(13), pg_temp.at(7), 'iniciado', pg_temp.base() - interval '10 minutes'), 'conflito',
          'toque mais velho que a mudança do Carlos é conflito');

reset role;
select ok((select situacao = 'cancelado' and conflito_conferir and hora_no_local is null
             from atendimento where id = pg_temp.at(5)), 'cancelado continua cancelado, sem hora e para conferir');
select ok((select van_id = (select van2 from _v) and hora_iniciado is null and situacao = 'agendado'
             from atendimento where id = pg_temp.at(6)), 'movido continua como o Carlos deixou na outra van');
select ok((select hora_iniciado is not null and situacao = 'em_andamento' and conflito_conferir
             from atendimento where id = pg_temp.at(7)), 'plano mudado depois do toque (mesmo dia e van): aplica e avisa');
select is((select count(*)::int from aviso where tipo = 'conflito'), 3, 'um aviso por conflito');
select ok((select bool_and(resultado = 'conflito') from atendimento_evento where id in (pg_temp.ev(11), pg_temp.ev(12), pg_temp.ev(13))),
          'eventos guardados como conflito');
select ok((select texto like 'Van 1 registrou "No local" às % em E (%), mas o atendimento foi cancelado.'
             from aviso where atendimento_id = pg_temp.at(5)), 'texto do aviso de conflito');

-- toque que chega depois de o Carlos passar o atendimento para outro dia: só evento e aviso
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update atendimento set data = pg_temp.dia() + 1 where id = pg_temp.at(3);
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_evento(pg_temp.ev(15), pg_temp.at(3), 'iniciado', pg_temp.base() - interval '3 minutes'), 'conflito',
          'toque em atendimento passado para outro dia é conflito');
reset role;
select ok((select hora_iniciado is null from atendimento where id = pg_temp.at(3)),
          'atendimento de outro dia não recebe a hora');

-- saída da van ANTES do toque não dá direito de registrar (log antigo)
update log_alteracao set quando = pg_temp.base() - interval '30 days'
 where tabela = 'atendimento' and registro_id = pg_temp.at(6) and campo = 'van_id';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select registrar_evento(pg_temp.ev(16), pg_temp.at(6), 'entregue', pg_temp.base())$$,
                 '22023', 'Atendimento não encontrado', 'van que perdeu o atendimento antes do toque não registra');

-- Avisar o Carlos antigo chegando depois de um novo não apaga o novo
select is(registrar_evento(pg_temp.ev(17), pg_temp.at(2), 'avisar_carlos', pg_temp.base() - interval '40 minutes', '{"motivo":"antigo"}'),
          'aplicado', 'aviso antigo registrado');
reset role;
select is((select alerta_motivo from atendimento where id = pg_temp.at(3)), 'Cliente não trouxe o pet', 'controle do alerta de C');
update atendimento set alerta_motivo = 'novo', alerta_em = pg_temp.base() where id = pg_temp.at(2);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select registrar_evento(pg_temp.ev(18), pg_temp.at(2), 'avisar_carlos', pg_temp.base() - interval '20 minutes', '{"motivo":"antigo 2"}');
reset role;
select is((select alerta_motivo from atendimento where id = pg_temp.at(2)), 'novo', 'aviso antigo não apaga o novo');

-- admin usando a função da van não marca plano alterado
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(registrar_evento(pg_temp.ev(14), pg_temp.at(4), 'no_local', pg_temp.base()), 'aplicado', 'admin pode registrar pela van');
reset role;
select ok((select plano_alterado_em is null and situacao = 'em_andamento' from atendimento where id = pg_temp.at(4)),
          'toque do admin não conta como mudança de plano');

-- van não lê eventos nem avisos
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from atendimento_evento) + (select count(*)::int from aviso), 0,
          'van não lê eventos nem avisos');

select * from finish();
rollback;
