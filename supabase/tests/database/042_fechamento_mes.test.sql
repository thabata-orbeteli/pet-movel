-- T45 · Fechamento do mês: pendência impede, mês fechado trava atendimento/serviço/valor, reabrir com registro
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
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
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;
-- novembro: um finalizado (100) e um agendado esquecido
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000011', emp, '2026-11-10', van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000011', emp, 'a1000000-0000-0000-0000-000000000011', 'be000000-0000-0000-0000-000000000001', banho, true from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, '17000000-0000-0000-0000-000000000011', 100, 100 from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000012', emp, '2026-11-20', van1, 'c1000000-0000-0000-0000-000000000001' from _v;
-- R79: o agendado tem um banho de R$ 50 pela tabela de preços (previsto) e um serviço sem preço
insert into tabela_preco (id, empresa_id, nome, vigencia_inicio) select 'd0000000-0000-0000-0000-000000000001', emp, 'Tabela', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, 'd0000000-0000-0000-0000-000000000001', banho, cao, 'P', 50 from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'a1000000-0000-0000-0000-000000000012', 'be000000-0000-0000-0000-000000000001', s from _v,
       unnest(array[banho, (select id from servico where nome = 'Trimming')]) s;

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select fechar_mes('2026-11-01')$$, '42501', null, 'van não fecha o mês');
select throws_ok($$select resumo_fechamento('2026-11-01')$$, '42501', null, 'van não lê o resumo');
select throws_ok($$select reabrir_mes('2026-11-01', 'x')$$, '42501', null, 'van não reabre');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(jsonb_array_length(resumo_fechamento('2026-11-01') -> 'pendentes'), 1, 'resumo: o agendado aparece como pendência');
select is((resumo_fechamento('2026-11-01') -> 'pendentes' -> 0 ->> 'cliente'), 'Cliente X', 'pendência com o nome do cliente');
select is(((resumo_fechamento('2026-11-01') -> 'pendentes' -> 0) - array['id', 'data', 'situacao', 'cliente', 'van']),
          '{"previsto": 50, "previsto_sem_preco": 1}'::jsonb, 'R79: pendência com o valor previsto e quantos serviços sem preço');
select is((resumo_fechamento('2026-11-01') ->> 'previsto_pendentes')::numeric, 50::numeric, 'R79: soma do previsto das pendências');
select throws_like($$select fechar_mes('2026-11-01')$$, 'Não dá para fechar 11/2026: 1 atendimento agendado ou em andamento%',
                   'fechar com agendado falha em português');
select throws_ok($$select fechar_mes((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date)$$, '22023', null,
                 'mês que ainda não terminou não fecha');
select throws_ok($$update mes_financeiro set situacao = 'fechado', fechado_em = now()$$, '42501', null,
                 'fechar à mão (sem a função) não pode');

reset role;
update atendimento set situacao = 'cancelado' where id = 'a1000000-0000-0000-0000-000000000012';
set local role authenticated;
select lives_ok($$select fechar_mes('2026-11-01')$$, 'sem pendência fecha');
select ok((resumo_fechamento('2026-11-01') ->> 'fechado')::boolean, 'resumo: fechado');
select is((resumo_fechamento('2026-11-01') ->> 'a_cobrar')::numeric, 100::numeric, 'resumo: a cobrar 100 (faturas geradas ao fechar)');
select is((resumo_fechamento('2026-11-01') -> 'por_situacao' ->> 'pronta')::int, 1, 'resumo: faturas por situação');
select throws_ok($$select fechar_mes('2026-11-01')$$, '22023', 'O mês 11/2026 já está fechado', 'fechar de novo avisa');

-- mês fechado: não muda atendimento, serviço nem valor
select throws_like($$select ajustar_valor_item('17000000-0000-0000-0000-000000000011', 80, 'desconto')$$,
                   'O mês 11/2026 está fechado%', 'ajustar valor em mês fechado falha');
select throws_like($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000011',
                     array['17000000-0000-0000-0000-000000000011']::uuid[], '[]', '{}', 'faltou a hidratação')$$,
                   'O mês 11/2026 está fechado%', 'corrigir serviços em mês fechado falha');
reset role;
select throws_like($$update atendimento set data = '2026-12-10' where id = 'a1000000-0000-0000-0000-000000000011'$$,
                   'O mês 11/2026 está fechado%', 'mudar a data de atendimento de mês fechado falha');
select throws_like($$insert into atendimento (empresa_id, data, van_id, cliente_id)
                     select emp, '2026-11-25', van1, 'c1000000-0000-0000-0000-000000000001' from _v$$,
                   'O mês 11/2026 está fechado%', 'criar atendimento em mês fechado falha');
select lives_ok($$update atendimento set hora_entregue = now(), recado_equipe = 'chegou atrasado' where id = 'a1000000-0000-0000-0000-000000000011'$$,
                'toque atrasado da van (Entregue, recado) ainda entra');
set local role authenticated;
select lives_ok($$select registrar_pagamento((select id from fatura where mes = '2026-11-01'), 30, null, 'Pix')$$,
                'pagamento em mês fechado funciona');
select is(saldo_fatura((select id from fatura where mes = '2026-11-01')), 70::numeric, 'saldo depois do pagamento: 70');
reset role;
select throws_like($$update atendimento_item_valor set valor = 1 where atendimento_item_id = '17000000-0000-0000-0000-000000000011'$$,
                   'O mês 11/2026 está fechado%', 'valor gravado direto em mês fechado falha');
select throws_like($$delete from atendimento_item where id = '17000000-0000-0000-0000-000000000011'$$,
                   'O mês 11/2026 está fechado%', 'apagar serviço de mês fechado falha');
-- (toque da van pela função só vale até 7 dias; o caminho do gatilho está coberto pelo update acima)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- reabrir
select throws_ok($$select reabrir_mes('2026-11-01', '  ')$$, '22023', 'Diga o motivo da reabertura', 'reabrir sem motivo recusa');
select lives_ok($$select reabrir_mes('2026-11-01', 'Carlos esqueceu a hidratação do Rex')$$, 'reabre com motivo');
select is((select row(usuario_id, motivo, fechado_em_antes is not null)::text from mes_reabertura),
          row('a0000000-0000-0000-0000-000000000001'::uuid, 'Carlos esqueceu a hidratação do Rex', true)::text,
          'reabertura registra quem, por quê e quando estava fechado');
select lives_ok($$select ajustar_valor_item('17000000-0000-0000-0000-000000000011', 80, 'desconto')$$, 'reaberto: ajuste volta a funcionar');
select is((select row(situacao, fechado_em, fechado_por)::text from mes_financeiro where mes = '2026-11-01'),
          row('aberto'::situacao_mes, null::timestamptz, null::uuid)::text, 'reaberto: mês aberto, sem fechado_em');
select throws_ok($$select reabrir_mes('2026-11-01', 'de novo')$$, '22023', 'O mês 11/2026 não está fechado', 'reabrir mês aberto avisa');

select * from finish();
rollback;
