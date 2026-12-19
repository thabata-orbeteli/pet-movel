-- Fase de testes (U15): o administrador exclui cadastros e lançamentos, com tudo que depende deles, só com
-- empresa.modo_teste ligado; van e anon não executam; outra empresa intocada; encerrar desliga para sempre
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(53);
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
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001') as v1,
  (select id from van where nome = 'Van 2' and empresa_id = '00000000-0000-0000-0000-000000000001') as v2,
  (select id from especie where nome = 'Cão' and empresa_id = '00000000-0000-0000-0000-000000000001') as cao,
  (select id from servico where nome = 'Banho' and empresa_id = '00000000-0000-0000-0000-000000000001') as banho;
grant select on _v to authenticated;

-- lista branca: toda tabela do schema public entra, menos empresa, usuario e log_alteracao
select set_eq(
  $$select table_name::text from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'
    and table_name not in ('empresa', 'usuario', 'log_alteracao')$$,
  $$select tabela from priv.modo_teste_tipo$$,
  'toda tabela nova entra na lista branca da fase de testes (ou fica de fora de propósito)');
select is((select modo_teste from empresa where id = '00000000-0000-0000-0000-000000000001'), true, 'empresa começa em fase de testes');
-- fotos (U16): toda coluna "foto" do schema public está na lista das que a fase de testes tira do Storage
select set_eq(
  $$select table_name::text || '.' || column_name::text from information_schema.columns
    where table_schema = 'public' and (column_name like '%foto%' or column_name like '%arquivo%' or column_name like '%anexo%')$$,
  $$select tabela || '.' || coluna from priv.modo_teste_foto$$,
  'toda coluna de foto/arquivo entra na lista de fotos da fase de testes');

-- Cliente 1 com pet, contato, 2 atendimentos (um em mês fechado), fatura com pagamento, pedido e agenda fixa
insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'Cliente ' || n, '09010000' from _v, generate_series(1, 2) n;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 2) n;
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, agenda)
select emp, 'c1000000-0000-0000-0000-000000000001', 'Mãe', '+5511999990001', true, true from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d, v1, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, n, 'finalizado',
       (d + time '10:00') at time zone 'America/Sao_Paulo'
from _v, (values (1, 1, '2026-10-05'::date), (2, 1, '2026-11-05'), (3, 2, '2026-11-05')) x(n, c, d);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('11000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       ('be000000-0000-0000-0000-00000000000' || case when n = 3 then 2 else 1 end)::uuid, banho, true
from _v, generate_series(1, 3) n;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, ('11000000-0000-0000-0000-00000000000' || n)::uuid, 80, 80 from _v, generate_series(1, 3) n
on conflict (atendimento_item_id) do update set valor = excluded.valor;
insert into fatura (id, empresa_id, cliente_id, mes, total)
select 'fa000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', '2026-11-01', 80 from _v;
insert into pagamento (empresa_id, fatura_id, valor, data, origem)
select emp, 'fa000000-0000-0000-0000-000000000001', 30, '2026-11-20', 'carlos' from _v;
insert into pedido_encaixe (empresa_id, cliente_id, pedido) select emp, 'c1000000-0000-0000-0000-000000000001', 'sexta' from _v;
insert into aviso (empresa_id, tipo, atendimento_id, texto)
select emp, 'conflito', 'a1000000-0000-0000-0000-000000000002', 'Conferir' from _v;
-- outubro fechado
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em) select emp, '2026-10-01', 'fechado', now() from _v;
-- caixa da Van 2 com um vale (o vale do caixa só sai pela fase de testes)
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001', emp, 'Angela', 'banhista', 'diaria' from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-05', v1, 'f1000000-0000-0000-0000-000000000001', 'banhista' from _v;
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'ca000000-0000-0000-0000-000000000001', emp, v2, '2026-11-05', 100 from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular)
select 'cb000000-0000-0000-0000-000000000001', emp, 'ca000000-0000-0000-0000-000000000001', 'vale', 20,
       'f1000000-0000-0000-0000-000000000001', now() from _v;
-- (o vale nasce junto com o movimento)
-- gasto com foto do cupom no mesmo caixa; foto fora da pasta da empresa não entra na lista (defesa)
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, hora_celular)
select 'cb000000-0000-0000-0000-0000000000f1', emp, 'ca000000-0000-0000-0000-000000000001', 'gasto', 10,
       (select id from categoria_gasto where empresa_id = emp and codigo is null limit 1), emp::text || '/' || v2::text || '/cupom1.jpg', now()
from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, hora_celular)
select 'cb000000-0000-0000-0000-0000000000f2', emp, 'ca000000-0000-0000-0000-000000000001', 'gasto', 5,
       (select id from categoria_gasto where empresa_id = emp and codigo is null limit 1), emp::text || '/' || v2::text || '/cupom2.jpg', now()
from _v;
-- multas: uma com foto, uma sem, uma com foto fora da pasta da empresa
insert into multa_van (id, empresa_id, van_id, data_hora, valor, vencimento, foto)
select ('3a000000-0000-0000-0000-00000000000' || n)::uuid, emp, v1, '2026-11-01 10:00-03', 100, '2026-12-20',
       case n when 1 then emp::text || '/multa1.jpg' when 3 then 'outra/multa3.jpg' end
from _v, generate_series(1, 3) n;

-- outra empresa, com um cliente
insert into empresa (id, nome) values ('00000000-0000-0000-0000-000000000002', 'Outra empresa');
insert into cliente (id, empresa_id, nome, cep)
values ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'Cliente da outra', '01001000');

-- anon e van não executam
select ok(not has_function_privilege('anon', 'public.excluir_registro(text, uuid)', 'execute'), 'anon não executa excluir_registro');
select ok(not has_function_privilege('anon', 'public.apagar_lancamentos(text, text[])', 'execute'), 'anon não executa apagar_lancamentos');
select ok(not has_function_privilege('anon', 'public.previa_exclusao(text, uuid)', 'execute'), 'anon não executa previa_exclusao');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select * from excluir_registro('cliente', 'c1000000-0000-0000-0000-000000000001')$$, '42501', null, 'van não exclui');
select throws_ok($$select * from previa_exclusao('cliente', 'c1000000-0000-0000-0000-000000000001')$$, '42501', null, 'van não vê a prévia');
select throws_ok($$select apagar_lancamentos('APAGAR')$$, '42501', null, 'van não apaga lançamentos');
select throws_ok($$select encerrar_modo_teste('ENCERRAR')$$, '42501', null, 'van não encerra a fase de testes');

-- administrador
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select ok((select count(*) from modo_teste_tipos() where tabela = 'prestador') = 1, 'tipos da lista suspensa');
select ok((select count(*) from modo_teste_registros('cliente') where descricao = 'Cliente 1') = 1, 'registros com descrição');

select set_eq(
  $$select tabela, quantidade from previa_exclusao('cliente', 'c1000000-0000-0000-0000-000000000001')$$,
  $$values ('cliente', 1), ('pet', 1), ('contato', 1), ('atendimento', 2), ('atendimento_item', 2),
           ('atendimento_item_valor', 2), ('fatura', 1), ('pagamento', 1), ('pedido_encaixe', 1)$$,
  'prévia conta o que vai junto (o aviso fica, sem o atendimento)');
select ok(exists (select 1 from cliente where id = 'c1000000-0000-0000-0000-000000000001'), 'prévia não apaga nada');

select throws_ok($$select * from excluir_registro('cliente', '20000000-0000-0000-0000-000000000002')$$, 'P0002', null,
  'cliente de outra empresa: não encontrado');
select throws_ok($$select * from excluir_registro('usuario', 'a0000000-0000-0000-0000-000000000002')$$, '22023', null,
  'usuário fora da lista branca');
select throws_like($$select * from excluir_registro('van', (select v1 from _v))$$, '%acesso(s) de login%',
  'van com acesso de login não sai');
select throws_like($$select * from excluir_registro('categoria_gasto', (select id from categoria_gasto where codigo = 'das'
                                                                        and empresa_id = '00000000-0000-0000-0000-000000000001'))$$,
  '%fixa%', 'categoria fixa continua protegida');

-- exclusão em cascata do cliente (com atendimento em mês fechado, fatura e pagamento)
select lives_ok($$select * from excluir_registro('cliente', 'c1000000-0000-0000-0000-000000000001')$$, 'exclui o cliente com tudo');
select is((select count(*)::int from cliente where id = 'c1000000-0000-0000-0000-000000000001'), 0, 'cliente apagado');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 0,
  'atendimentos apagados (inclusive do mês fechado)');
select is((select count(*)::int from fatura where id = 'fa000000-0000-0000-0000-000000000001'), 0, 'fatura e pagamento apagados');
select is((select atendimento_id from aviso where texto = 'Conferir'), null, 'aviso fica, sem o atendimento');
select ok(exists (select 1 from log_alteracao where tabela = 'cliente' and operacao = 'DELETE'
                  and registro_id = 'c1000000-0000-0000-0000-000000000001'), 'auditoria registra a exclusão');
select is(current_setting('pet.modo_teste_excluindo', true), 'off', 'a exceção das travas fecha no fim');

-- caixa com vale vai junto com o vale; a prévia e a exclusão devolvem as fotos dos cupons
select results_eq(
  $$select bucket, fotos from previa_exclusao('caixa_van', 'ca000000-0000-0000-0000-000000000001') where tabela = 'movimento_caixa'$$,
  $$select 'cupons'::text, array[(select emp::text || '/' || v2::text || '/cupom1.jpg' from _v),
                                 (select emp::text || '/' || v2::text || '/cupom2.jpg' from _v)]$$,
  'prévia do caixa traz as 2 fotos de cupom (bucket cupons)');
select is((select array_agg(coalesce(bucket, '-') || ':' || cardinality(fotos) order by tabela)
           from previa_exclusao('caixa_van', 'ca000000-0000-0000-0000-000000000001')),
          array['-:0', 'cupons:2', '-:0'], 'tipos sem foto vêm sem bucket e com lista vazia');
create temporary table _ex as select * from excluir_registro('caixa_van', 'ca000000-0000-0000-0000-000000000001');
select is((select cardinality(fotos) from _ex where tabela = 'movimento_caixa'), 2, 'caixa com vale sai e devolve as 2 fotos');
select is((select count(*)::int from vale where movimento_caixa_id = 'cb000000-0000-0000-0000-000000000001'), 0, 'vale do caixa foi junto');

-- ajuste de fatura excluído: a fatura e o saldo anterior do mês seguinte voltam (Cliente 2: novembro R$ 80)
reset role;
insert into fatura (id, empresa_id, cliente_id, mes, total)
select 'fa000000-0000-0000-0000-000000000002', emp, 'c1000000-0000-0000-0000-000000000002', '2026-11-01', 80 from _v;
insert into fatura (id, empresa_id, cliente_id, mes, total, saldo_anterior)
select 'fa000000-0000-0000-0000-000000000003', emp, 'c1000000-0000-0000-0000-000000000002', '2026-12-01', 0, 80 from _v;
-- vale do caixa para o caso 3
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial)
select 'ca000000-0000-0000-0000-000000000002', emp, v2, '2026-11-06', 100 from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular)
select 'cb000000-0000-0000-0000-000000000002', emp, 'ca000000-0000-0000-0000-000000000002', 'vale', 15,
       'f1000000-0000-0000-0000-000000000001', now() from _v;
set local role authenticated;
select lives_ok($$select ajustar_fatura('c1000000-0000-0000-0000-000000000002', '2026-11-01', 50, 'Ajuste de teste')$$,
  'ajuste lançado');
select is((select saldo_anterior from fatura where id = 'fa000000-0000-0000-0000-000000000003'), 130.00::numeric,
  'com o ajuste, dezembro traz 130');
select lives_ok($$select * from excluir_registro('fatura_ajuste', (select id from fatura_ajuste where motivo = 'Ajuste de teste'))$$,
  'exclui o ajuste');
select is((select (ajustes, total)::text from fatura where id = 'fa000000-0000-0000-0000-000000000002'), '(0.00,80.00)',
  'sem o ajuste, novembro volta a ajustes 0 e total 80');
select is((select saldo_anterior from fatura where id = 'fa000000-0000-0000-0000-000000000003'), 80.00::numeric,
  'sem o ajuste, dezembro volta a trazer 80');

-- fatura excluída: o saldo anterior do mês seguinte zera
select lives_ok($$select * from excluir_registro('fatura', 'fa000000-0000-0000-0000-000000000002')$$, 'exclui a fatura de novembro');
select is((select saldo_anterior from fatura where id = 'fa000000-0000-0000-0000-000000000003'), 0.00::numeric,
  'sem a fatura de novembro, dezembro não traz saldo');

-- vale do caixa: sai pelo movimento (o movimento não fica órfão); a prévia mostra os dois
select set_eq(
  $$select tabela, quantidade from previa_exclusao('vale', (select id from vale where movimento_caixa_id = 'cb000000-0000-0000-0000-000000000002'))$$,
  $$values ('movimento_caixa', 1), ('vale', 1)$$,
  'prévia do vale do caixa inclui o movimento');
select lives_ok($$select * from excluir_registro('vale', (select id from vale where movimento_caixa_id = 'cb000000-0000-0000-0000-000000000002'))$$,
  'exclui o vale do caixa');
select is((select count(*)::int from movimento_caixa where id = 'cb000000-0000-0000-0000-000000000002'), 0,
  'movimento de vale foi junto');

-- apagar todos os lançamentos: mantém os cadastros
select throws_ok($$select * from apagar_lancamentos('apaga')$$, '22023', null, 'pede APAGAR');
create temporary table _ap as select * from apagar_lancamentos('APAGAR');
select is((select bucket || ':' || array_to_string(fotos, ',') from _ap where tabela = 'multa_van'),
          'multas:00000000-0000-0000-0000-000000000001/multa1.jpg',
          'apagar lançamentos devolve a foto da multa (a de fora da pasta da empresa não)');
select is((select quantidade from _ap where tabela = 'multa_van'), 3, 'as 3 multas foram apagadas');
select ok((select sum(quantidade) from _ap) > 3 and not exists (select 1 from multa_van), 'apaga os lançamentos');
select ok(not exists (select 1 from atendimento where empresa_id = '00000000-0000-0000-0000-000000000001')
          and not exists (select 1 from escala where empresa_id = '00000000-0000-0000-0000-000000000001')
          and not exists (select 1 from aviso where empresa_id = '00000000-0000-0000-0000-000000000001')
          and exists (select 1 from cliente where id = 'c1000000-0000-0000-0000-000000000002')
          and exists (select 1 from prestador where id = 'f1000000-0000-0000-0000-000000000001'),
  'sem atendimentos, escala e avisos; cliente e prestador ficam');

-- Storage (U16): o administrador apaga fotos da própria empresa só na fase de testes; a van não apaga.
-- Só roda com o Storage (Supabase de verdade); sem o schema storage os testes são pulados (SQL dinâmico).
reset role;
create temporary table _st as select to_regclass('storage.objects') is not null as tem;
grant select on _st to authenticated;
do $$ begin
  if to_regclass('storage.objects') is not null then
    execute $i$insert into storage.objects (bucket_id, name) values
      ('cupons', '00000000-0000-0000-0000-000000000001/v/apagar.jpg'),
      ('multas', '00000000-0000-0000-0000-000000000001/apagar.jpg'),
      ('multas', '00000000-0000-0000-0000-000000000002/outra.jpg'),
      ('cupons', '00000000-0000-0000-0000-000000000001/v/depois.jpg')$i$;
  end if;
end $$;
-- apaga como o papel atual (a política decide); o Storage novo só deixa apagar direto com storage.allow_delete_query
-- (chamado em bloco "do": o texto devolvido não pode sair na saída do teste, onde "ok" confunde o TAP)
create function pg_temp.st_apagar(p_bucket text, p_nome text) returns text language plpgsql as $f$
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  execute 'delete from storage.objects where bucket_id = $1 and name = $2' using p_bucket, p_nome;
  return 'ok';
exception when others then return sqlstate || ' ' || sqlerrm;
end $f$;
create function pg_temp.st_existe(p_bucket text, p_nome text) returns boolean language plpgsql as $f$
declare v boolean;
begin
  execute 'select exists (select 1 from storage.objects where bucket_id = $1 and name = $2)' into v using p_bucket, p_nome;
  return v;
end $f$;
select case when not (select tem from _st) then skip('sem Storage neste banco', 1) else
  ok(exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
             and policyname = 'fase_testes_apaga_fotos' and cmd = 'DELETE'), 'política de exclusão das fotos na fase de testes') end;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
do $$ begin if to_regclass('storage.objects') is not null then perform pg_temp.st_apagar('cupons', '00000000-0000-0000-0000-000000000001/v/apagar.jpg'); end if; end $$;
reset role;
select case when not (select tem from _st) then skip('sem Storage neste banco', 1) else
  ok(pg_temp.st_existe('cupons', '00000000-0000-0000-0000-000000000001/v/apagar.jpg'), 'a van não apaga foto') end;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
do $$ begin if to_regclass('storage.objects') is not null then perform pg_temp.st_apagar('cupons', '00000000-0000-0000-0000-000000000001/v/apagar.jpg') || pg_temp.st_apagar('multas', '00000000-0000-0000-0000-000000000001/apagar.jpg')
  || pg_temp.st_apagar('multas', '00000000-0000-0000-0000-000000000002/outra.jpg'); end if; end $$;
reset role;
select case when not (select tem from _st) then skip('sem Storage neste banco', 1) else
  ok(not pg_temp.st_existe('cupons', '00000000-0000-0000-0000-000000000001/v/apagar.jpg')
     and not pg_temp.st_existe('multas', '00000000-0000-0000-0000-000000000001/apagar.jpg')
     and pg_temp.st_existe('multas', '00000000-0000-0000-0000-000000000002/outra.jpg'),
     'administrador apaga as fotos da própria empresa (cupom e multa), não as de outra') end;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- encerrar: não exclui mais nada e não volta
select lives_ok($$select encerrar_modo_teste('ENCERRAR')$$, 'encerra a fase de testes');
select throws_ok($$select * from excluir_registro('cliente', 'c1000000-0000-0000-0000-000000000002')$$, '22023', null,
  'fase encerrada: nada se exclui');

do $$ begin if to_regclass('storage.objects') is not null then perform pg_temp.st_apagar('cupons', '00000000-0000-0000-0000-000000000001/v/depois.jpg'); end if; end $$;
reset role;
select case when not (select tem from _st) then skip('sem Storage neste banco', 1) else
  ok(pg_temp.st_existe('cupons', '00000000-0000-0000-0000-000000000001/v/depois.jpg'), 'fase encerrada: foto não se apaga') end;
select throws_ok($$update empresa set modo_teste = true where id = '00000000-0000-0000-0000-000000000001'$$, '22023', null,
  'a fase de testes não volta');
-- fora da fase de testes, ligar o GUC não abre as travas
do $$ begin perform set_config('pet.modo_teste_excluindo', 'on', true); end $$;
select is(priv.mt_excluindo('00000000-0000-0000-0000-000000000001'), false, 'trava não abre sem modo_teste');
select is((select count(*)::int from cliente where empresa_id = '00000000-0000-0000-0000-000000000002'), 1, 'outra empresa intocada');

select * from finish();
rollback;
