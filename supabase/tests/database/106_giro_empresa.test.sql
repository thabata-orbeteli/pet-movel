-- U30 · Giro da empresa: saldo da conta + a receber − a pagar, como estava no fim do mês; variação contra o anterior
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);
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
  (select id from van where nome = 'Van 2') as van2,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;

-- Clientes. Ana: nov 100 (pago 20/11), dez 200 (50 pago só em 05/01: em dezembro ainda devia).
-- Bia: dez 80, pagou 100 (crédito 20). Caio: dez 60, pagou 60 em 20/12 mas foi estornado em 28/12.
insert into cliente (id, empresa_id, nome, cep) select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000'
from _v, (values (1, 'Ana'), (2, 'Bia'), (3, 'Caio')) x(n, nome);
insert into fatura (id, empresa_id, cliente_id, mes, total)
select ('fa000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, m::date, t
from _v, (values (1, 1, '2026-11-01', 100), (2, 1, '2026-12-01', 200), (3, 2, '2026-12-01', 80), (4, 3, '2026-12-01', 60)) x(n, c, m, t);
insert into pagamento (empresa_id, fatura_id, valor, data, origem, estornado_em, estornado_por, estorno_motivo)
select emp, ('fa000000-0000-0000-0000-00000000000' || f)::uuid, v, d::date, 'carlos', e::timestamptz,
       case when e is not null then 'a0000000-0000-0000-0000-000000000001'::uuid end, case when e is not null then 'voltou' end
from _v, (values (1, 100, '2026-11-20', null), (2, 50, '2027-01-05', null), (3, 100, '2026-12-15', null),
                 (4, 60, '2026-12-20', '2026-12-28 10:00-03')) x(f, v, d, e);

-- Contas: novembro 70 paga em 05/12 (aberta no fim de novembro); dezembro 150 não paga, vence em janeiro (boleto dos meses
-- seguintes); 999 só lançada em janeiro (fora: em dezembro ninguém sabia dela)
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, pago_em, forma_pagamento, created_at)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, m::date, contador, 'Conta ' || n, valor, 'todas', 'despesa',
       vc::date, p::date, case when p is not null then 'pix' end, (d || ' 12:00-03')::timestamptz
from _v, (values (1, '2026-11-20', '2026-11-01', 70, '2026-12-05', '2026-12-05'), (2, '2026-12-20', '2026-12-01', 150, '2027-01-10', null),
                 (3, '2027-01-02', '2027-01-01', 999, '2027-01-10', null)) x(n, d, m, valor, vc, p);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, ('1f000000-0000-0000-0000-00000000000' || n)::uuid, van1, valor from _v, (values (1, 70), (2, 150), (3, 999)) x(n, valor);

-- Cartão: novembro 120 paga em 10/12; dezembro 300 não paga
insert into fatura_cartao (empresa_id, mes, vencimento, total, pago_em, forma_pagamento)
select emp, m::date, v::date, t, p::date, case when p is not null then 'pix' end
from _v, (values ('2026-11-01', '2026-12-10', 120, '2026-12-10'), ('2026-12-01', '2027-01-20', 300, null)) x(m, v, t, p);

-- Multas: de 30/11 (130, paga em 20/12) e de 05/12 (50, não paga)
insert into multa_van (empresa_id, van_id, data_hora, valor, vencimento, pago_em)
select emp, van1, dh::timestamptz, v, vc::date, p::date
from _v, (values ('2026-11-30 10:00-03', 130, '2026-12-30', '2026-12-20'), ('2026-12-05 10:00-03', 50, '2027-01-05', null)) x(dh, v, vc, p);

-- Prestador: semana de 14/12 paga em 19/12 (fora); de 21/12 em aberto com extra 40; de 28/12 (27/12 a 02/01) paga em
-- 04/01: em dezembro conta só o dia 29 (100 − vale 10 = 90), o dia 02/01 e o resto do total ficam para janeiro
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001', emp, 'Dani', 'tosador', 'diaria' from _v;
insert into semana_pagamento (empresa_id, prestador_id, semana, extra, motivo_extra, pago_em, pago_por, congelado)
select emp, 'f1000000-0000-0000-0000-000000000001', s::date, x, case when x > 0 then 'ficou até tarde' end, p::timestamptz,
       case when p is not null then 'a0000000-0000-0000-0000-000000000001'::uuid end, c::jsonb
from _v, (values ('2026-12-14', 0, '2026-12-19 18:00-03', '{"total": 300}'), ('2026-12-21', 40, null, null),
                 ('2026-12-28', 0, '2027-01-04 18:00-03',
                  '{"total": 500, "dias": [{"data": "2026-12-29", "diaria": 100, "vales": 10}, {"data": "2027-01-02", "diaria": 100}]}')) x(s, x, p, c);

-- Caixa das vans: Van 1 fechou 29/11 com 40 contados e 30/12 com 80; Van 2 aberto em 31/12 com 30
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido)
select emp, case v when 1 then van1 else van2 end, d::date, i, f::timestamptz,
       case when f is not null then 'a0000000-0000-0000-0000-000000000001'::uuid end, c, c
from _v, (values (1, '2026-11-29', 40, '2026-11-29 19:00-03', 40), (1, '2026-12-30', 80, '2026-12-30 19:00-03', 80),
                 (2, '2026-12-31', 30, null, null), (2, '2027-01-02', 999, null, null)) x(v, d, i, f, c);

-- Reserva de férias da Dani: 100 de antes, guarda 50 por mês desde novembro, usou 30 em 20/12
insert into reserva (id, empresa_id, prestador_id, saldo_inicial, valor_mensal, mes_inicio)
select 'ee000000-0000-0000-0000-000000000001', emp, 'f1000000-0000-0000-0000-000000000001', 100, 50, '2026-11-01' from _v;
insert into reserva_movimento (empresa_id, reserva_id, tipo, valor, mes, data, vans)
select emp, 'ee000000-0000-0000-0000-000000000001', t, v, m::date, d::date, case when t = 'guardado' then jsonb_build_object(van1, v) end
from _v, (values ('guardado', 50, '2026-11-01', '2026-11-01'), ('guardado', 50, '2026-12-01', '2026-12-01'),
                 ('usado', 30, '2026-12-01', '2026-12-20'), ('guardado', 50, '2027-01-01', '2027-01-01')) x(t, v, m, d);

-- Giro num dia: Ana teve um banho finalizado em 10/12 (70), ainda sem fatura
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', (select id from especie where nome = 'Cão' and empresa_id = emp), 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, origem, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-12-10', van1, 'c1000000-0000-0000-0000-000000000001', 1, 'finalizado', 'manual',
       '2026-12-10 11:00-03' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select 'a2000000-0000-0000-0000-000000000001', emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001',
       (select id from servico where nome = 'Banho' and empresa_id = emp) from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor) select emp, 'a2000000-0000-0000-0000-000000000001', 70 from _v;

-- saldo de novembro digitado direto (dezembro vai pela função)
insert into saldo_conta (empresa_id, mes, saldo) select emp, '2026-11-01', 500 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((select giro_empresa('2026-12-01') -> 'atual' ->> 'giro'), null, 'sem saldo digitado: giro em branco');
select lives_ok($$select definir_saldo_conta('2026-12-15', 999)$$, 'Carlos digita o saldo');
select lives_ok($$select definir_saldo_conta('2026-12-01', 1000)$$, 'e corrige');
create temporary table _r as select giro_empresa('2026-12-01') as r;

select is((select (r -> 'atual' ->> 'a_receber')::numeric || ' ' || (r -> 'atual' ->> 'clientes_devendo') from _r), '260.00 2',
          'a receber: Ana 200 (pagou só em janeiro) + Caio 60 (estornado em dezembro); Bia não abate');
select is((select (r -> 'atual' -> 'a_pagar') from _r),
          '{"contas": 0, "cartao": 0, "boleto_seguintes": 150, "cartao_seguintes": 300, "prestadores": 130, "multas": 50, "credito_clientes": 20,
            "reservas": 170, "total": 820, "meses_seguintes": [{"mes": "2027-01-01", "boleto": 150, "cartao": 300}]}'::jsonb,
          'a pagar em dezembro: conta, cartão, semanas (40 + 90 até 31/12), multa, crédito da Bia e reserva (100 + 50 + 50 − 30)');
select is((select (r -> 'atual' ->> 'caixa_vans')::numeric || ' ' || (r -> 'atual' ->> 'giro')::numeric from _r), '110.00 550.00',
          'caixa das vans 80 + 30 (o de janeiro fora); giro de dezembro = 1000 + 110 + 260 − 820');
select is((select (r -> 'anterior' -> 'a_pagar') from _r),
          '{"contas": 0, "cartao": 0, "boleto_seguintes": 70, "cartao_seguintes": 120, "prestadores": 0, "multas": 130, "credito_clientes": 0,
            "reservas": 150, "total": 470, "meses_seguintes": [{"mes": "2026-12-01", "boleto": 70, "cartao": 120}]}'::jsonb,
          'novembro: o que foi pago em dezembro ainda estava aberto');
select is((select (r -> 'anterior' ->> 'a_receber')::numeric || ' ' || (r -> 'anterior' ->> 'giro')::numeric from _r), '0 70.00',
          'novembro: Ana pagou; giro 500 + 40 (caixa) − 470');
select is((select (r ->> 'variacao')::numeric from _r), 480.00, 'a empresa cresceu 480');
select is((select (r -> 'atual' ->> 'atendimentos_sem_fatura')::int from _r), 0, 'sem atendimento fora de fatura');

-- giro no dia 20/12 (dia da venda), saldo 1000 digitado na hora
create temporary table _d as select giro_no_dia('2026-12-20', 1000, '2026-12-31') as r;
select is((select (r ->> 'a_receber')::numeric || ' ' || (r ->> 'caixa_vans')::numeric from _d), '70.00 40.00',
          'no dia 20/12: Ana deve o banho de 10/12 (sem fatura); caixa = o da Van 1 de 29/11');
select is((select r -> 'a_pagar' from _d),
          '{"contas": 150, "cartao": 300, "prestadores": 0, "multas": 50, "credito_clientes": 160, "reservas": 170, "total": 830}'::jsonb,
          'no dia 20/12: Bia e Caio com crédito (o estorno foi depois), multa de 30/11 já paga, reserva já usada');
select is((select (r ->> 'giro')::numeric from _d), 280.00, 'giro no dia = 1000 + 40 + 70 − 830');

-- U31 · saldo pelo extrato do banco: com o extrato do mês importado, o saldo vem da coluna Saldo da última linha
-- (pela data de lançamento) até o dia; com duas contas, soma; conta sem extrato ou com Saldo vazio cai no digitado
select importar_extrato($j$[
  {"data_lancamento":"2026-12-05","data_movimento":"2026-12-05","historico":"CRED PIX CHAVE","documento":"1","valor":10,"saldo":700,"cpf_cnpj":null,"nome":"A"},
  {"data_lancamento":"2026-12-18","data_movimento":"2026-12-18","historico":"CRED PIX CHAVE","documento":"2","valor":20,"saldo":1200,"cpf_cnpj":null,"nome":"B"},
  {"data_lancamento":"2026-12-22","data_movimento":"2026-12-22","historico":"CRED PIX CHAVE","documento":"3","valor":30,"saldo":1500,"cpf_cnpj":null,"nome":"C"}
]$j$::jsonb);
select is((select (r ->> 'giro')::numeric || ' ' || (r -> 'saldo_extrato' ->> 'data') from (select giro_no_dia('2026-12-20', null, '2026-12-31') as r) x),
          '480.00 2026-12-18', 'giro no dia 20/12 pelo extrato: saldo de 18/12 (1200) + 40 + 70 − 830');
select is((select (r -> 'atual' ->> 'saldo_conta')::numeric || ' ' || (r -> 'atual' ->> 'giro')::numeric from (select giro_empresa('2026-12-01') as r) x),
          '1500.00 1050.00', 'fim do mês pelo extrato: a última linha (1500) no lugar do digitado (1000)');
select is((select giro_empresa('2026-11-01') -> 'atual' ->> 'saldo_extrato'), null, 'mês sem extrato: vale o digitado');
select salvar_conta_bancaria(null, 'Inter', null, null, null);
select is((select (giro_empresa('2026-12-01') -> 'atual' ->> 'saldo_conta')::numeric), 1000.00, 'segunda conta sem extrato: cai no digitado');
select importar_extrato('[{"data_lancamento":"2026-12-10","data_movimento":"2026-12-10","historico":"CRED PIX","documento":"9","valor":300,"saldo":300,"cpf_cnpj":null,"nome":"D"}]'::jsonb,
                        (select id from conta_bancaria where nome = 'Inter'));
select is((select (giro_empresa('2026-12-01') -> 'atual' ->> 'saldo_conta')::numeric), 1800.00, 'duas contas com extrato: soma 1500 + 300');
select importar_extrato('[{"data_lancamento":"2026-12-28","data_movimento":"2026-12-28","historico":"DEB PIX","documento":"10","valor":-5,"saldo":null,"cpf_cnpj":null,"nome":"E"}]'::jsonb,
                        (select id from conta_bancaria where nome = 'Inter'));
select is((select (giro_empresa('2026-12-01') -> 'atual' ->> 'saldo_conta')::numeric), 1000.00, 'coluna Saldo vazia: cai no digitado');

select throws_ok($$select giro_no_dia('2026-12-21', 1, '2026-12-20')$$, '22023', 'Escolha hoje ou um dia que já passou', 'dia futuro: recusa');
select throws_ok($$select definir_saldo_conta((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date, 1)$$,
                 '22023', 'Esse mês ainda não começou', 'mês que não começou: recusa');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select giro_empresa('2026-12-01')$$, '42501', null, 'a van não vê o giro');
select is((select count(*)::int from saldo_conta), 0, 'a van não lê o saldo da conta');

-- meses seguintes (Tata 30/12): parcelas do cartão pela última fatura, parcelas de boleto, e a conta pessoal do sócio fora
reset role;
insert into socio (id, empresa_id, nome, retirada_padrao, pro_labore)
select '50c10000-0000-0000-0000-0000000000a1', emp, 'Sócio Teste', 5000, 1500 from _v;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, fatura_cartao_id)
select emp, '2026-12-05', '2026-12-01', contador, dsc, v, 'todas', 'despesa', (select id from fatura_cartao where mes = '2026-12-01')
from _v, (values ('LOJA 02 DE 04', 100), ('PNEU 1/2', 40), ('A VISTA', 60), ('ESTORNO 1/3', -10)) x(dsc, v);
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, created_at)
select emp, '2026-12-10', '2027-02-01', contador, 'Boleto 2/2', 25, 'todas', 'despesa', '2027-02-10', '2026-12-10 12:00-03' from _v;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, created_at, acerto, acerto_socio_id)
select emp, '2026-12-10', '2027-01-01', contador, 'Convênio', 500, 'todas', 'despesa', '2027-01-10', '2026-12-10 12:00-03', 'do_socio',
       '50c10000-0000-0000-0000-0000000000a1' from _v;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, created_at)
select emp, '2026-12-10', '2026-12-01', contador, 'Vencida', 33, 'todas', 'despesa', '2026-12-15', '2026-12-10 12:00-03' from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _s as select giro_empresa('2026-12-01') -> 'atual' -> 'a_pagar' as r;
select is((select r -> 'meses_seguintes' from _s),
          '[{"mes": "2027-01-01", "boleto": 150, "cartao": 300}, {"mes": "2027-02-01", "boleto": 25, "cartao": 140},
            {"mes": "2027-03-01", "boleto": 0, "cartao": 100}]'::jsonb,
          'mês a mês: fatura de janeiro, parcelas 3/4 e 4/4 e 2/2; à vista, estorno e conta pessoal do sócio fora');
select is((select (r ->> 'boleto_seguintes')::numeric || ' ' || (r ->> 'cartao_seguintes')::numeric from _s), '175.00 540.00',
          'totais de boleto e de cartão');
select is((select (r ->> 'contas')::numeric from _s), 33.00, 'conta vencida em dezembro sem pagar: linha própria');

select * from finish();
rollback;
