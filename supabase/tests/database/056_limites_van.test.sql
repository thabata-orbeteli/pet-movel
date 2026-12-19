-- R54 · Limites da van (D-078): ponto só do dia, recebimento até o em aberto, vale até R$ 100 de quem está na escala.
-- O Carlos lança ponto e vale sem esses limites (a baixa dele é registrar_pagamento, testada em 041). (Vale e ponto também em 047 e 037; recebimento em 031 e 043.)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);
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
  (select id from prestador where nome = 'Larissa') as larissa,
  (select id from prestador where nome = 'José Bispo') as bispo,
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;
grant select on _v to authenticated;

-- Ana (plano): novembro R$ 100, hoje agendada na Van 1. Caio (paga no dia): hoje finalizado R$ 60 na Van 1.
insert into cliente (id, empresa_id, nome, cep, forma_cobranca) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000', 'plano'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Caio', '09010000', 'na_hora');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet', cao, 'P'
from _v, generate_series(1, 2) n;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d, van1, ('c1000000-0000-0000-0000-00000000000' || c)::uuid,
       s::situacao_atendimento, case when s = 'finalizado' then now() end
from _v, (values (1, 1, date '2026-11-10', 'finalizado'), (2, 1, priv.hoje(), 'agendado'), (3, 2, priv.hoje(), 'finalizado')) x(n, c, d, s);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       ('be000000-0000-0000-0000-00000000000' || c)::uuid, banho, true
from _v, (values (1, 1), (3, 2)) x(n, c);
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original) values
  ('00000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', 100, 100),
  ('00000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', 60, 60);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, priv.hoje(), van1, larissa, 'banhista' from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');

-- ================================================================ van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select bater_ponto('ee000000-0000-0000-0000-000000000001', (select bispo from _v), 'entrada', now() - interval '1 day')$$,
                 '22023', 'A van só marca o ponto de hoje; peça ao Carlos para lançar', 'ponto de ontem pela van é recusado');
select is(bater_ponto('ee000000-0000-0000-0000-000000000002', (select bispo from _v), 'entrada', now()), 'aplicado', 'ponto de hoje entra');

select throws_ok($$select registrar_recebimento('ee000000-0000-0000-0000-000000000011', 'c1000000-0000-0000-0000-000000000001', 100.01, 'fatura', now())$$,
                 '22023', 'Valor maior que o em aberto; peça ao Carlos para lançar', 'fatura: um centavo acima do em aberto é recusado');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000012', 'c1000000-0000-0000-0000-000000000001', 100, 'fatura', now()),
          '{"resultado": "aplicado"}'::jsonb, 'fatura: o em aberto inteiro entra');
select throws_ok($$select registrar_recebimento('ee000000-0000-0000-0000-000000000013', 'c1000000-0000-0000-0000-000000000001', 0.01, 'fatura', now())$$,
                 '22023', 'Valor maior que o em aberto; peça ao Carlos para lançar', 'fatura já recebida: nada mais pela van');
select throws_ok($$select registrar_recebimento('ee000000-0000-0000-0000-000000000014', 'c1000000-0000-0000-0000-000000000002', 60.01, 'avulso', now())$$,
                 '22023', 'Valor maior que o em aberto; peça ao Carlos para lançar', 'pagamento do dia acima do valor a receber é recusado');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000015', 'c1000000-0000-0000-0000-000000000002', 40, 'avulso', now()),
          '{"resultado": "diferente", "esperado": 60.00}'::jsonb, 'abaixo do valor a receber entra com o aviso de diferença');
select throws_ok($$select registrar_recebimento('ee000000-0000-0000-0000-000000000016', 'c1000000-0000-0000-0000-000000000002', 20.01, 'avulso', now())$$,
                 '22023', 'Valor maior que o em aberto; peça ao Carlos para lançar', 'o já recebido no dia desconta do teto');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000017', 'c1000000-0000-0000-0000-000000000002', 20, 'avulso', now()),
          '{"resultado": "aplicado"}'::jsonb, 'o resto do dia entra');

select is(registrar_vale('ee000000-0000-0000-0000-000000000021', (select larissa from _v), 60, now()), 'aplicado',
          'vale de R$ 60 para quem está na escala');
select throws_ok($$select registrar_vale('ee000000-0000-0000-0000-000000000022', (select larissa from _v), 40.01, now())$$, '22023',
                 'A van lança até R$ 100 de vale por pessoa no dia; acima disso, peça ao Carlos', 'o teto de R$ 100 soma os vales do dia');
select is(registrar_vale('ee000000-0000-0000-0000-000000000023', (select larissa from _v), 40, now()), 'aplicado', 'completa os R$ 100 do dia');
select is(registrar_vale('ee000000-0000-0000-0000-000000000023', (select larissa from _v), 40, now()), 'repetido', 'reenvio no teto continua repetido');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000018', 'c1000000-0000-0000-0000-000000000001', 10, 'avulso', now()),
          '{"resultado": "conferir"}'::jsonb, 'sem valor visível: a conferir, sem revelar valor (R61)');

-- ================================================================ Carlos: sem esses limites
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select ok(corrigir_ponto((select bispo from _v), priv.hoje() - 1, (priv.hoje() - 1 + time '08:00') at time zone 'America/Sao_Paulo',
                         null, null, (priv.hoje() - 1 + time '16:00') at time zone 'America/Sao_Paulo', 'esqueceu') is not null, 'o Carlos lança o ponto de ontem');
select ok(lancar_vale((select bispo from _v), priv.hoje(), 500, 'adiantamento') is not null, 'o Carlos lança vale de R$ 500 para quem não está na escala');

select * from finish();
rollback;
