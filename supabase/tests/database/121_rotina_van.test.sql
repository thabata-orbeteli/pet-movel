-- U14 · Rotina da van: ocorrência por dia da semana e a cada N dias; van lê só as tarefas dela (ou de todas) e
-- responde só na própria van; "Não fiz" vira aviso; ocorrência sem resposta vira aviso no dia seguinte; atrasada
-- continua podendo ser feita (e a resposta tardia tira o aviso "sem resposta")
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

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
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as van1,
  (select id from prestador where ativo order by nome limit 1) as quem,
  priv.hoje() as hoje;
grant select on _v to authenticated;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dd100000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function pg_temp.m(int) to authenticated;

-- A: só da Van 1, no dia da semana de hoje, desde 14 dias atrás. B: todas as vans, a cada 3 dias desde 6 dias atrás.
insert into rotina_tarefa (id, empresa_id, nome, van_id, dias_semana, data_inicio)
select pg_temp.m(901), '00000000-0000-0000-0000-000000000001', 'Tirar o lixo', van1,
       array[extract(dow from hoje)::int], hoje - 14 from _v;
insert into rotina_tarefa (id, empresa_id, nome, a_cada_dias, data_inicio)
select pg_temp.m(902), '00000000-0000-0000-0000-000000000001', 'Pretinho no pneu', 3, hoje - 6 from _v;

select throws_ok($$insert into rotina_tarefa (empresa_id, nome, dias_semana, a_cada_dias)
                   values ('00000000-0000-0000-0000-000000000001', 'x', array[1], 2)$$,
                 '23514', null, 'dias da semana ou a cada N dias, não os dois');

create function pg_temp.ocorre(t int, d int) returns boolean language sql as
  $$ select priv.rotina_ocorre(r, (select hoje from _v) + d) from rotina_tarefa r where id = pg_temp.m(t) $$;
select ok(pg_temp.ocorre(901, 0) and pg_temp.ocorre(901, -7) and not pg_temp.ocorre(901, -1), 'dia da semana: hoje e há 7 dias, ontem não');
select ok(not pg_temp.ocorre(901, -21), 'dia da semana: nada antes do início');
select ok(pg_temp.ocorre(902, -6) and pg_temp.ocorre(902, -3) and pg_temp.ocorre(902, 0) and not pg_temp.ocorre(902, -2),
          'a cada 3 dias a partir da data');
select ok(not pg_temp.ocorre(902, -9), 'a cada N dias: nada antes do início');

-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from rotina_tarefa), 2, 'Van 1 lê a tarefa dela e a de todas as vans');
select is(registrar_rotina(pg_temp.m(1), pg_temp.m(901), (select hoje from _v), true, (select quem from _v), null, now()),
          'aplicado', 'Fiz');
select is(registrar_rotina(pg_temp.m(1), pg_temp.m(901), (select hoje from _v), true, (select quem from _v), null, now()),
          'repetido', 'reenvio do mesmo id');
select is(registrar_rotina(pg_temp.m(2), pg_temp.m(901), (select hoje from _v), true, (select quem from _v), null, now()),
          'repetido', 'segundo "Fiz" da mesma ocorrência não duplica');
select throws_ok($$select registrar_rotina(pg_temp.m(3), pg_temp.m(901), (select hoje - 1 from _v), true, (select quem from _v), null, now())$$,
                 '22023', 'Esta tarefa não é deste dia', 'dia sem a tarefa');
select throws_ok($$select registrar_rotina(pg_temp.m(3), pg_temp.m(902), (select hoje + 3 from _v), true, (select quem from _v), null, now())$$,
                 '22023', 'Esta tarefa não é deste dia', 'ocorrência futura');
select throws_ok($$select registrar_rotina(pg_temp.m(3), pg_temp.m(902), (select hoje from _v), true, gen_random_uuid(), null, now())$$,
                 '22023', 'Escolha quem da equipe', 'pessoa que não é da empresa (resposta antiga na fila)');
select is(registrar_rotina(pg_temp.m(4), pg_temp.m(902), (select hoje - 3 from _v), false, (select quem from _v), ' Faltou o produto ', now()),
          'aplicado', 'Não fiz com comentário');
select throws_ok($$insert into rotina_registro (id, tarefa_id, van_id, data, feito, quem, hora_celular)
                   values (gen_random_uuid(), pg_temp.m(902), (select van1 from _v), (select hoje from _v), true, (select quem from _v), now())$$,
                 '42501', null, 'van não grava direto na tabela');

-- ================================================================ Van 2
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is((select count(*)::int from rotina_tarefa), 1, 'Van 2 lê só a tarefa de todas as vans');
select is((select count(*)::int from rotina_registro), 0, 'Van 2 não lê as respostas da Van 1');
select throws_ok($$select registrar_rotina(pg_temp.m(5), pg_temp.m(901), (select hoje from _v), true, (select quem from _v), null, now())$$,
                 '22023', 'Tarefa não encontrada', 'Van 2 não responde tarefa só da Van 1');
select throws_ok($$select registrar_rotina(pg_temp.m(4), pg_temp.m(902), (select hoje - 3 from _v), false, (select quem from _v), null, now())$$,
                 '22023', 'Tarefa não encontrada', 'id da Van 1 não vira "repetido" para a Van 2');

-- ================================================================ avisos
reset role;
select is((select texto from aviso where id = pg_temp.m(4) and tipo = 'rotina_nao_fiz'),
          format('Van 1 · Rotina não feita: Pretinho no pneu (%s, %s): Faltou o produto',
                 (select nome from prestador where id = (select quem from _v)), to_char((select hoje - 3 from _v), 'DD/MM')),
          '"Não fiz" cai no sino na hora');
-- Van 1 sem resposta: A há 7 dias e B há 6 dias (B há 3 dias teve "Não fiz")
select cmp_ok(priv.gerar_avisos_rotina('00000000-0000-0000-0000-000000000001'), '>=', 2, 'rodada gera os avisos "sem resposta"');
select is((select array_agg(data order by data) from aviso where tipo = 'rotina_sem_resposta' and van_id = (select van1 from _v)),
          (select array[hoje - 7, hoje - 6] from _v), 'Van 1: só as ocorrências passadas sem nenhuma resposta');
select is(priv.gerar_avisos_rotina('00000000-0000-0000-0000-000000000001'), 0, 'rodar de novo não duplica');

-- atrasada continua podendo ser feita; a resposta tardia tira o aviso "sem resposta" dela
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_rotina(pg_temp.m(6), pg_temp.m(902), (select hoje - 3 from _v), true, (select quem from _v), null, now()),
          'aplicado', 'atrasada com "Não fiz" ainda aceita o "Fiz"');
select is(registrar_rotina(pg_temp.m(7), pg_temp.m(902), (select hoje - 6 from _v), true, (select quem from _v), null, now()),
          'aplicado', 'resposta tardia pela fila');
reset role;
select is((select count(*)::int from aviso where tipo = 'rotina_sem_resposta' and van_id = (select van1 from _v)), 1,
          'o aviso "sem resposta" da ocorrência respondida sai do sino');

select * from finish();
rollback;
