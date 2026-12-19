-- T81 · Etapa 5 pensando como atacante: despesas, DAS, parcelas, reservas, resultado, fluxo de caixa, relatórios,
-- semana com G e trocar de van. Quem ataca: van da empresa A, visitante sem login (anon), admin da empresa B,
-- admin desativado e celular perdido (sessão apagada). Desenho: revisão independente (Fable), 04/12.
-- Brechas achadas aqui: B1 (van confirmava categoria só do mês pelo registrar_gasto) corrigida na R70;
-- B2 (admin B confirmava lançamento parcelado da A pelo salvar_lancamento do DAS) na R71 (migration 0077).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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

-- Empresa B: van, prestador e duas categorias só do mês (DAS e Contador)
insert into van (id, empresa_id, nome) select 'bb000000-0000-0000-0000-00000000000b', emp_b, 'Van B' from _v;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'bd000000-0000-0000-0000-00000000000b', emp_b, 'Pessoa B', 'banhista', 'diaria' from _v;
insert into categoria_gasto (id, empresa_id, nome, uso, codigo) select 'cb000000-0000-0000-0000-00000000000b', emp_b, 'DAS', 'mes', 'das' from _v;
insert into categoria_gasto (id, empresa_id, nome, uso) select 'cb000000-0000-0000-0000-00000000000c', emp_b, 'Contador', 'mes' from _v;

-- Empresa A: cliente com endereço e WhatsApp, prestador com Pix, atendimento finalizado, novembro fechado
insert into cliente (id, empresa_id, nome, cep, rua, numero)
select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente A', '09010999', 'Rua Secreta', '777' from _v;
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, principal_paga)
select emp, 'c1000000-0000-0000-0000-000000000001', 'Ana Pagadora', '+5511988887777', true, true from _v;
update prestador set whatsapp = '+5511977776666', chave_pix = 'pix-da-larissa', observacoes = 'obs privada'
where id = (select larissa from _v);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex',
       (select id from especie where nome = 'Cão'), 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_no_local, hora_iniciado, hora_finalizado, recado_equipe)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-11-05', van2, 'c1000000-0000-0000-0000-000000000001', 'finalizado',
       now(), now(), now(), 'recado reservado' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
select emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-05', van2, larissa, 'banhista' from _v;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em, fechado_por)
select emp, '2026-11-01', 'fechado', now(), 'a0000000-0000-0000-0000-000000000001' from _v;

create temporary table _c as select
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as cont_a,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and codigo = 'das') as das_a,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Produtos') as prod_a,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Vans › Combustível') as gas_a,
  null::uuid as l1, null::uuid as l2, null::uuid as r1;
grant select on _c to anon, authenticated;

-- Empresa A, pelo Carlos: lançamento, compra em 4 parcelas, faturamento de referência e reserva
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _l as select
  salvar_lancamento(null, '2026-12-02', '2026-12-01', (select cont_a from _c), 'Segredo', 300, 'todas') as l1,
  salvar_lancamento(null, '2026-12-02', '2026-12-01', (select prod_a from _c), 'Notebook', 400, 'uma',
                    array[(select van1 from _v)], null, 'despesa', 4) as l2,
  salvar_reserva(null, (select larissa from _v), 500, 100, '2026-12-01', true, array[(select van1 from _v)], array[100]) as r1;
select definir_faturamento_referencia('2026-12-01', (select van1 from _v), 1000);
reset role;
update _c set l1 = (select l1 from _l), l2 = (select l2 from _l), r1 = (select r1 from _l);

-- as funções públicas da etapa 5, chamadas com ids da A (para quem não pode, tudo é 42501)
create temporary table _f (c text);
insert into _f values
  ($$select salvar_lancamento(null, '2026-12-02', '2026-12-01', null, 'x', 1, 'todas', null, null, 'receita')$$),
  ($$select apagar_lancamento((select l1 from _c), 'm')$$),
  ($$select apagar_lancamento((select l2 from _c), 'm', true)$$),
  ($$select fluxo_caixa('2026-12-01')$$),
  ($$select definir_faturamento_referencia('2026-12-01', (select van1 from _v), 1)$$),
  ($$select saldo_reserva((select r1 from _c))$$),
  ($$select salvar_reserva(null, (select thais from _v), 0, 10, '2026-12-01', true, array[(select van1 from _v)], array[100])$$),
  ($$select garantir_reservas('2026-12-01')$$),
  ($$select usar_reserva((select r1 from _c), 1, '2026-12-03', 'x')$$),
  ($$select resultado_mes('2026-12-01')$$),
  ($$select relatorio_geral('2026-12-01')$$),
  ($$select relatorio_procedimentos('2026-12-01')$$),
  ($$select relatorio_clientes('2026-12-01')$$),
  ($$select relatorio_prestadores('2026-12-01')$$),
  ($$select mover_atendimento('a1000000-0000-0000-0000-000000000001', (select van1 from _v), 1)$$),
  ($$select resumo_semana(priv.hoje())$$),
  ($$select lancar_vale((select larissa from _v), priv.hoje(), 1, null, (select van1 from _v))$$),
  ($$select definir_extra((select larissa from _v), priv.hoje(), 1, 'm', (select van1 from _v))$$),
  ($$select salvar_lancamento(null, null, null, (select das_a from _c), null, null, null, null, null, null, 99)$$);
grant select on _f to anon, authenticated;
create function teste.todas() returns text[] language sql as
  $$ select array_agg(distinct teste.tentar(c)) from _f $$;
grant execute on function teste.todas() to anon, authenticated;

-- ================================================================ catálogo
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('salvar_lancamento', 'apagar_lancamento', 'fluxo_caixa',
             'definir_faturamento_referencia', 'saldo_reserva', 'salvar_reserva', 'garantir_reservas', 'usar_reserva',
             'resultado_mes', 'relatorio_geral', 'relatorio_procedimentos', 'relatorio_clientes', 'relatorio_prestadores',
             'mover_atendimento', 'lancar_vale', 'definir_extra') and has_function_privilege('anon', p.oid, 'execute')), 0,
  'anon não executa nenhuma função pública da etapa 5');
select is((select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('salvar_lancamento', 'apagar_lancamento', 'mover_atendimento',
             'lancar_vale', 'definir_extra')),
          array['apagar_lancamento', 'definir_extra', 'lancar_vale', 'mover_atendimento', 'salvar_lancamento'],
  'uma só versão de cada função (versão antiga sobrando pularia DAS e parcelas)');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'priv' and p.proname in ('faturamento_van', 'ganho_van', 'partes_ganho', 'visitas_van', 'numeros_mes', 'dividir_igual', 'pesos_das', 'dividir_por_peso', 'salvar_lancamento_um',
             'salvar_lancamento_parcelas', 'saldo_reserva', 'garantir_reservas_mes', 'van_do_dia', 'van_da_semana',
             'partes_dias', 'dias_semana', 'pessoa_semana', 'ultimo_sabado', 'pagamento_g')
             and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), 0,
  'nenhuma função interna da etapa 5 executável por anon ou authenticated');
select is((select count(*)::int from unnest(array['lancamento_financeiro', 'lancamento_rateio', 'reserva', 'reserva_van',
             'reserva_movimento', 'mes_financeiro_van', 'mes_financeiro', 'semana_pagamento']) t,
           unnest(array['insert', 'update', 'delete']) a
           where has_table_privilege('authenticated', 'public.' || t, a) or has_table_privilege('anon', 'public.' || t, a)), 0,
  'ninguém logado escreve direto nas tabelas do financeiro (só pelas funções)');

-- ================================================================ van da empresa A
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select array_agg(teste.valor('select count(*)::text from ' || t) order by t) from unnest(array[
            'lancamento_financeiro', 'lancamento_rateio', 'reserva', 'reserva_van', 'reserva_movimento', 'mes_financeiro_van',
            'semana_pagamento', 'aviso']) t),
          array_fill('0'::text, array[8]), 'van não lê lançamentos, rateio, reservas, faturamento de referência, semanas nem avisos');
select is(teste.valor($$select count(*)::text from categoria_gasto where uso = 'mes'$$), '0', 'van não vê categoria só do mês');
select is(teste.todas(), array['42501'], 'van: todas as funções da etapa 5 → 42501, antes de validar argumento');
select is((select array_agg(teste.tentar(c)) from unnest(array[
            $$select priv.numeros_mes((select emp from _v), '2026-12-01')$$,
            $$select priv.faturamento_van((select emp from _v), '2026-12-01')$$,
            $$select priv.saldo_reserva((select r1 from _c))$$,
            $$select priv.garantir_reservas_mes((select emp from _v), '2026-12-01')$$]) c),
          array_fill('42501'::text, array[4]), 'van não chama as funções internas');
select is((select array_agg(teste.tentar(c)) from unnest(array[
            $$insert into lancamento_financeiro (empresa_id, data, mes, valor, divisao, tipo) values ((select emp from _v), '2026-12-02', '2026-12-01', 1, 'todas', 'receita')$$,
            $$update lancamento_financeiro set valor = 1$$,
            $$delete from reserva_movimento$$,
            $$update mes_financeiro set situacao = 'aberto'$$,
            $$insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, congelado) values ((select emp from _v), (select larissa from _v), priv.semana_de(priv.hoje()), now(), '{"total":0}')$$]) c),
          array_fill('42501'::text, array[5]), 'van não escreve direto (nem dispara os gatilhos de fechar mês e congelar semana)');
select is(teste.afetadas($$update categoria_gasto set nome = 'x' where codigo = 'das'$$), 0::bigint, 'van não mexe na categoria fixa (sem resposta "é fixa")');
select is(teste.erro($$insert into categoria_gasto (empresa_id, nome) values ((select emp from _v), 'Contador')$$),
          teste.erro($$insert into categoria_gasto (empresa_id, nome) values ((select emp from _v), 'Nome novo')$$),
  'nome de categoria só do mês não vaza pela unicidade');
select is(teste.erro($$select registrar_gasto(gen_random_uuid(), 5, (select cont_a from _c), now(), 'x')$$),
          teste.erro($$select registrar_gasto(gen_random_uuid(), 5, gen_random_uuid(), now(), 'x')$$),
  'R70: gasto com categoria só do mês = categoria inexistente (com foto inválida)');
select is(teste.erro($$select registrar_gasto(gen_random_uuid(), 5, (select das_a from _c), now())$$),
          '22023: Escolha a categoria do gasto', 'R70: o DAS não vale no caixa da van');
select is(teste.afetadas($$update atendimento set recado_problema = true where id = 'a1000000-0000-0000-0000-000000000001'$$), 0::bigint,
  'van não marca problema em atendimento de outra van em mês fechado (sem dizer "mês fechado")');
reset role;

-- ================================================================ visitante sem login
set local role anon;
set local request.jwt.claims = '{}';
select is((select array_agg(distinct teste.tentar('select 1 from ' || t)) from unnest(array[
            'lancamento_financeiro', 'lancamento_rateio', 'reserva', 'reserva_van', 'reserva_movimento', 'mes_financeiro_van', 'categoria_gasto']) t),
          array['42501'], 'anon não lê nenhuma tabela da etapa 5');
select is(teste.todas(), array['42501'], 'anon não executa nenhuma função da etapa 5');
reset role;

-- ================================================================ admin da empresa B (ids da A = ids que não existem)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000004","session_id":"e0000000-0000-0000-0000-000000000004"}';
select is((select array_agg(teste.valor('select count(*)::text from ' || t) order by t) from unnest(array[
            'lancamento_financeiro', 'lancamento_rateio', 'reserva', 'reserva_van', 'reserva_movimento', 'mes_financeiro_van']) t),
          array_fill('0'::text, array[6]), 'admin B não lê nada do financeiro da A');
select is((select array_agg(teste.erro(replace(c, '#', '(select l1 from _c)')) = teste.erro(replace(c, '#', 'gen_random_uuid()')))
           from unnest(array[
             $$select apagar_lancamento(#, 'm')$$,
             $$select salvar_lancamento(#, '2026-12-02', '2026-12-01', 'cb000000-0000-0000-0000-00000000000c', 'x', 1, 'todas')$$]) c),
          array[true, true], 'admin B: apagar e editar lançamento da A = inexistente');
select is(teste.erro($$select salvar_lancamento((select l2 from _c), '2026-12-02', '2026-12-01', 'cb000000-0000-0000-0000-00000000000b', 'x', 1, 'todas')$$),
          teste.erro($$select salvar_lancamento(gen_random_uuid(), '2026-12-02', '2026-12-01', 'cb000000-0000-0000-0000-00000000000b', 'x', 1, 'todas')$$),
  'R71: DAS da B com id de lançamento parcelado da A = id inexistente');
select is(teste.erro($$select usar_reserva((select r1 from _c), 1, '2026-12-03', 'x')$$),
          teste.erro($$select usar_reserva(gen_random_uuid(), 1, '2026-12-03', 'x')$$), 'admin B: usar reserva da A = inexistente');
select is(teste.erro($$select salvar_reserva((select r1 from _c), 'bd000000-0000-0000-0000-00000000000b', 0, 10, '2026-12-01', true, array['bb000000-0000-0000-0000-00000000000b'::uuid], array[100])$$),
          teste.erro($$select salvar_reserva(gen_random_uuid(), 'bd000000-0000-0000-0000-00000000000b', 0, 10, '2026-12-01', true, array['bb000000-0000-0000-0000-00000000000b'::uuid], array[100])$$),
  'admin B: editar reserva da A = inexistente');
select is(teste.erro($$select definir_faturamento_referencia('2026-12-01', (select van1 from _v), 1)$$),
          teste.erro($$select definir_faturamento_referencia('2026-12-01', gen_random_uuid(), 1)$$), 'admin B: van da A = inexistente');
select is(teste.erro($$select mover_atendimento('a1000000-0000-0000-0000-000000000001', 'bb000000-0000-0000-0000-00000000000b', 1, 'm')$$),
          teste.erro($$select mover_atendimento(gen_random_uuid(), 'bb000000-0000-0000-0000-00000000000b', 1, 'm')$$),
  'admin B: trocar de van atendimento da A = inexistente');
select is(teste.valor($$select saldo_reserva((select r1 from _c))::text$$), null, 'admin B não lê o saldo da reserva da A');
select is(teste.tentar($$select salvar_lancamento(null, '2026-11-02', '2026-11-01', 'cb000000-0000-0000-0000-00000000000c', 'x', 1, 'todas')$$),
          'ok', 'admin B lança em novembro: o mês fechado da A não vaza');
select ok((resultado_mes('2026-12-01')::text || relatorio_clientes('2026-11-01')::text || relatorio_prestadores('2026-11-01')::text
           || relatorio_procedimentos('2026-11-01')::text || relatorio_geral('2026-11-01')::text) !~ 'Van 1|Cliente A|Larissa|Banho',
  'admin B: resultado e relatórios sem nada da A');
reset role;

-- ================================================================ admin desativado e celular perdido
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000006","session_id":"e0000000-0000-0000-0000-000000000006"}';
select is(teste.todas() || (select array_agg(distinct teste.valor('select count(*)::text from ' || t))
                           from unnest(array['lancamento_financeiro', 'reserva', 'reserva_movimento', 'mes_financeiro_van']) t),
          array['42501', '0'], 'admin desativado: nenhuma função e nenhuma linha');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000007","session_id":"e0000000-0000-0000-0000-000000000007"}';
select is(teste.todas() || (select array_agg(distinct teste.valor('select count(*)::text from ' || t))
                           from unnest(array['lancamento_financeiro', 'reserva', 'reserva_movimento', 'mes_financeiro_van']) t),
          array['42501', '0'], 'celular perdido: nenhuma função e nenhuma linha');
reset role;

-- ================================================================ relatórios do Carlos: só o necessário
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select ok((relatorio_clientes('2026-11-01')::text || relatorio_prestadores('2026-11-01')::text
           || relatorio_procedimentos('2026-11-01')::text || relatorio_geral('2026-11-01')::text)
          !~ '5511988887777|5511977776666|Rua Secreta|09010999|pix-da-larissa|obs privada|recado reservado|Pagadora',
  'relatórios sem WhatsApp, endereço, Pix, observação, recado nem pagador');
reset role;

-- ================================================================ nada mudou
select ok((select count(*) = 5 and bool_and(apagado_em is null) from lancamento_financeiro where empresa_id = (select emp from _v))
          and (select valor from lancamento_financeiro where id = (select l1 from _c)) = 300
          and (select count(*) from reserva_movimento) = 0
          and (select faturamento_referencia from mes_financeiro_van where van_id = (select van1 from _v)) = 1000
          and (select situacao::text from mes_financeiro where empresa_id = (select emp from _v) and mes = '2026-11-01') = 'fechado'
          and (select van_id = (select van2 from _v) and not recado_problema from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
  'no fim, nada da A mudou');

select * from finish();
rollback;
