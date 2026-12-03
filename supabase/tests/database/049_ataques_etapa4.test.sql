-- T62 · Etapa 4 pensando como atacante: fatura, pagamento, vales, semana de pagamento, mês fechado, caixa e ponto.
-- Quem ataca: van da empresa A, visitante sem login (anon), admin e van da empresa B, admin desativado e
-- celular perdido (sessão apagada). Complementa 010 (tabelas), 029/030 (etapa 3 e funções de priv) e 031–048.
-- Os todo() são brechas achadas aqui; viram tarefas no topo da fila (R44, R45, R46).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

-- ================================================================ auxiliares (somem no rollback)
create schema teste;
grant usage on schema teste to anon, authenticated;
create function teste.tentar(cmd text) returns text
language plpgsql as $$
begin
  execute cmd;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
-- SQLSTATE e mensagem (para comparar a resposta com id de outra empresa e com id inexistente)
create function teste.erro(cmd text) returns text
language plpgsql as $$
begin
  execute cmd;
  return 'ok';
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;
create function teste.afetadas(cmd text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute cmd;
  get diagnostics n = row_count;
  return n;
exception
  when insufficient_privilege then return 0;
  when others then return -1;
end $$;
create function teste.valor(cmd text) returns text
language plpgsql as $$
declare v text;
begin
  execute cmd into v;
  return v;
exception when others then
  return '!' || sqlstate;
end $$;
grant execute on all functions in schema teste to anon, authenticated;

-- ================================================================ cenário (dono do banco)
insert into empresa (id, nome) values ('00000000-0000-0000-0000-00000000000b', 'Empresa B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000004', 'adminb@teste.local'),
  ('a0000000-0000-0000-0000-000000000006', 'admininativo@teste.local'),
  ('a0000000-0000-0000-0000-000000000007', 'perdido@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
delete from auth.sessions where id = 'e0000000-0000-0000-0000-000000000007';  -- celular perdido

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp, '00000000-0000-0000-0000-00000000000b'::uuid as emp_b,
  (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
  (select id from prestador where nome = 'Larissa') as larissa, (select id from prestador where nome = 'Thaís') as thais,
  priv.semana_de(priv.hoje()) - 7 as semana_paga;
grant select on _v to anon, authenticated;

insert into usuario (id, empresa_id, login, nome, perfil, van_id, ativo)
select 'a0000000-0000-0000-0000-000000000001'::uuid, emp, 'admin', 'Carlos', 'admin'::perfil, null::uuid, true from _v union all
select 'a0000000-0000-0000-0000-000000000002', emp, 'VAN 01', 'Van 1', 'van', van1, true from _v union all
select 'a0000000-0000-0000-0000-000000000004', emp_b, 'admin', 'Admin B', 'admin', null, true from _v union all
select 'a0000000-0000-0000-0000-000000000006', emp, 'admin antigo', 'Ex-admin', 'admin', null, false from _v union all
select 'a0000000-0000-0000-0000-000000000007', emp, 'VAN 01 perdido', 'Celular perdido', 'van', van1, true from _v;

-- Empresa A: cliente com fatura de novembro e pagamento; novembro fechado
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente A', '09010000', 'plano' from _v;
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, principal_paga)
select emp, 'c1000000-0000-0000-0000-000000000001', 'Ana Pagadora', '+5511988887777', true, true from _v;
insert into fatura (id, empresa_id, cliente_id, mes, total, token)
select 'fa000000-0000-0000-0000-00000000000a', emp, 'c1000000-0000-0000-0000-000000000001', '2026-11-01', 120,
       repeat('ab', 32) from _v;
insert into pagamento (id, empresa_id, fatura_id, valor, data, origem)
select 'fb000000-0000-0000-0000-00000000000a', emp, 'fa000000-0000-0000-0000-00000000000a', 20, '2026-11-20', 'carlos' from _v;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em, fechado_por)
select emp, '2026-11-01', 'fechado', now(), 'a0000000-0000-0000-0000-000000000001' from _v;

-- Empresa A: vale da Larissa e semana passada dela paga
insert into vale (id, empresa_id, prestador_id, data, valor, origem, lancado_por)
select 'fc000000-0000-0000-0000-00000000000a', emp, larissa, priv.hoje(), 30, 'carlos', 'a0000000-0000-0000-0000-000000000001' from _v;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select emp, larissa, semana_paga, now(), 'a0000000-0000-0000-0000-000000000001', '{"total": 0}'::jsonb from _v;

-- Empresa A: caixa de hoje da Van 2 com um vale (id de movimento existente, para o oráculo B3)
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'cc000000-0000-0000-0000-00000000000a', emp, van2, priv.hoje(), 100 from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular)
select 'dd000000-0000-0000-0000-00000000000a', emp, 'cc000000-0000-0000-0000-00000000000a', 'vale', 10, thais, now() from _v;

-- ================================================================ van da empresa A
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(
  (select array_agg(teste.tentar(c) order by c) from unnest(array[
    $$select apagar_vale('fc000000-0000-0000-0000-00000000000a', 'x')$$,
    $$select definir_extra((select larissa from _v), priv.hoje(), 1, 'm')$$,
    $$select marcar_todos_pagos(priv.hoje() - 7)$$,
    $$select desmarcar_pago((select larissa from _v), (select semana_paga from _v), 'm')$$,
    $$select registrar_pagamento('fa000000-0000-0000-0000-00000000000a', 1)$$,
    $$select reabrir_mes('2026-11-01', 'm')$$]) c),
  array_fill('42501'::text, array[6]), 'van: vales, extra, pagar e desmarcar a semana, baixa e reabrir mês → 42501');

select is(teste.valor($$select saldo_caixa('cc000000-0000-0000-0000-00000000000a')::text$$), null,
  'van 1 não lê o saldo do caixa da Van 2');
select is(teste.afetadas($$update caixa_van set saldo_inicial = 9999 where id = 'cc000000-0000-0000-0000-00000000000a'$$), 0::bigint,
  'van 1 não muda o caixa da Van 2');
select is(teste.afetadas($$update movimento_caixa set valor = 1 where id = 'dd000000-0000-0000-0000-00000000000a'$$), 0::bigint,
  'van 1 não muda movimento da Van 2');
select is(teste.valor($$select count(*)::text from caixa_van where id = 'cc000000-0000-0000-0000-00000000000a'$$), '0',
  'van 1 não lê o caixa da Van 2');

select todo('B1 (R44): gatilho de prestador_valor responde "semana já paga" antes da RLS', 1);
select is(teste.tentar($$insert into prestador_valor (prestador_id, valor, vigencia_inicio)
                         values ((select larissa from _v), 1, (select semana_paga from _v) + 1)$$), '42501',
  'van: valor de prestador com semana paga → 42501 (sem dizer se a semana foi paga)');
select todo('B2 (R45): gatilhos de mês fechado respondem "mês fechado" antes da RLS', 1);
select is(teste.tentar($$insert into atendimento (empresa_id, data, van_id, cliente_id)
                         values ((select emp from _v), '2026-11-05', (select van1 from _v), 'c1000000-0000-0000-0000-000000000001')$$),
  '42501', 'van: atendimento em mês fechado → 42501 (sem dizer que o mês está fechado)');
reset role;

-- ================================================================ visitante sem login
set local role anon;
set local request.jwt.claims = '{}';
select is(
  (select array_agg(teste.tentar('select 1 from ' || t) order by t) from unnest(array[
    'fatura', 'pagamento', 'vale', 'semana_pagamento', 'caixa_van', 'movimento_caixa', 'ponto', 'mes_financeiro']) t),
  array_fill('42501'::text, array[8]), 'anon não lê fatura, pagamento, vale, semana, caixa, ponto nem mês');
select is(
  (select array_agg(teste.tentar(c) order by c) from unnest(array[
    $$select saldo_em_aberto('c1000000-0000-0000-0000-000000000001')$$,
    $$select registrar_vale(gen_random_uuid(), (select larissa from _v), 1, now())$$,
    $$select bater_ponto(gen_random_uuid(), (select larissa from _v), 'entrada', now())$$,
    $$select lancar_vale((select larissa from _v), priv.hoje(), 1)$$,
    $$select marcar_pago((select larissa from _v), priv.hoje())$$,
    $$select resumo_semana(priv.hoje())$$,
    $$select fechar_mes('2026-11-01')$$]) c),
  array_fill('42501'::text, array[7]), 'anon não executa as funções da etapa 4');
select is(
  (select array_agg(distinct fatura_publica(t)::text) from unnest(array[
    '', ' ', repeat('ab', 31) || 'a', repeat('ab', 32) || 'a', repeat('ab', 32) || E'\n', ' ' || repeat('ab', 32),
    left(repeat('ab', 32), 63) || '%', upper(repeat('ab', 32)), null]) t),
  array['{"encontrada": false}'], 'fatura_publica: token parecido, com espaço, curingas ou nulo → a mesma resposta vazia');
select ok(fatura_publica(repeat('ab', 32)) ->> 'encontrada' = 'true', 'fatura_publica com o token certo encontra');
select ok(fatura_publica(repeat('ab', 32))::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-'
          and fatura_publica(repeat('ab', 32))::text !~ '[0-9a-f]{64}'
          and fatura_publica(repeat('ab', 32))::text !~ '9888' and fatura_publica(repeat('ab', 32))::text !~ 'Pagadora',
  'fatura_publica não devolve ids, token, WhatsApp nem sobrenome do pagador');
reset role;

-- ================================================================ admin da empresa B (ids da A = ids que não existem)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000004","session_id":"e0000000-0000-0000-0000-000000000004"}';

select is(teste.erro($$select registrar_pagamento('fa000000-0000-0000-0000-00000000000a', 1)$$),
          teste.erro($$select registrar_pagamento(gen_random_uuid(), 1)$$), 'admin B: baixa em fatura da A = fatura inexistente');
select is(teste.erro($$select marcar_enviada('fa000000-0000-0000-0000-00000000000a', 120, 0)$$),
          teste.erro($$select marcar_enviada(gen_random_uuid(), 120, 0)$$), 'admin B: marcar enviada fatura da A = inexistente');
select is(teste.erro($$select estornar_pagamento('fb000000-0000-0000-0000-00000000000a', 'm')$$),
          teste.erro($$select estornar_pagamento(gen_random_uuid(), 'm')$$), 'admin B: estornar pagamento da A = inexistente');
select is(teste.valor($$select saldo_fatura('fa000000-0000-0000-0000-00000000000a')::text$$), null, 'admin B não lê saldo de fatura da A');
select is(teste.erro($$select lancar_vale((select larissa from _v), priv.hoje(), 1)$$),
          teste.erro($$select lancar_vale(gen_random_uuid(), priv.hoje(), 1)$$), 'admin B: vale para prestador da A = inexistente');
select is(teste.erro($$select apagar_vale('fc000000-0000-0000-0000-00000000000a', 'm')$$),
          teste.erro($$select apagar_vale(gen_random_uuid(), 'm')$$), 'admin B: apagar vale da A = inexistente');
select is(teste.erro($$select definir_extra((select larissa from _v), priv.hoje(), 5, 'm')$$),
          teste.erro($$select definir_extra(gen_random_uuid(), priv.hoje(), 5, 'm')$$), 'admin B: extra para prestador da A = inexistente');
select is(teste.erro($$select marcar_pago((select larissa from _v), (select semana_paga from _v))$$),
          teste.erro($$select marcar_pago(gen_random_uuid(), (select semana_paga from _v))$$), 'admin B: pagar prestador da A = inexistente');
select is(teste.erro($$select desmarcar_pago((select larissa from _v), (select semana_paga from _v), 'm')$$),
          teste.erro($$select desmarcar_pago(gen_random_uuid(), (select semana_paga from _v), 'm')$$),
  'admin B: desmarcar semana paga da A = semana não paga');
select is(teste.erro($$select reabrir_mes('2026-11-01', 'm')$$), '22023: O mês 11/2026 não está fechado',
  'admin B: reabrir novembro (fechado na A) = mês nunca fechado');
select is(jsonb_array_length(resumo_semana((select semana_paga from _v)) -> 'pessoas'), 0,
  'admin B: semana de pagamento sem ninguém da A');

select todo('B1 (R44): gatilho de prestador_valor responde "semana já paga" antes da RLS', 1);
select is(teste.tentar($$insert into prestador_valor (prestador_id, valor, vigencia_inicio)
                         values ((select larissa from _v), 1, (select semana_paga from _v) + 1)$$),
          teste.tentar($$insert into prestador_valor (prestador_id, valor, vigencia_inicio)
                         values ((select thais from _v), 1, (select semana_paga from _v) + 1)$$),
  'admin B: valor em prestador da A com e sem semana paga → mesma resposta');
select todo('B2 (R45): gatilhos de mês fechado respondem "mês fechado" antes da RLS', 1);
select is(teste.tentar($$insert into atendimento (empresa_id, data, van_id, cliente_id)
                         values ((select emp from _v), '2026-11-05', gen_random_uuid(), gen_random_uuid())$$),
          teste.tentar($$insert into atendimento (empresa_id, data, van_id, cliente_id)
                         values ((select emp from _v), '2026-10-05', gen_random_uuid(), gen_random_uuid())$$),
  'admin B: atendimento na A em mês fechado e aberto → mesma resposta');
reset role;

-- ================================================================ admin desativado e celular perdido
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000006","session_id":"e0000000-0000-0000-0000-000000000006"}';
select is(
  (select array_agg(teste.tentar(c) order by c) from unnest(array[
    $$select resumo_semana(priv.hoje())$$,
    $$select marcar_todos_pagos(priv.hoje() - 7)$$,
    $$select lancar_vale((select larissa from _v), priv.hoje(), 1)$$,
    $$select registrar_pagamento('fa000000-0000-0000-0000-00000000000a', 1)$$,
    $$select reabrir_mes('2026-11-01', 'm')$$]) c),
  array_fill('42501'::text, array[5]), 'admin desativado não executa as funções da etapa 4');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000007","session_id":"e0000000-0000-0000-0000-000000000007"}';
select is(teste.valor($$select saldo_em_aberto('c1000000-0000-0000-0000-000000000001')::text$$), null,
  'celular perdido não lê saldo em aberto');
select is(teste.tentar($$select abrir_caixa(10)$$), '42501', 'celular perdido não abre caixa');
select todo('B3 (R46): movimento_repetido responde antes de conferir a sessão e a van', 1);
select is(teste.tentar($$select registrar_vale('dd000000-0000-0000-0000-00000000000a', (select thais from _v), 10, now())$$), '42501',
  'celular perdido: id de movimento existente → 42501 (sem confirmar que existe)');
reset role;

-- ================================================================ nada da empresa A mudou
select is((select count(*)::int from vale where apagado_em is null and id = 'fc000000-0000-0000-0000-00000000000a'), 1, 'vale da A continua valendo');
select is((select count(*)::int from pagamento where fatura_id = 'fa000000-0000-0000-0000-00000000000a' and estornado_em is null), 1,
  'pagamento da A intacto e sem pagamento novo');
select ok((select pago_em is not null from semana_pagamento s, _v where s.prestador_id = _v.larissa and s.semana = _v.semana_paga)
          and (select situacao::text = 'fechado' from mes_financeiro where empresa_id = (select emp from _v) and mes = '2026-11-01')
          and not exists (select 1 from semana_pagamento s, _v where s.prestador_id = _v.larissa and s.semana <> _v.semana_paga),
  'semana paga, mês fechado e extras da A como estavam');

select * from finish();
rollback;
