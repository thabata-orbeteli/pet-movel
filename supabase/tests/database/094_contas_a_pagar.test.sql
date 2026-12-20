-- U23 · Contas a pagar: fornecedor, conta fixa (uma vez por mês), avisos sem duplicar, pagar em mês fechado,
-- fluxo de caixa pela data do pagamento, van não lê nada
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(33);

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
  (select id from categoria_gasto where nome = 'Contador') as contador,
  (select id from categoria_gasto where codigo = 'das') as das,
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;

-- fornecedor e contas fixas (cadastradas há 2 meses)
insert into fornecedor (id, empresa_id, nome, cnpj, categoria_id)
select 'f0000000-0000-0000-0000-000000000001', emp, 'Escritório Contábil', '12345678000199', contador from _v;
insert into conta_fixa (id, empresa_id, descricao, fornecedor_id, categoria_id, valor, valor_varia, dia_vencimento, created_at)
select 'cf000000-0000-0000-0000-000000000001', emp, 'Contador', 'f0000000-0000-0000-0000-000000000001', contador, 300, true, 28,
       now() - interval '60 days' from _v;
insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, valor_varia, dia_vencimento, divisao, van1_id, created_at)
select 'cf000000-0000-0000-0000-000000000002', emp, 'Rastreador', contador, 100.01, true, 31, 'uma', van1, now() - interval '60 days' from _v;
-- cadastrada hoje com vencimento já passado neste mês: começa no mês seguinte
insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, dia_vencimento)
select 'cf000000-0000-0000-0000-000000000003', emp, 'Nova', contador, 50, 1 from _v where hoje > mes;
insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, dia_vencimento, ativa, created_at)
select 'cf000000-0000-0000-0000-000000000004', emp, 'Desativada', contador, 70, 10, false, now() - interval '60 days' from _v;

select throws_ok($$insert into conta_fixa (empresa_id, descricao, categoria_id, valor, dia_vencimento)
                   select emp, 'DAS', das, 10, 20 from _v$$, '22023', 'O DAS não vira conta fixa: lance em Despesas quando pagar',
                 'DAS não vira conta fixa');
select throws_ok($$insert into fornecedor (empresa_id, nome, cnpj) select emp, 'X', '123' from _v$$, '23514', null,
                 'CNPJ só com 11 ou 14 números');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lives_ok($$select atualizar_contas_a_pagar()$$, 'admin atualiza as contas a pagar');
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id is not null and conta_fixa_mes = (select mes from _v)), 2,
          'cria a conta do mês das 2 contas fixas ativas que já valiam');
select is((select l.vencimento - v.mes from lancamento_financeiro l, _v v where l.conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and l.conta_fixa_mes = (select mes from _v)),
          27, 'vencimento no dia 28');
select is((select vencimento from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000002' and conta_fixa_mes = (select mes from _v)),
          (select (mes + interval '1 month - 1 day')::date from _v), 'dia 31 em mês curto = último dia');
select is((select mes from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v)),
          (select mes from _v), 'mês de referência = mês do vencimento');
select ok((select pago_em is null and fornecedor_id = 'f0000000-0000-0000-0000-000000000001'
           from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v)),
          'nasce a pagar, com o fornecedor da conta fixa');
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and l.conta_fixa_mes = (select mes from _v)), 300.00::numeric, 'divisão soma o valor');
select is((select array_agg(r.van_id) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.conta_fixa_id = 'cf000000-0000-0000-0000-000000000002' and l.conta_fixa_mes = (select mes from _v)), (select array[van1] from _v), 'uma van');

select atualizar_contas_a_pagar();
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id is not null and conta_fixa_mes = (select mes from _v)), 2, 'rodar de novo não duplica');
-- apagada não volta
select apagar_lancamento((select id from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000002' and conta_fixa_mes = (select mes from _v)), 'teste');
select atualizar_contas_a_pagar();
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000002' and conta_fixa_mes = (select mes from _v)), 1,
          'conta do mês apagada não é criada de novo');

-- despesa sem vencimento: paga na data do lançamento
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select contador from _v), 'Avulsa', 40, 'todas');
select is((select pago_em from lancamento_financeiro where descricao = 'Avulsa'), (select hoje from _v),
          'sem vencimento = paga na data do lançamento');

-- avisos: vence em 2 dias (marco de 3 dias) e venceu ontem (marco do dia)
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select contador from _v), 'Luz', 120.5, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Luz'),
  (select hoje + 2 from _v), null, 'boleto', 'f0000000-0000-0000-0000-000000000001', null);
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select contador from _v), 'Água', 80, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Água'),
  (select hoje - 1 from _v), null, 'pix', null, null);
select ok((select pago_em is null and vencimento is not null from lancamento_financeiro where descricao = 'Luz'),
          'com vencimento e sem "paga em" fica a pagar');

select atualizar_contas_a_pagar();
select is((select tipo from aviso where lancamento_id = (select id from lancamento_financeiro where descricao = 'Luz')),
          'conta_tres_dias', 'faltam 2 dias: aviso de 3 dias');
select is((select texto from aviso where lancamento_id = (select id from lancamento_financeiro where descricao = 'Luz')),
          'Pagar: Luz · R$ 120,50 · vence ' || (select to_char(hoje + 2, 'DD/MM') from _v), 'texto do aviso');
select is((select array_agg(tipo) from aviso where lancamento_id = (select id from lancamento_financeiro where descricao = 'Água')),
          array['conta_vence'], 'vencida: só o aviso do dia (o de 3 dias não nasce depois)');
select is(atualizar_contas_a_pagar(), 0, 'rodar de novo não duplica aviso');

-- pagar: sai do sino; livre em mês fechado
select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Água'), (select hoje from _v), 'pix', 'NF 123');
select ok((select resolvido_em is not null from aviso where lancamento_id = (select id from lancamento_financeiro where descricao = 'Água')),
          'paga sai do sino');
select is((select nf from lancamento_financeiro where descricao = 'Água'), 'NF 123', 'guarda a NF');

-- conta de valor variável: valor corrigido ao pagar refaz a divisão
select marcar_conta_paga((select id from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v)),
  (select hoje from _v), 'boleto', null, 310.00);
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and l.conta_fixa_mes = (select mes from _v)), 310.00::numeric, 'valor corrigido refaz a divisão');

-- mês fechado: pagar é livre, mudar o valor não
reset role;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em) select emp, mes, 'fechado', now() from _v
on conflict (empresa_id, mes) do update set situacao = 'fechado', fechado_em = now();
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Luz'),
                    (select hoje from _v), 'boleto', null, 999)$$, '22023',
                 'Só a conta de valor variável muda o valor ao pagar; para as outras, edite em Despesas',
                 'despesa comum não muda o valor ao pagar');
select throws_ok($$select marcar_conta_paga((select id from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v)),
                    (select hoje from _v), 'pix', null)$$, '22023',
                 'O mês ' || (select to_char(mes, 'MM/YYYY') from _v) || ' está fechado: reabra o mês para alterar',
                 'mês fechado: a já paga não muda de data');
select lives_ok($$select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Luz'),
                   (select hoje from _v), 'boleto', null)$$, 'mês fechado: marcar como paga é livre');
select throws_ok($$select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Luz'),
                    (select hoje from _v), 'cheque', null)$$, '22023', 'Escolha a forma de pagamento', 'forma inválida');

-- fluxo de caixa: pela data do pagamento; não paga fica fora
reset role;
update mes_financeiro set situacao = 'aberto', fechado_em = null where mes = (select mes from _v);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select contador from _v), 'Não paga', 1000, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Não paga'),
  (select hoje + 10 from _v), null, null, null, null);
-- produtos de novembro pagos agora: saem do caixa pela data do pagamento (e contam no mês do pagamento, 18/12)
select salvar_lancamento(null, (select (mes - interval '1 month')::date + 20 from _v), (select (mes - interval '1 month')::date from _v),
                         (select contador from _v), 'Do mês passado', 500, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Do mês passado'),
  (select hoje from _v), (select hoje from _v), 'pix', null, null);
select is((fluxo_caixa((select mes from _v)) ->> 'despesas')::numeric, 1050.50::numeric,
          'fluxo do mês: despesas pagas no mês, pela data do pagamento');
select is((fluxo_caixa((select (mes - interval '1 month')::date from _v)) ->> 'despesas')::numeric, 0::numeric,
          'paga no mês seguinte não sai do caixa do mês de referência');

select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Não paga'),
  null, null, null, null, null);
select is((select pago_em from lancamento_financeiro where descricao = 'Não paga'), (select hoje from _v),
          'tirar o vencimento sem dizer "paga em" = paga na data do lançamento');

-- van não lê fornecedor, conta fixa nem contas; não roda as funções
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from fornecedor) + (select count(*)::int from conta_fixa)
          + (select count(*)::int from lancamento_financeiro), 0, 'van não lê fornecedor, conta fixa nem contas');
select throws_ok($$select atualizar_contas_a_pagar()$$, '42501', 'Sem permissão', 'van não atualiza contas');
select throws_ok($$select marcar_conta_paga((select id from fornecedor limit 1), current_date, 'pix')$$, '42501', 'Sem permissão',
                 'van não marca conta paga');

-- editar a data de uma despesa paga na data leva o "paga em" junto
reset role;
update lancamento_financeiro set data = data - 1 where descricao = 'Avulsa';
select is((select pago_em = data from lancamento_financeiro where descricao = 'Avulsa'), true, 'editar a data leva o "paga em"');
-- 19/12: a conta fixa pode mudar de mês (paga antes do vencimento), mas o mês de que ela é (conta_fixa_mes) não muda
update lancamento_financeiro set mes = (mes - interval '1 month')::date, conta_fixa_mes = (mes - interval '1 month')::date
where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v);
select is((select bool_and(conta_fixa_mes = date_trunc('month', vencimento)::date) from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v)), true, 'conta fixa: o mês da conta não muda');

select * from finish();
rollback;
