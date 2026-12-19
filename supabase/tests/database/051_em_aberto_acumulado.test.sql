-- R49 · Em aberto pela dívida acumulada: baixa dada na fatura seguinte zera a anterior; "a cobrar" do mês;
-- a van vê só os meses terminados.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);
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
  (select id from van where nome = 'Van 1') as van1,
  date_trunc('month', priv.hoje())::date as mes_hoje,
  (date_trunc('month', priv.hoje()) - interval '1 month')::date as mes_antes;
grant select on _v to authenticated;

-- cliente com fatura do mês passado (R$ 100) e do mês atual (R$ 50); atendimento hoje na Van 1
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000', 'plano' from _v;
insert into atendimento (empresa_id, data, van_id, cliente_id)
select emp, priv.hoje(), van1, 'c1000000-0000-0000-0000-000000000001' from _v;
insert into fatura (id, empresa_id, cliente_id, mes, total, saldo_anterior)
select 'fa000000-0000-0000-0000-000000000001'::uuid, emp, 'c1000000-0000-0000-0000-000000000001'::uuid, mes_antes, 100, 0 from _v union all
select 'fa000000-0000-0000-0000-000000000002', emp, 'c1000000-0000-0000-0000-000000000001', mes_hoje, 50, 100 from _v;

select is(priv.em_aberto_fatura('fa000000-0000-0000-0000-000000000001'), 100.00, 'sem pagamento: mês passado deve 100');
select is(priv.em_aberto_fatura('fa000000-0000-0000-0000-000000000002'), 150.00, 'mês atual carrega os 100 + 50');

-- van: só os meses terminados
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(saldo_em_aberto('c1000000-0000-0000-0000-000000000001'), 100.00, 'van: em aberto só do mês terminado (sem o mês em andamento)');
reset role;

-- baixa parcial de 60 dada na fatura mais recente
insert into pagamento (empresa_id, fatura_id, valor, data, origem, conferido_em, conferido_por)
select emp, 'fa000000-0000-0000-0000-000000000002', 60, priv.hoje(), 'carlos', now(), 'a0000000-0000-0000-0000-000000000001'::uuid from _v;
select is(priv.em_aberto_fatura('fa000000-0000-0000-0000-000000000001'), 40.00, 'baixa parcial na seguinte: mês passado mostra o resto');
select is(priv.em_aberto_fatura('fa000000-0000-0000-0000-000000000002'), 90.00, 'mês atual: 150 − 60');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((resumo_fechamento((select mes_antes from _v)) ->> 'a_cobrar')::numeric, 40.00, 'a cobrar do mês passado = o resto');
select is(em_aberto_faturas(array['fa000000-0000-0000-0000-000000000001', 'fa000000-0000-0000-0000-000000000002']::uuid[]),
  '{"fa000000-0000-0000-0000-000000000001": 40.00, "fa000000-0000-0000-0000-000000000002": 90.00}'::jsonb, 'em_aberto_faturas para as telas');
reset role;

-- quita: mais 40 na fatura mais recente
insert into pagamento (empresa_id, fatura_id, valor, data, origem, conferido_em, conferido_por)
select emp, 'fa000000-0000-0000-0000-000000000002', 40, priv.hoje(), 'carlos', now(), 'a0000000-0000-0000-0000-000000000001'::uuid from _v;
select is(priv.em_aberto_fatura('fa000000-0000-0000-0000-000000000001'), 0.00, 'baixa dada na fatura seguinte zera a anterior');
select is((select situacao from fatura where id = 'fa000000-0000-0000-0000-000000000001'), 'paga', 'e a anterior fica paga');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((resumo_fechamento((select mes_antes from _v)) ->> 'a_cobrar')::numeric, 0.00, 'a cobrar do mês passado = 0');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(saldo_em_aberto('c1000000-0000-0000-0000-000000000001'), 0.00, 'van: mês terminado quitado → 0 (o mês em andamento não entra)');
select throws_ok($$select em_aberto_faturas(array['fa000000-0000-0000-0000-000000000001']::uuid[])$$, '42501', null,
  'van não executa em_aberto_faturas');
reset role;

-- Caio paga no dia: deve 100 do mês passado; hoje banho de 50 pago avulso na van
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select 'c1000000-0000-0000-0000-000000000002', emp, 'Caio', '09010000', 'na_hora' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000002', emp, 'c1000000-0000-0000-0000-000000000002', 'Rex',
       (select id from especie where nome = 'Cão' and empresa_id = emp), 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000002', emp, priv.hoje(), van1, 'c1000000-0000-0000-0000-000000000002', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000002', emp, 'a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000002',
       (select id from servico where nome = 'Banho' and empresa_id = emp), true from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, '17000000-0000-0000-0000-000000000002', 50, 50 from _v;
insert into fatura (id, empresa_id, cliente_id, mes, total, saldo_anterior)
select 'fa000000-0000-0000-0000-000000000003'::uuid, emp, 'c1000000-0000-0000-0000-000000000002'::uuid, mes_antes, 100, 0 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_recebimento(gen_random_uuid(), 'c1000000-0000-0000-0000-000000000002', 50, 'avulso', now(),
                                'a1000000-0000-0000-0000-000000000002') ->> 'resultado', 'aplicado', 'banho do dia pago avulso');
select is(saldo_em_aberto('c1000000-0000-0000-0000-000000000002'), 100.00,
  'quem paga no dia: o avulso do mês não esconde a dívida do mês passado');
select is(registrar_recebimento(gen_random_uuid(), 'c1000000-0000-0000-0000-000000000002', 100, 'fatura', now()) ->> 'resultado',
  'aplicado', 'pagar os 100 do mês passado na van não gera "valor diferente"');
reset role;

select * from finish();
rollback;
