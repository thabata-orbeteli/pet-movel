-- T25 · Etapa 3 pensando como atacante: valores, comissões, eventos, avisos e escala.
-- Quem ataca: van da empresa A (Van 1), outra van da A (Van 2), van que perdeu o atendimento (ex-van),
-- admin e van da empresa B, usuário desativado, celular perdido (sessão apagada), token forjado e visitante.
-- Complementa 010 (leitura e escrita direta nas tabelas) e 023–028 (regras de cada função).
-- As brechas achadas aqui (B1, B2) foram corrigidas na R29.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(52);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- ================================================================ auxiliares (somem no rollback)
create schema teste;
grant usage on schema teste to anon, authenticated;
-- Tenta um comando e devolve o SQLSTATE ('ok' se passou), sem abortar a transação
create function teste.tentar(cmd text) returns text
language plpgsql as $$
begin
  execute cmd;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
-- Tenta UPDATE/DELETE e devolve quantas linhas mudaram (0 se recusado por permissão; -1 em outro erro)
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
-- Executa uma consulta de um valor e devolve o resultado como texto ('!' + SQLSTATE se der erro)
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
-- Empresa A = a do seed. Empresa B = outra, com van, admin e dados próprios.
insert into empresa (id, nome) values ('00000000-0000-0000-0000-00000000000b', 'Empresa B');
-- datas relativas a hoje podem cair em domingo: a empresa B também trabalha todo dia aqui
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}' where id = '00000000-0000-0000-0000-00000000000b';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local'),
  ('a0000000-0000-0000-0000-000000000004', 'adminb@teste.local'),
  ('a0000000-0000-0000-0000-000000000005', 'vanb@teste.local'),
  ('a0000000-0000-0000-0000-000000000006', 'inativo@teste.local'),
  ('a0000000-0000-0000-0000-000000000007', 'perdido@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';

insert into van (id, empresa_id, nome) values ('f0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Van B');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp, '00000000-0000-0000-0000-00000000000b'::uuid as emp_b,
  (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
  'f0000000-0000-0000-0000-00000000000b'::uuid as van_b,
  (select id from especie where nome = 'Cão' and empresa_id = '00000000-0000-0000-0000-000000000001') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra,
  (select id from tipo_comissao where nome = 'Hidratação') as t_hidra,
  (select id from prestador where nome = 'José Bispo') as bispo, (select id from prestador where nome = 'Larissa') as larissa,
  (select id from prestador where nome = 'Leonardo') as leo;
grant select on _v to authenticated;

insert into usuario (id, empresa_id, login, nome, perfil, van_id, ativo)
select 'a0000000-0000-0000-0000-000000000001'::uuid, emp, 'admin', 'Carlos', 'admin'::perfil, null::uuid, true from _v union all
select 'a0000000-0000-0000-0000-000000000002', emp, 'VAN 01', 'Van 1', 'van', van1, true from _v union all
select 'a0000000-0000-0000-0000-000000000003', emp, 'VAN 02', 'Van 2', 'van', van2, true from _v union all
select 'a0000000-0000-0000-0000-000000000004', emp_b, 'admin', 'Admin B', 'admin', null, true from _v union all
select 'a0000000-0000-0000-0000-000000000005', emp_b, 'VAN B', 'Van B', 'van', van_b, true from _v union all
select 'a0000000-0000-0000-0000-000000000006', emp, 'VAN 01 antigo', 'Ex-equipe', 'van', van1, false from _v union all
select 'a0000000-0000-0000-0000-000000000007', emp, 'VAN 01 perdido', 'Celular perdido', 'van', van1, true from _v;
-- celular perdido: a sessão foi apagada, o token ainda circula
delete from auth.sessions where id = 'e0000000-0000-0000-0000-000000000007';

-- Empresa A: preços, clientes, pets
insert into tabela_preco (id, empresa_id, nome, vigencia_inicio) select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001'::uuid, banho, cao, 'P'::porte, 50 from _v union all
select emp, '7a000000-0000-0000-0000-000000000001', hidra, cao, 'P', 20 from _v;

insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000', f::forma_cobranca
from _v, (values (1, 'Paga no dia', 'na_hora'), (2, 'Plano', 'plano'), (3, 'Da Van 2', 'na_hora')) x(n, nome, f);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, nome, cao, 'P'
from _v, (values (1, 1, 'Rex'), (2, 1, 'Bob'), (3, 2, 'Tom'), (4, 3, 'Zed')) x(n, c, nome);

-- Atendimentos da empresa A (n, cliente, dias a partir de hoje, van):
--   1 Van 1 hoje, paga no dia (a van vai finalizar)      2 Van 1 hoje, plano (alvo dos ataques)
--   3 Van 2 hoje, paga no dia, já finalizado com valor   4 Van 1 há 3 dias, paga no dia, finalizado com valor
--   5 Van 1 hoje, paga no dia (o Carlos passa para a Van 2 e ela finaliza)   6 Van 1 amanhã, paga no dia
--   7 Van 1 hoje, plano (o Carlos passa para a Van 2 e fica agendado)
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, created_at)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, priv.hoje() + d, case v when 1 then van1 else van2 end,
       ('c1000000-0000-0000-0000-00000000000' || c)::uuid, n, now() - interval '10 days'
from _v, (values (1, 1, 0, 1), (2, 2, 0, 1), (3, 3, 0, 2), (4, 1, -3, 1), (5, 3, 0, 1), (6, 1, 1, 1), (7, 2, 0, 1)) x(n, c, d, v);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid,
       ('be000000-0000-0000-0000-00000000000' || p)::uuid, banho
from _v, (values ('11', 1, 1), ('12', 1, 2), ('21', 2, 3), ('31', 3, 4), ('41', 4, 1), ('51', 5, 4), ('61', 6, 1), ('71', 7, 3)) x(i, a, p);
update atendimento set situacao = 'finalizado', hora_finalizado = now() - interval '1 hour'
 where id in ('a1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000004');
update atendimento_item set feito = true
 where atendimento_id in ('a1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000004');
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, i::uuid, 50, 50 from _v, (values ('17000000-0000-0000-0000-000000000031'), ('17000000-0000-0000-0000-000000000041')) x(i);
insert into comissao (id, empresa_id, atendimento_id, pet_id, tipo_comissao_id, valor, pendente)
select 'c0000000-0000-0000-0000-00000000000a', emp, 'a1000000-0000-0000-0000-000000000003', 'be000000-0000-0000-0000-000000000004', t_hidra, 5, true from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, priv.hoje(), van1, leo, 'motorista'::funcao_prestador from _v union all
select emp, priv.hoje(), van1, bispo, 'tosador' from _v;
-- um toque já gravado da Van 1 no atendimento 2 e um aviso aberto
insert into atendimento_evento (id, empresa_id, atendimento_id, tipo, hora_celular, resultado, van_id, usuario_id)
select 'ee000000-0000-0000-0000-00000000000a', emp, 'a1000000-0000-0000-0000-000000000002', 'no_local', now(), 'aplicado', van1,
       'a0000000-0000-0000-0000-000000000002' from _v;
insert into aviso (id, empresa_id, tipo, atendimento_id, texto)
select 'af000000-0000-0000-0000-00000000000a', emp, 'conflito', 'a1000000-0000-0000-0000-000000000002', 'Conferir A' from _v;

-- Empresa B: um atendimento finalizado de quem paga no dia, com valor, comissão, toque e aviso
insert into especie (id, empresa_id, nome) select 'e5000000-0000-0000-0000-00000000000b', emp_b, 'Cão' from _v;
insert into servico (id, empresa_id, nome) select '5e000000-0000-0000-0000-00000000000b', emp_b, 'Banho' from _v;
insert into tipo_comissao (id, empresa_id, nome, valor) select '7c000000-0000-0000-0000-00000000000b', emp_b, 'Extra B', 7 from _v;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'd0000000-0000-0000-0000-00000000000b', emp_b, 'Prestador B', 'tosador', 'diaria' from _v;
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select 'c1000000-0000-0000-0000-00000000000b', emp_b, 'Cliente B', '01001000', 'na_hora' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-00000000000b', emp_b, 'c1000000-0000-0000-0000-00000000000b', 'Pet B', 'e5000000-0000-0000-0000-00000000000b', 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado, created_at)
select 'a1000000-0000-0000-0000-00000000000b', emp_b, priv.hoje(), van_b, 'c1000000-0000-0000-0000-00000000000b', 'finalizado', now(), now() - interval '10 days' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-00000000000b', emp_b, 'a1000000-0000-0000-0000-00000000000b', 'be000000-0000-0000-0000-00000000000b',
       '5e000000-0000-0000-0000-00000000000b', true from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp_b, '17000000-0000-0000-0000-00000000000b', 77, 77 from _v;
insert into comissao (id, empresa_id, atendimento_id, pet_id, tipo_comissao_id, valor, pendente)
select 'c0000000-0000-0000-0000-00000000000b', emp_b, 'a1000000-0000-0000-0000-00000000000b', 'be000000-0000-0000-0000-00000000000b',
       '7c000000-0000-0000-0000-00000000000b', 7, true from _v;
insert into atendimento_evento (id, empresa_id, atendimento_id, tipo, hora_celular, resultado, van_id)
select 'ee000000-0000-0000-0000-00000000000b', emp_b, 'a1000000-0000-0000-0000-00000000000b', 'no_local', now(), 'aplicado', van_b from _v;
insert into aviso (id, empresa_id, tipo, atendimento_id, texto)
select 'af000000-0000-0000-0000-00000000000b', emp_b, 'conflito', 'a1000000-0000-0000-0000-00000000000b', 'Conferir B' from _v;

create function pg_temp.ev(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.at(n text) returns uuid language sql as
  $$ select ('a1000000-0000-0000-0000-00000000000' || n)::uuid $$;

-- ================================================================ catálogo
select is(
  (select array_agg(p.oid::regprocedure::text order by 1) from pg_proc p
    where p.oid in ('priv.gravar_valores(uuid)'::regprocedure, 'priv.gravar_comissoes(uuid)'::regprocedure,
                    'priv.marcar_a_caminho(uuid,timestamptz)'::regprocedure,
                    'priv.conflito_do_toque(public.atendimento,uuid,boolean,timestamptz)'::regprocedure)
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  null,
  'funções internas que gravam valor, comissão e "a caminho" não são executáveis pela API'
);
select is(
  (select array_agg(p.oid::regprocedure::text order by 1) from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'priv'::regnamespace) and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  null,
  'toda função security definer tem search_path fixo (ninguém troca a tabela por outra)'
);
select is(
  (select array_agg(c.relname || '.' || p.polname order by 1) from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.oid in ('public.atendimento_evento'::regclass, 'public.aviso'::regclass,
                    'public.atendimento_item_valor'::regclass, 'public.comissao'::regclass)
      and p.polname <> 'admin_tudo'),
  null,
  'eventos, avisos, valores e comissões só têm a política do admin'
);
select ok(not has_schema_privilege('anon', 'priv', 'usage'), 'visitante sem login não entra no schema priv');

-- ================================================================ Van 1 (empresa A)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(
  array[valor_a_receber(pg_temp.at('b')), valor_a_receber(pg_temp.at('3')), valor_a_receber(pg_temp.at('4')),
        valor_a_receber(gen_random_uuid())],
  array[null, null, null, null]::numeric[],
  'valor a receber: nada para outra empresa, outra van, dia fora da janela da van e atendimento que não existe'
);
select throws_ok($$select finalizar_atendimento(pg_temp.ev(1), pg_temp.at('1'), now(),
                     array['17000000-0000-0000-0000-000000000011', '17000000-0000-0000-0000-000000000021']::uuid[])$$,
                 '22023', 'Serviço não encontrado neste atendimento', 'van não marca serviço de outro atendimento');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(2), pg_temp.at('1'), now(),
                     array['17000000-0000-0000-0000-000000000011']::uuid[],
                     '[{"pet_id":"be000000-0000-0000-0000-000000000001","servico_id":"5e000000-0000-0000-0000-00000000000b"}]')$$,
                 '22023', 'Serviço a mais inválido: pet ou serviço não encontrado', 'serviço a mais com serviço de outra empresa falha');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(3), pg_temp.at('1'), now(),
                     array['17000000-0000-0000-0000-000000000011']::uuid[],
                     jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-00000000000b', 'servico_id', (select banho from _v))))$$,
                 '22023', 'Serviço a mais inválido: pet ou serviço não encontrado', 'serviço a mais com pet de outra empresa falha');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(4), pg_temp.at('1'), now(),
                     array['17000000-0000-0000-0000-000000000011']::uuid[], '[]',
                     array['be000000-0000-0000-0000-000000000003']::uuid[])$$,
                 '22023', 'O G só vale para pet atendido', 'G em pet que não é do atendimento falha');
select is(
  array[teste.valor($$select finalizar_atendimento(pg_temp.ev(5), pg_temp.at('1'), now(), '{}', '{"pet_id":"x"}')$$),
        teste.valor($$select finalizar_atendimento(pg_temp.ev(5), pg_temp.at('1'), now(), '{}', '["a"]')$$),
        teste.valor($$select finalizar_atendimento(pg_temp.ev(5), pg_temp.at('1'), now(), '{}',
                                                   '[{"pet_id":"1; drop table cliente","servico_id":null}]')$$)],
  array['!22023', '!22023', '!22023'],
  'serviços a mais malformados são recusados com erro de validação (nada de erro interno)'
);
select throws_ok($$select finalizar_atendimento(pg_temp.ev(6), pg_temp.at('b'), now(), array['17000000-0000-0000-0000-00000000000b']::uuid[])$$,
                 '22023', 'Atendimento não encontrado', 'van não finaliza atendimento de outra empresa');
select throws_ok($$select registrar_evento(pg_temp.ev(7), pg_temp.at('b'), 'avisar_carlos', now(), '{"motivo":"oi"}')$$,
                 '22023', 'Atendimento não encontrado', 'van não registra toque em atendimento de outra empresa');
select is(
  array[teste.valor($$select registrar_evento('ee000000-0000-0000-0000-00000000000b', pg_temp.at('b'), 'no_local', now())$$),
        teste.valor($$select registrar_evento('ee000000-0000-0000-0000-00000000000b', pg_temp.at('2'), 'iniciado', now())$$),
        teste.valor($$select finalizar_atendimento('ee000000-0000-0000-0000-00000000000b', pg_temp.at('b'), now())$$)],
  array['!22023', '!22023', '!22023'],
  'id de toque de outra empresa não vira "repetido" (nem com o atendimento dela, nem com o da van)'
);
select throws_ok($$select registrar_evento(pg_temp.ev(8), pg_temp.at('2'), 'avisar_carlos', now(),
                     jsonb_build_object('motivo', 'x', 'lixo', repeat('x', 3000)))$$,
                 '22023', 'Dados da ação grandes demais', 'toque com dados grandes demais é recusado');
select throws_ok($$select confirmar_escala(priv.hoje(), false, array['d0000000-0000-0000-0000-00000000000b']::uuid[])$$,
                 '22023', 'Pessoa não encontrada', 'van não põe pessoa de outra empresa no aviso de escala');
select is(
  teste.afetadas($$update atendimento set situacao = 'finalizado', hora_finalizado = now(), recado_equipe = 'x', conflito_conferir = false$$)
  + teste.afetadas($$update atendimento_item set feito = true, g = true$$)
  + teste.afetadas($$update escala set confirmado_em = now()$$)
  + teste.afetadas($$update aviso set resolvido_em = now(), resolvido_por = auth.uid()$$)
  + teste.afetadas($$delete from atendimento_evento$$)
  + teste.afetadas($$update comissao set valor = 999$$)
  + teste.afetadas($$update atendimento_item_valor set valor = 0$$),
  0::bigint, 'van não finaliza, marca G, confirma escala, resolve aviso nem mexe em valor por fora das funções'
);
select is((select count(*)::int from priv.paradas(priv.hoje(), (select van2 from _v))), 0,
          'van não descobre as paradas de outra van');
select is(finalizar_atendimento(pg_temp.ev(9), pg_temp.at('6'), now(), array['17000000-0000-0000-0000-000000000061']::uuid[]),
          'conflito', 'finalizar o atendimento de amanhã não aplica (só evento e aviso)');
select is(valor_a_receber(pg_temp.at('6')), null, 'e não mostra valor nenhum');
select is(finalizar_atendimento(pg_temp.ev(10), pg_temp.at('1'), now(), array['17000000-0000-0000-0000-000000000011']::uuid[]),
          'aplicado', 'controle: a van finaliza o próprio atendimento');
select is(valor_a_receber(pg_temp.at('1')), 50.00, 'controle: e vê só o total de quem paga no dia');
select is(
  (select count(*)::int from atendimento_item_valor) + (select count(*)::int from comissao)
  + (select count(*)::int from atendimento_evento) + (select count(*)::int from aviso)
  + (select count(*)::int from log_alteracao),
  0, 'depois de finalizar, a van continua sem ler valores, comissões, eventos, avisos e log (mesmo os que ela causou)'
);

reset role;
select ok(
  (select situacao = 'agendado' and hora_finalizado is null and conflito_conferir from atendimento where id = pg_temp.at('6'))
  and not exists (select 1 from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000061')
  and (select feito is null from atendimento_item where id = '17000000-0000-0000-0000-000000000021')
  and (select count(*) = 1 from atendimento_evento where atendimento_id = pg_temp.at('b'))
  and not exists (select 1 from aviso where tipo = 'escala_diferente'),
  'os ataques da Van 1 não deixaram rastro: amanhã segue agendado e sem valor, nada na outra empresa, nenhum aviso de escala'
);

-- ================================================================ Van 2 (mesma empresa, outra van)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select throws_ok($$select registrar_evento(pg_temp.ev(20), pg_temp.at('2'), 'avisar_carlos', now(), '{"motivo":"trote"}')$$,
                 '22023', 'Atendimento não encontrado', 'outra van não manda "Avisar o Carlos" no atendimento alheio');
-- Corrigida na R29 (era brecha pequena): o "repetido" responde antes de conferir a van; quem souber o id de um toque de outra van
-- confirma que ele existe. O id é um uuid sorteado no celular, então na prática não dá para adivinhar.
select throws_ok($$select registrar_evento('ee000000-0000-0000-0000-00000000000a', pg_temp.at('2'), 'no_local', now())$$,
                 '22023', 'Atendimento não encontrado', 'id de toque de outra van não vira "repetido"');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(10), pg_temp.at('1'), now())$$,
                 '22023', 'Atendimento não encontrado', 'id de finalização de outra van não vira "repetido"');

-- ================================================================ ex-van (o Carlos passou o atendimento para a Van 2)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select mover_atendimento(pg_temp.at('5'), (select van2 from _v), 1);
select mover_atendimento(pg_temp.at('7'), (select van2 from _v), 1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(finalizar_atendimento(pg_temp.ev(21), pg_temp.at('5'), now(), array['17000000-0000-0000-0000-000000000051']::uuid[]),
          'aplicado', 'controle: a Van 2 finaliza o que recebeu');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(finalizar_atendimento(pg_temp.ev(22), pg_temp.at('7'), now() - interval '5 minutes',
            array['17000000-0000-0000-0000-000000000071']::uuid[], '[]', '{}', 'recado da ex-van'),
          'conflito', 'ex-van com toque de antes da troca: fica guardado como conflito');
select is(valor_a_receber(pg_temp.at('5')), null, 'ex-van não vê o valor a receber do atendimento que saiu dela');
-- a mesma tentativa no atendimento que a Van 2 já finalizou
select finalizar_atendimento(pg_temp.ev(23), pg_temp.at('5'), now() - interval '5 minutes',
         array['17000000-0000-0000-0000-000000000051']::uuid[], '[]', '{}', 'recado da ex-van');
reset role;
select ok(
  (select situacao = 'agendado' and recado_equipe is null and conflito_conferir and van_id = (select van2 from _v)
     from atendimento where id = pg_temp.at('7'))
  and not exists (select 1 from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000071')
  and (select count(*) = 1 from aviso where atendimento_id = pg_temp.at('7') and tipo = 'conflito'),
  'ex-van não finaliza nem deixa recado no atendimento que agora é de outra van; o Carlos recebe o aviso'
);
-- Corrigida na R29 (era brecha): em atendimento já finalizado pela outra van, a finalização antiga da ex-van grava o recado
-- (se estava vazio) e, com a mesma lista de serviços, volta "repetido" sem aviso para o Carlos (contraria a D-031).
select is((select recado_equipe from atendimento where id = pg_temp.at('5')), null,
          'ex-van não grava recado em atendimento finalizado por outra van');
select ok((select conflito_conferir from atendimento where id = pg_temp.at('5'))
          and exists (select 1 from aviso where atendimento_id = pg_temp.at('5') and tipo = 'conflito'),
          'e a tentativa vira aviso para o Carlos');

-- ================================================================ admin da empresa B
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000004","session_id":"e0000000-0000-0000-0000-000000000004"}';
select is(
  array[teste.valor($$select registrar_evento(pg_temp.ev(30), pg_temp.at('2'), 'no_local', now())$$),
        teste.valor($$select registrar_evento('ee000000-0000-0000-0000-00000000000a', pg_temp.at('2'), 'no_local', now())$$),
        teste.valor($$select finalizar_atendimento(pg_temp.ev(31), pg_temp.at('2'), now(), array['17000000-0000-0000-0000-000000000021']::uuid[])$$)],
  array['!22023', '!22023', '!22023'],
  'admin de outra empresa não registra toque nem finaliza (e id existente não vira "repetido")'
);
select is(
  array[teste.valor($$select ajustar_valor_item('17000000-0000-0000-0000-000000000031', 1, 'ataque')$$),
        teste.valor($$select definir_comissao('c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000b', 999)$$),
        teste.valor($$select definir_comissao('c0000000-0000-0000-0000-00000000000b', (select bispo from _v), 1)$$)],
  array['!22023', '!22023', '!22023'],
  'admin de outra empresa não ajusta valor nem comissão da A, nem paga comissão dele a prestador da A'
);
select is(
  array[teste.valor($$select cancelar_atendimento(pg_temp.at('2'))$$),
        teste.valor($$select reativar_atendimento(pg_temp.at('2'))$$),
        teste.valor($$select mover_atendimento(pg_temp.at('2'), (select van_b from _v), 1)$$)],
  array['!P0002', '!P0002', '!P0002'],
  'admin de outra empresa não cancela, reativa nem move atendimento da A'
);
select is(
  array[teste.valor($$select mover_atendimento(pg_temp.at('b'), (select van1 from _v), 1)$$),
        teste.valor($$select salvar_escala(priv.hoje(), (select van1 from _v), 'banho', 'd0000000-0000-0000-0000-00000000000b')$$),
        teste.valor($$select salvar_escala(priv.hoje(), (select van_b from _v), 'banho', (select larissa from _v))$$)],
  array['!22023', '!22023', '!22023'],
  'admin de outra empresa não põe atendimento nem pessoa dele em van da A, nem pessoa da A na van dele'
);
select is(valor_a_receber(pg_temp.at('3')), null, 'admin de outra empresa não vê valor a receber da A');
select is(
  teste.afetadas($$update comissao set valor = 0 where id = 'c0000000-0000-0000-0000-00000000000a'$$)
  + teste.afetadas($$update atendimento_item_valor set valor = 0 where valor = 50$$)
  + teste.afetadas($$delete from aviso where id = 'af000000-0000-0000-0000-00000000000a'$$)
  + teste.afetadas($$delete from atendimento_evento where id = 'ee000000-0000-0000-0000-00000000000a'$$),
  0::bigint, 'admin de outra empresa não altera valor e comissão nem apaga aviso e evento da A'
);
select is(
  array[teste.tentar($$insert into aviso (empresa_id, tipo, texto) values ('00000000-0000-0000-0000-000000000001', 'conflito', 'trote')$$),
        teste.tentar($$insert into atendimento_evento (id, atendimento_id, tipo, hora_celular, resultado)
                       values (gen_random_uuid(), 'a1000000-0000-0000-0000-000000000002', 'no_local', now(), 'aplicado')$$),
        teste.tentar($$insert into comissao (atendimento_id, pet_id, tipo_comissao_id, valor, pendente)
                       values ('a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-00000000000b',
                               '7c000000-0000-0000-0000-00000000000b', 1, true)$$),
        teste.tentar($$insert into atendimento_item_valor (atendimento_item_id, valor)
                       values ('17000000-0000-0000-0000-000000000021', 1)$$)],
  array['42501', '23503', '23503', '23503'],
  'admin de outra empresa não cria aviso na A nem pendura evento, comissão ou valor em atendimento da A'
);

-- ================================================================ van da empresa B
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000005","session_id":"e0000000-0000-0000-0000-000000000005"}';
select is(confirmar_escala(priv.hoje(), true, array[(select bispo from _v), (select leo from _v)]), 'mudou',
          'van de outra empresa mandando a escala da Van 1 não confirma nada');
select throws_ok($$select confirmar_escala(priv.hoje(), false, array[(select bispo from _v)])$$,
                 '22023', 'Pessoa não encontrada', 'van de outra empresa não cita pessoa da A');
select throws_ok($$select registrar_evento('ee000000-0000-0000-0000-00000000000a', pg_temp.at('b'), 'iniciado', now())$$,
                 '22023', 'Atendimento não encontrado', 'id de toque da A reusado na B é recusado (não sobrescreve nem responde "repetido")');

-- ================================================================ admin da empresa A
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(
  array[teste.valor($$select definir_comissao('c0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-00000000000b', 1)$$),
        teste.valor($$select definir_comissao('c0000000-0000-0000-0000-00000000000a', (select bispo from _v), -1)$$),
        teste.valor($$select ajustar_valor_item('17000000-0000-0000-0000-000000000031', -1, 'negativo')$$),
        teste.valor($$select ajustar_valor_item('17000000-0000-0000-0000-00000000000b', 1, 'da outra empresa')$$)],
  array['!22023', '!22023', '!22023', '!22023'],
  'admin não dá comissão a prestador de outra empresa, não grava valor negativo nem ajusta item de outra empresa'
);

-- ================================================================ usuário desativado (era da Van 1)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000006","session_id":"e0000000-0000-0000-0000-000000000006"}';
select is(
  array[teste.valor($$select registrar_evento(pg_temp.ev(40), pg_temp.at('2'), 'no_local', now())$$),
        teste.valor($$select finalizar_atendimento(pg_temp.ev(41), pg_temp.at('2'), now(), array['17000000-0000-0000-0000-000000000021']::uuid[])$$),
        teste.valor($$select confirmar_escala(priv.hoje(), true, '{}')$$),
        teste.valor($$select cancelar_atendimento(pg_temp.at('2'))$$),
        teste.valor($$select ajustar_valor_item('17000000-0000-0000-0000-000000000031', 1, 'x')$$),
        coalesce(teste.valor($$select valor_a_receber(pg_temp.at('1'))$$), 'nada')],
  array['!42501', '!42501', '!42501', '!42501', '!42501', 'nada'],
  'usuário desativado não registra, não finaliza, não confirma escala e não vê valor a receber'
);
select is(
  (select count(*)::int from atendimento) + (select count(*)::int from atendimento_item) + (select count(*)::int from escala)
  + (select count(*)::int from v_prestador_equipe) + (select count(*)::int from v_tipo_comissao_equipe)
  + (select count(*)::int from v_contato_equipe),
  0, 'usuário desativado não lê a lista do dia, a escala nem as views da equipe'
);

-- ================================================================ celular perdido (sessão apagada, token ainda circula)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000007","session_id":"e0000000-0000-0000-0000-000000000007"}';
select is(
  array[teste.valor($$select registrar_evento(pg_temp.ev(42), pg_temp.at('2'), 'no_local', now())$$),
        teste.valor($$select finalizar_atendimento(pg_temp.ev(43), pg_temp.at('2'), now(), array['17000000-0000-0000-0000-000000000021']::uuid[])$$),
        teste.valor($$select confirmar_escala(priv.hoje(), true, '{}')$$),
        coalesce(teste.valor($$select valor_a_receber(pg_temp.at('1'))$$), 'nada')],
  array['!42501', '!42501', '!42501', 'nada'],
  'sessão encerrada não registra, não finaliza, não confirma escala e não vê valor a receber'
);
select is(
  (select count(*)::int from atendimento) + (select count(*)::int from atendimento_item) + (select count(*)::int from escala)
  + (select count(*)::int from v_prestador_equipe) + (select count(*)::int from v_tipo_comissao_equipe)
  + (select count(*)::int from v_contato_equipe),
  0, 'sessão encerrada não lê a lista do dia, a escala nem as views da equipe'
);

-- ================================================================ token forjado
-- sub do admin com a sessão (válida) da van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(
  array[teste.valor($$select ajustar_valor_item('17000000-0000-0000-0000-000000000031', 1, 'x')$$),
        teste.valor($$select count(*) from comissao$$), teste.valor($$select count(*) from atendimento_item_valor$$),
        coalesce(teste.valor($$select valor_a_receber(pg_temp.at('3'))$$), 'nada')],
  array['!42501', '0', '0', 'nada'],
  'sub do admin com a sessão de outro usuário não vira admin'
);
-- a van enfeita o próprio token com "sou admin"
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002","role":"service_role","perfil":"admin","app_metadata":{"perfil":"admin","empresa_id":"00000000-0000-0000-0000-00000000000b"},"user_metadata":{"perfil":"admin"}}';
select is(
  array[teste.valor($$select definir_comissao('c0000000-0000-0000-0000-00000000000a', (select bispo from _v), 999)$$),
        teste.valor($$select count(*) from comissao$$), teste.valor($$select count(*) from aviso$$),
        coalesce(teste.valor($$select valor_a_receber(pg_temp.at('b'))$$), 'nada')],
  array['!42501', '0', '0', 'nada'],
  'perfil e empresa escritos no token não valem: quem manda é o cadastro do usuário'
);

-- ================================================================ visitante sem login
reset role;
set local role anon;
set local request.jwt.claims = '';
select is(
  (select array_agg(cmd order by cmd) from unnest(array[
     $$select public.registrar_evento(gen_random_uuid(), gen_random_uuid(), 'no_local', now())$$,
     $$select public.finalizar_atendimento(gen_random_uuid(), gen_random_uuid(), now())$$,
     $$select public.valor_a_receber(gen_random_uuid())$$,
     $$select public.confirmar_escala(current_date, true)$$,
     $$select public.salvar_escala(current_date, gen_random_uuid(), 'banho', null)$$,
     $$select public.ajustar_valor_item(gen_random_uuid(), 1, 'x')$$,
     $$select public.definir_comissao(gen_random_uuid(), gen_random_uuid(), 1)$$,
     $$select public.cancelar_atendimento(gen_random_uuid())$$,
     $$select public.reativar_atendimento(gen_random_uuid())$$,
     $$select public.mover_atendimento(gen_random_uuid(), gen_random_uuid(), 1)$$,
     $$select priv.is_admin()$$,
     $$select count(*) from public.atendimento_evento$$, $$select count(*) from public.aviso$$,
     $$select count(*) from public.atendimento_item_valor$$, $$select count(*) from public.comissao$$]) cmd
    where teste.tentar(cmd) <> '42501'),
  null,
  'visitante sem login não executa nenhuma função da etapa 3 nem lê eventos, avisos, valores e comissões'
);

-- ================================================================ depois de tudo
reset role;
select ok(
  (select valor = 50 and not ajustado from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000031')
  and (select valor = 77 and not ajustado from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-00000000000b')
  and (select valor = 5 and pendente from comissao where id = 'c0000000-0000-0000-0000-00000000000a')
  and (select valor = 7 and pendente from comissao where id = 'c0000000-0000-0000-0000-00000000000b'),
  'valores e comissões das duas empresas continuam como estavam'
);
select ok(
  (select situacao = 'agendado' and hora_no_local is null and alerta_motivo is null from atendimento where id = pg_temp.at('2'))
  and (select count(*) = 1 from atendimento_evento where atendimento_id = pg_temp.at('2'))
  and (select resolvido_em is null from aviso where id = 'af000000-0000-0000-0000-00000000000a')
  and (select count(*) = 1 from aviso where empresa_id = (select emp_b from _v))
  and not exists (select 1 from escala where confirmado_em is not null),
  'o atendimento atacado segue agendado, com o mesmo evento e aviso; nenhuma escala confirmada'
);

select * from finish();
rollback;
