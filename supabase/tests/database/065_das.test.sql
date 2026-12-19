-- T69 · DAS rateado pelo faturamento das vans no mês anterior; faturamento de referência no primeiro mês
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);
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
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) as cat;
grant select on _v to authenticated;

create temporary table _d as select (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and codigo = 'das') as das,
  (select id from servico where nome = 'Banho') as banho, (select id from especie where nome = 'Cão') as cao;
grant select on _d to authenticated;

-- faturamento de outubro/2026: Van 1 600, Van 2 300, Van 3 100 (60/30/10)
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cli', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _d;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', '2026-10-15'::date, v,
       'c1000000-0000-0000-0000-000000000001'::uuid, 'finalizado'::situacao_atendimento, '2026-10-15 12:00'::timestamptz
from _v, (values (1, (select van1 from _v)), (2, (select van2 from _v)), (3, (select van3 from _v))) x(n, v);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       'be000000-0000-0000-0000-000000000001', banho, true from _d, generate_series(1, 3) n;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select '00000000-0000-0000-0000-000000000001', ('17000000-0000-0000-0000-00000000000' || n)::uuid, v, v
from (values (1, 600), (2, 300), (3, 100)) x(n, v);

create function pg_temp.rateio(p_id uuid) returns table (van text, valor numeric) language sql as $$
  select vn.nome, r.valor from lancamento_rateio r join van vn on vn.id = r.van_id where r.lancamento_id = p_id order by vn.nome $$;

-- ================================================================ van não lê nem executa
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select definir_faturamento_referencia('2026-09-01', (select van1 from _v), 10)$$, '42501', null, 'van não define referência');
select throws_ok($$select salvar_lancamento(null, '2026-11-20', '2026-11-01', (select das from _d), 'DAS', 1000, 'todas')$$, '42501', null, 'van não lança DAS');
select is((select count(*)::int from mes_financeiro_van), 0, 'van não lê o faturamento de referência');

-- ================================================================ Carlos
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _l (nome text, id uuid);
insert into _l select 'nov', salvar_lancamento(null, '2026-11-20', '2026-11-01', das, 'DAS de novembro', 1000, 'uma', array[(select van1 from _v)]) from _d;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'nov'))$$,
                  $$values ('Van 1'::text, 600.00::numeric), ('Van 2', 300.00), ('Van 3', 100.00)$$,
                  'faturamento 60/30/10 no mês anterior → DAS de R$ 1.000 = 600/300/100 (a divisão da tela é ignorada)');
insert into _l select 'nov2', salvar_lancamento(null, '2026-11-20', '2026-11-01', das, 'DAS', 100.01, 'todas') from _d;
select is((select sum(valor) from lancamento_rateio where lancamento_id = (select id from _l where nome = 'nov2')), 100.01::numeric,
          'centavos fecham (R$ 100,01)');
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'nov2'))$$,
                  $$values ('Van 1'::text, 60.01::numeric), ('Van 2', 30.00), ('Van 3', 10.00)$$, 'diferença na primeira van');

-- setembro: agosto sem faturamento → sem referência recusa; com referência usa ela
select throws_ok($$select salvar_lancamento(null, '2026-09-20', '2026-09-01', (select das from _d), 'DAS', 500, 'todas')$$,
                 '22023', 'Digite o faturamento de referência de cada van', 'sem faturamento anterior e sem referência: recusa');
select definir_faturamento_referencia('2026-09-01', van1, 1000) from _v;
select definir_faturamento_referencia('2026-09-01', van2, 1000) from _v;
select definir_faturamento_referencia('2026-09-01', van3, 0) from _v;
insert into _l select 'set', salvar_lancamento(null, '2026-09-20', '2026-09-01', das, 'DAS', 500, 'todas') from _d;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'set'))$$,
                  $$values ('Van 1'::text, 250.00::numeric), ('Van 2', 250.00)$$, 'primeiro mês usa a referência (van com 0 fica de fora)');
select is((select count(*)::int from mes_financeiro where mes = '2026-09-01' and situacao = 'aberto'), 1, 'cria o mês financeiro que faltava');

-- novembro com referência digitada: o faturamento real de outubro vale
select definir_faturamento_referencia('2026-11-01', van3, 9000) from _v;
insert into _l select 'nov3', salvar_lancamento(null, '2026-11-20', '2026-11-01', das, 'DAS', 1000, 'todas') from _d;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'nov3'))$$,
                  $$values ('Van 1'::text, 600.00::numeric), ('Van 2', 300.00), ('Van 3', 100.00)$$,
                  'com faturamento real no mês anterior, a referência é ignorada');
select throws_ok($$select salvar_lancamento(null, '2026-11-20', '2026-11-01', (select das from _d), 'DAS', 1000, 'todas', null, null, 'despesa', 2)$$,
                 '22023', 'DAS não se parcela', 'DAS não se parcela');

select throws_ok($$select salvar_lancamento(null, '2026-12-02', '2026-11-01', (select das from _d), 'DAS', 1000, 'todas')$$,
                 '22023', 'O DAS entra no mês em que foi pago: o mês de referência é o mês da data', 'mês do DAS = mês do pagamento');
select throws_ok($$insert into mes_financeiro_van (mes_financeiro_id, van_id, faturamento_referencia)
                   select id, (select van1 from _v), 1 from mes_financeiro where mes = '2026-09-01'$$,
                 '42501', null, 'referência só pela função');
select * from finish();
rollback;
