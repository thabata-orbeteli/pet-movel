-- T56 · Semana de pagamento: diárias pela escala e valor vigente, horas do ponto, comissões, extra, vales;
-- domingo conta na semana seguinte; van não lê nem executa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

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

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from tipo_comissao where nome = 'Hidratação') as hidra;
grant select on _v to authenticated;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001'::uuid, emp, 'Aaa Banhista', 'banhista'::funcao_prestador, 'diaria'::forma_pagamento from _v union all
select 'f1000000-0000-0000-0000-000000000002', emp, 'Aab Tosador', 'tosador', 'hora' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000001'::uuid, 140, '2026-01-01'::date from _v union all
select emp, 'f1000000-0000-0000-0000-000000000001', 150, '2026-11-18' from _v union all
select emp, 'f1000000-0000-0000-0000-000000000002', 19.38, '2026-01-01' from _v;

-- diárias: domingo 15/11 (conta nesta semana), seg 30/11, qua 18/11 (valor novo), domingo 22/11 (semana seguinte)
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, d::date, van1, 'f1000000-0000-0000-0000-000000000001', 'banhista'
from _v, unnest(array['2026-11-15', '2026-11-16', '2026-11-18', '2026-11-22']) d;

-- ponto do tosador: ter sem almoço marcado (desconta 1 h), qui sem saída (pendente), sex com almoço
insert into ponto (empresa_id, prestador_id, data, entrada, saida_almoco, volta_almoco, saida)
select emp, 'f1000000-0000-0000-0000-000000000002'::uuid, '2026-11-17'::date, '2026-11-17 08:00-03'::timestamptz, null::timestamptz, null::timestamptz, '2026-11-17 17:00-03'::timestamptz from _v union all
select emp, 'f1000000-0000-0000-0000-000000000002', '2026-11-19', '2026-11-19 08:00-03', null, null, null from _v union all
select emp, 'f1000000-0000-0000-0000-000000000002', '2026-11-20', '2026-11-20 08:00-03', '2026-11-20 12:00-03', '2026-11-20 13:00-03', '2026-11-20 17:00-03' from _v;

-- comissões: 25 do tosador e uma pendente
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001'::uuid, emp, 'c1000000-0000-0000-0000-000000000001'::uuid, 'Rex', cao, 'P'::porte from _v union all
select 'be000000-0000-0000-0000-000000000002', emp, 'c1000000-0000-0000-0000-000000000001', 'Bob', cao, 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-11-17', van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, prestador_id, valor, pendente)
select emp, 'a1000000-0000-0000-0000-000000000001'::uuid, 'be000000-0000-0000-0000-000000000001'::uuid, hidra, 'f1000000-0000-0000-0000-000000000002'::uuid, 25, false from _v union all
select emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000002', hidra, null, 5, true from _v;

-- vale de 50 da banhista no caixa de 18/11; extra de 30
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'cc000000-0000-0000-0000-000000000001', emp, van1, '2026-11-18', 0 from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular)
select gen_random_uuid(), emp, 'cc000000-0000-0000-0000-000000000001', 'vale', 50, 'f1000000-0000-0000-0000-000000000001', '2026-11-18 15:00-03' from _v;
insert into semana_pagamento (empresa_id, prestador_id, semana, extra, motivo_extra)
select emp, 'f1000000-0000-0000-0000-000000000001', '2026-11-16', 30, 'Ficou até mais tarde' from _v;

-- troca de forma: diária de 100 até 17/11, hora de 20 a partir de 18/11 (cadastro hoje diz "hora")
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000003', emp, 'Aac Trocou', 'tosador', 'diaria' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000003', 100, '2026-01-01' from _v;
update prestador set forma_pagamento = 'hora' where id = 'f1000000-0000-0000-0000-000000000003';
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000003', 20, '2026-11-18' from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, d::date, (select id from van where nome = 'Van 2'), 'f1000000-0000-0000-0000-000000000003', 'tosador'
from _v, unnest(array['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19']) d;
insert into ponto (empresa_id, prestador_id, data, entrada, saida_almoco, volta_almoco, saida)
select emp, 'f1000000-0000-0000-0000-000000000003', '2026-11-18', '2026-11-18 08:00-03', '2026-11-18 12:00-03', '2026-11-18 13:00-03', '2026-11-18 17:00-03' from _v;
-- (19/11 na escala, horista, sem ponto: pendente)
-- diarista sem valor cadastrado
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000004', emp, 'Aad Sem Valor', 'motorista', 'diaria' from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-17', (select id from van where nome = 'Van 3'), 'f1000000-0000-0000-0000-000000000004', 'motorista' from _v;
-- falta corrigida pelo Carlos (sem horas): não fica pendente
insert into ponto (empresa_id, prestador_id, data, corrigido_em, corrigido_por, motivo_correcao)
select emp, 'f1000000-0000-0000-0000-000000000002', '2026-11-18', now(), 'a0000000-0000-0000-0000-000000000001', 'faltou' from _v;

create function pg_temp.pessoa(r jsonb, p_nome text) returns jsonb language sql as
  $$ select x from jsonb_array_elements(r -> 'pessoas') x where x ->> 'nome' = p_nome $$;

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select resumo_semana('2026-11-16')$$, '42501', null, 'van não executa resumo_semana');
select is((select count(*)::int from semana_pagamento), 0, 'van não lê semana_pagamento');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select resumo_semana('2026-11-18') as r;   -- qualquer dia da semana serve

select is((select r ->> 'semana' from _r), '2026-11-16', 'semana pela segunda-feira');
select is((select (r ->> 'de') || ' a ' || (r ->> 'ate') from _r), '2026-11-15 a 2026-11-21', 'do domingo anterior ao sábado');
select is((select (pg_temp.pessoa(r, 'Aaa Banhista') ->> 'diarias')::int from _r), 3, 'domingo trabalhado conta nesta semana; o de 22/11 não');
select is((select (pg_temp.pessoa(r, 'Aaa Banhista') ->> 'valor_diarias')::numeric from _r), 430::numeric, 'diária nova a partir de 18/11 (140 + 140 + 150)');
select is((select (pg_temp.pessoa(r, 'Aaa Banhista') ->> 'vales')::numeric from _r), 50::numeric, 'vale do caixa');
select is((select (pg_temp.pessoa(r, 'Aaa Banhista') ->> 'total')::numeric from _r), 410::numeric, 'diárias + extra − vales');
select is((select (pg_temp.pessoa(r, 'Aab Tosador') ->> 'minutos')::int from _r), 960, 'almoço esquecido desconta 1 h (8 h + 8 h)');
select is((select (pg_temp.pessoa(r, 'Aab Tosador') ->> 'valor_horas')::numeric from _r), 310.08::numeric, 'horas × valor da hora');
select ok((select (pg_temp.pessoa(r, 'Aab Tosador') ->> 'ponto_pendente')::boolean from _r), 'dia sem saída fica marcado');
select ok((select (x ->> 'ponto_pendente')::boolean and (x ->> 'valor_horas')::numeric = 0
           from _r, jsonb_array_elements(pg_temp.pessoa(r, 'Aab Tosador') -> 'dias') x where x ->> 'data' = '2026-11-19'),
          'e fora do total');
select is((select (pg_temp.pessoa(r, 'Aab Tosador') ->> 'comissoes')::numeric from _r), 25::numeric, 'comissão pela data do atendimento');
select is((select (pg_temp.pessoa(r, 'Aab Tosador') ->> 'total')::numeric from _r), 335.08::numeric, 'comissão pendente fora do total');
select is((select (r ->> 'comissoes_pendentes')::int from _r), 1, 'pendentes contadas à parte');

select is((select (pg_temp.pessoa(resumo_semana('2026-11-22'), 'Aaa Banhista') ->> 'valor_diarias')::numeric), 150::numeric,
          'domingo 22/11 entra na semana de 23/11');
select is((select jsonb_array_length(pg_temp.pessoa(r, 'Aaa Banhista') -> 'dias') from _r), 3, 'detalhe dia a dia (3 dias com diária)');

select is((select (pg_temp.pessoa(r, 'Aac Trocou') ->> 'valor_diarias')::numeric from _r), 200::numeric,
          'troca de forma: diárias até 17/11 pelo valor de diária');
select is((select (pg_temp.pessoa(r, 'Aac Trocou') ->> 'valor_horas')::numeric from _r), 160::numeric,
          'e horas a partir de 18/11 pelo valor da hora (8 h × 20)');
select ok((select (pg_temp.pessoa(r, 'Aac Trocou') ->> 'ponto_pendente')::boolean from _r), 'horista na escala sem ponto: pendente');
select ok((select (pg_temp.pessoa(r, 'Aad Sem Valor') ->> 'sem_valor')::boolean
           and (pg_temp.pessoa(r, 'Aad Sem Valor') ->> 'diarias')::int = 1 from _r), 'diária sem valor cadastrado: conta e marca sem valor');
select ok((select not (x ->> 'ponto_pendente')::boolean
           from _r, jsonb_array_elements(pg_temp.pessoa(r, 'Aab Tosador') -> 'dias') x where x ->> 'data' = '2026-11-18'),
          'falta corrigida pelo Carlos não fica pendente');

select * from finish();
rollback;
