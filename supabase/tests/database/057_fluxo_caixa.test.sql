-- R56 · Receita avulsa e fluxo de caixa do mês (pelo recebido), separado do faturado
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);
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
  (select id from categoria_gasto where nome = 'Contador') as contador;
grant select on _v to authenticated;

-- Ana: banho de R$ 100 em novembro
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000', 'plano');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', (select id from especie where nome = 'Cão'), 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-11-10', van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000001', emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001',
       (select id from servico where nome = 'Banho'), true from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
values ('00000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', 100, 100);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');
-- a fatura de novembro é paga em 02/12
select registrar_pagamento((select id from fatura where mes = '2026-11-01'), 100, '2026-12-02');

select ok(salvar_lancamento(null, '2026-12-05', '2026-12-01', null, 'Petlove', 80, 'uma', array[(select van1 from _v)], null, 'receita')
          is not null, 'receita avulsa sem categoria, numa van');
select is((select tipo from lancamento_financeiro where descricao = 'Petlove'), 'receita', 'gravada como receita');
select ok(salvar_lancamento(null, '2026-12-05', '2026-12-01', (select contador from _v), 'Contador', 300, 'todas') is not null,
          'despesa continua sendo o padrão');
select throws_ok($$select salvar_lancamento(null, '2026-12-05', '2026-12-01', null, 'x', 10, 'todas')$$, '22023', 'Escolha a categoria',
                 'despesa sem categoria é recusada');
select throws_ok($$select salvar_lancamento(null, '2026-12-05', '2026-12-01', null, 'x', 10, 'todas', null, null, 'outro')$$, '22023',
                 'Diga se é despesa ou receita', 'tipo inválido é recusado');

select is(fluxo_caixa('2026-12-01') - 'mes',
          '{"recebido": 100.00, "parceiro_socio": 0, "recebido_antes": 0, "primeiro_mes": false, "receitas_avulsas": 80.00, "despesas": 300.00, "gastos_caixa": 0, "prestadores": 0, "vales": 0, "retirada": 0,
            "entradas": 180.00, "saidas": 300.00, "saldo": -120.00}'::jsonb,
          'dezembro: o pagamento da fatura de novembro entra pelo dia do recebimento');
select is((fluxo_caixa('2026-11-01') ->> 'recebido')::numeric, 0::numeric, 'novembro não recebeu nada');

reset role;
select is((select sum(valor) from priv.faturamento_van('00000000-0000-0000-0000-000000000001', '2026-11-01')), 100::numeric,
          'o faturado de novembro não muda com o recebimento em dezembro');
select is((select sum(valor) from priv.faturamento_van('00000000-0000-0000-0000-000000000001', '2026-12-01')), 0::numeric,
          'nem aparece no faturado de dezembro');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select fluxo_caixa('2026-12-01')$$, '42501', null, 'van não lê o fluxo de caixa');
select is((select count(*)::int from lancamento_financeiro), 0, 'van não lê lançamentos');

select * from finish();
rollback;
