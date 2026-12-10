-- U24 · Fatura do cartão: importar numa transação (D − C = total), estorno negativo, fornecedor novo na hora,
-- mesmo mês pede confirmação, pagar não duplica despesa, compra não se edita sozinha, avisos, van não lê
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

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
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as van1,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
     and uso <> 'van' and codigo is null and ativa order by nome limit 1) as cat,
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;

insert into fornecedor (id, empresa_id, nome) select 'f0000000-0000-0000-0000-000000000001', emp, 'Posto Ipiranga' from _v;

-- fatura de amostra: 3 compras (D) e 1 estorno (C); D − C = 100 + 50,10 + 30 − 20 = 160,10
create temporary table _linhas as select jsonb_build_array(
  jsonb_build_object('data', (select mes - 3 from _v), 'descricao', 'POSTO IPIRANGA', 'valor', 100, 'cd', 'D',
    'categoria_id', (select cat from _v), 'fornecedor_id', 'f0000000-0000-0000-0000-000000000001'),
  jsonb_build_object('data', (select mes - 2 from _v), 'descricao', 'AUTO PECAS SILVA 02 DE 04', 'valor', 50.10, 'cd', 'D',
    'categoria_id', (select cat from _v), 'fornecedor_nome', 'Auto Peças Silva', 'fornecedor_cnpj', '12.345.678/0001-99',
    'nf', '777', 'van_id', (select van1 from _v)),
  jsonb_build_object('data', (select mes - 1 from _v), 'descricao', 'PETZ', 'valor', 30, 'cd', 'D',
    'categoria_id', (select cat from _v), 'fornecedor_nome', 'posto ipiranga'),
  jsonb_build_object('data', (select mes - 1 from _v), 'descricao', 'ESTORNO PETZ', 'valor', 20, 'cd', 'C',
    'categoria_id', (select cat from _v))) as l;
grant select on _linhas to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _f as select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v),
  (select l from _linhas)) as id;

select is((select total from fatura_cartao where id = (select id from _f)), 160.10::numeric, 'total = D − C');
select is((select sum(valor) from lancamento_financeiro where fatura_cartao_id = (select id from _f)), 160.10::numeric,
          'as compras somam o total');
select is((select valor from lancamento_financeiro where descricao = 'ESTORNO PETZ'), -20.00::numeric, 'C vira despesa negativa');
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'ESTORNO PETZ'), -20.00::numeric, 'divisão do estorno soma o valor');
select is((select count(*)::int from lancamento_financeiro
           where fatura_cartao_id = (select id from _f) and forma_pagamento = 'cartao' and pago_em is null
             and mes = (select mes from _v) and vencimento = (select hoje + 2 from _v)), 4,
          'compras: forma cartão, mês da fatura, vencimento da fatura, a pagar');
select is((select array_agg(r.van_id) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao like 'AUTO PECAS%'), (select array[van1] from _v), 'compra de uma van');
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'POSTO IPIRANGA'), 100.00::numeric, 'compra de todas as vans: divisão soma o valor');
select is((select cnpj from fornecedor where nome = 'Auto Peças Silva'), '12345678000199', 'fornecedor novo com CNPJ');
select is((select f.nome from lancamento_financeiro l join fornecedor f on f.id = l.fornecedor_id where l.descricao = 'PETZ'),
          'Posto Ipiranga', 'nome igual a um fornecedor que já existe usa o existente');
select is((select nf from lancamento_financeiro where descricao like 'AUTO PECAS%'), '777', 'guarda a NF');
select is((select parcela_grupo from lancamento_financeiro where descricao like 'AUTO PECAS%'), null::uuid,
          'parcela fica só na descrição (não lança as seguintes)');

-- mesmo mês: pede confirmação
select throws_ok($$select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v), (select l from _linhas))$$,
                 '23505', 'A fatura do Cartão da empresa de ' || (select to_char(mes, 'MM/YYYY') from _v) || ' já foi importada',
                 'fatura do mesmo mês já importada pede confirmação');
create temporary table _f2 as select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v),
  (select l from _linhas), true) as id;
select is((select count(*)::int from fatura_cartao where mes = (select mes from _v) and apagado_em is null), 2,
          'confirmada, importa de novo');
select lives_ok($$select apagar_fatura_cartao((select id from _f2), 'importei duas vezes')$$, 'apaga a fatura inteira');
select is((select count(*)::int from lancamento_financeiro where fatura_cartao_id = (select id from _f2) and apagado_em is null), 0,
          'apagar a fatura apaga as compras dela');

select throws_ok($$select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v),
  jsonb_build_array(jsonb_build_object('data', (select hoje from _v), 'descricao', 'SÓ ESTORNO', 'valor', 5, 'cd', 'C',
    'categoria_id', (select cat from _v))), true)$$, '22023', 'O total da fatura (D − C) precisa ser maior que zero',
  'total zero ou negativo é recusado');
select throws_ok($$select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v),
  jsonb_build_array(jsonb_build_object('data', (select hoje from _v), 'descricao', 'SEM CATEGORIA', 'valor', 5, 'cd', 'D')), true)$$,
  '22023', 'Escolha a categoria: SEM CATEGORIA', 'linha sem categoria recusa tudo');
select is((select count(*)::int from lancamento_financeiro where descricao in ('SÓ ESTORNO', 'SEM CATEGORIA')), 0,
          'importação recusada não deixa nada');

-- compra da fatura não se edita nem se apaga sozinha
select throws_ok($$select apagar_lancamento((select id from lancamento_financeiro where descricao = 'PETZ'
                   and fatura_cartao_id = (select id from _f)), 'teste')$$, '22023', null, 'compra não se apaga sozinha');
select throws_ok($$select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'PETZ'
                   and fatura_cartao_id = (select id from _f)), (select hoje from _v), 'pix')$$, '22023', null,
                 'compra não se paga sozinha');

-- avisos: a fatura (não as compras)
select atualizar_contas_a_pagar();
select is((select tipo from aviso where fatura_cartao_id = (select id from _f)), 'conta_tres_dias', 'aviso de 3 dias da fatura');
select is((select count(*)::int from aviso a join lancamento_financeiro l on l.id = a.lancamento_id
           where l.fatura_cartao_id is not null), 0, 'as compras não geram aviso');

-- pagar: o fluxo de caixa conta o total uma vez só
select is((fluxo_caixa((select mes from _v)) ->> 'despesas')::numeric, 0::numeric, 'fatura não paga fica fora do fluxo');
select throws_ok($$select pagar_fatura_cartao((select id from _f), (select hoje from _v), 'cartao')$$, '22023',
                 'Escolha a forma de pagamento', 'fatura não se paga com cartão');
select lives_ok($$select pagar_fatura_cartao((select id from _f), (select hoje from _v), 'boleto')$$, 'paga a fatura');
select is((fluxo_caixa((select mes from _v)) ->> 'despesas')::numeric, 160.10::numeric,
          'pagar a fatura não lança despesa de novo: sai do caixa o total');
select ok((select resolvido_em is not null from aviso where fatura_cartao_id = (select id from _f)), 'paga sai do sino');
select throws_ok($$select apagar_fatura_cartao((select id from _f), 'teste')$$, '22023', 'Fatura já paga não se apaga',
                 'fatura paga não se apaga');

-- van não lê nem importa
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from fatura_cartao), 0, 'van não lê a fatura do cartão');
select throws_ok($$select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v), (select l from _linhas))$$,
                 '42501', 'Sem permissão', 'van não importa');

select * from finish();
rollback;
