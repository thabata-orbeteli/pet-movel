-- R36 · Movimento depois do fechamento do caixa fica gravado e marcado; reabrir só admin, com registro
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina,
  (select id from prestador where nome = 'Larissa') as larissa;
grant select on _v to authenticated;
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Márcia', '09010000', 'na_hora');

-- Márcia finalizada hoje na Van 1 com banho de R$ 60 (teto do recebimento, R54); Larissa na escala (vale, R54)
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
       'Max', (select id from especie where nome = 'Cão'), 'P';
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', priv.hoje(),
       (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000001', 'finalizado', now();
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
       'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
values ('00000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', 60, 60);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', priv.hoje(), (select id from van where nome = 'Van 1'), larissa, 'banhista' from _v;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.cx() returns uuid language sql as
  $$ select id from caixa_van where data = priv.hoje() $$;
grant execute on function pg_temp.cx() to authenticated;

-- R60: o caixa nasce com o que sobrou no anterior; aqui, um caixa fechado há 5 dias com R$ 100
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select '00000000-0000-0000-0000-000000000001', (select id from van where nome = 'Van 1'), priv.hoje() - 5, 100, now(),
       'a0000000-0000-0000-0000-000000000001', 100, 100, 0;

-- ================================================================ van abre e gasta; Carlos fecha
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select ok(abrir_caixa(100, now()) is not null, 'abre o caixa');
select is(registrar_gasto(pg_temp.m(1), 30, (select gasolina from _v), now()), 'aplicado', 'gasto antes do fechamento');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select lives_ok($$select fechar_caixa(pg_temp.cx(), 70, 30)$$, 'Carlos fecha com 70');

-- ================================================================ depois do fechamento
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_gasto(pg_temp.m(2), 15, (select gasolina from _v), now()), 'apos_fechamento', 'gasto depois do fechamento fica guardado');
select is(registrar_recebimento(pg_temp.m(3), 'c1000000-0000-0000-0000-000000000001', 60, 'avulso', now()),
          '{"resultado": "apos_fechamento"}'::jsonb, 'recebimento depois do fechamento fica guardado (sem valor esperado para a van)');
select is(registrar_vale(pg_temp.m(4), (select larissa from _v), 20, now()), 'apos_fechamento', 'vale depois do fechamento fica guardado');
select is(registrar_vale(pg_temp.m(4), (select larissa from _v), 20, now()), 'repetido', 'reenvio não duplica');
select throws_ok($$select registrar_gasto(pg_temp.m(9), 15, null, now())$$, '22023', 'Escolha a categoria do gasto',
                 'com o caixa fechado a validação continua');
select throws_ok($$select reabrir_caixa(pg_temp.cx(), 'quero')$$, '42501', null, 'van não reabre o caixa');

reset role;
select is((select count(*)::int from movimento_caixa where apos_fechamento), 3, 'os três ficam marcados "depois do fechamento"');
select is((select count(*)::int from movimento_caixa where not apos_fechamento), 1, 'o de antes não é marcado');
select is((select saldo_conferido from caixa_van where id = pg_temp.cx()), 70.00::numeric(10,2), 'saldo conferido não muda');
select is(saldo_caixa(pg_temp.cx()), 70::numeric, 'saldo do caixa não conta os de depois do fechamento');
select is((select count(*)::int from aviso where tipo = 'caixa_fechado'), 3, 'um aviso por movimento');
select ok((select bool_and(texto like '%depois do fechamento%') from aviso where tipo = 'caixa_fechado')
          and exists (select 1 from aviso where tipo = 'caixa_fechado' and texto like '%recebimento de Márcia de R$ 60,00%'),
          'aviso diz o que foi, o cliente e o valor');

-- ================================================================ Carlos reabre
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select reabrir_caixa(pg_temp.cx(), '  ')$$, '22023', 'Diga o motivo', 'reabrir sem motivo é recusado');
select lives_ok($$select reabrir_caixa(pg_temp.cx(), 'vale chegou depois')$$, 'Carlos reabre com motivo');
select is((select row(fechado_em is null, reaberto_por, motivo_reabertura)::text from caixa_van where id = pg_temp.cx()),
          row(true, 'a0000000-0000-0000-0000-000000000001'::uuid, 'vale chegou depois')::text, 'reabrir registra quem e por quê');
select is((select count(*)::int from movimento_caixa where apos_fechamento), 0, 'reaberto: os movimentos passam a contar');
select is(saldo_caixa(pg_temp.cx()), 95::numeric, 'saldo: 100 − 30 − 15 + 60 − 20');
select throws_ok($$select reabrir_caixa(pg_temp.cx(), 'de novo')$$, '22023', 'O caixa não está fechado', 'caixa aberto não reabre');
select lives_ok($$select fechar_caixa(pg_temp.cx(), null, 0)$$, 'Carlos fecha de novo, sem contar o dinheiro (D-044)');
select is((select saldo_conferido from caixa_van where id = pg_temp.cx()), 95.00::numeric(10,2),
          'sem o contado, fica o saldo calculado pelo banco');
select is((select saldo_calculado from caixa_van where id = pg_temp.cx()), 95.00::numeric(10,2),
          'o novo fechamento conta os movimentos que estavam depois do fechamento');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from movimento_caixa), 4, 'a van lê os próprios movimentos, inclusive os de depois do fechamento');
reset role;
select ok(exists (select 1 from log_alteracao where tabela = 'caixa_van' and operacao = 'UPDATE' and campo = 'motivo_reabertura'
                  and valor_novo #>> '{}' = 'vale chegou depois'), 'reabertura fica na auditoria');

select * from finish();
rollback;
