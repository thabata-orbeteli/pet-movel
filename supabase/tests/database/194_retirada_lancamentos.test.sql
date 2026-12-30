-- Tata 20/12 · Retiradas dos sócios ao longo do mês: cada retirada é lançada (data, pró-labore pelo valor que cai na
-- conta, ou distribuição); a soma do mês vira a retirada do mês (Capital Pet e recibo continuam); saldo de cada sócio
-- = direito − retirado, acumulado (o que passou desconta do mês seguinte, o que sobrou fica); a van não vê nada disso
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);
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
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;
grant select on _v to authenticated;

-- feriado municipal em janeiro: não tira o dia útil

-- novembro: Van 1 fatura 1000 e tem despesa de 200 → resultado 800. dezembro: Van 1 fatura 500, despesa de 1500 → −1000
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, van1, 'c1000000-0000-0000-0000-000000000001', 1, 'finalizado', now()
from _v, (values (1, '2026-11-10'), (2, '2026-12-07')) x(n, d);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       'be000000-0000-0000-0000-000000000001', banho, true from _v, generate_series(1, 2) n;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, ('17000000-0000-0000-0000-00000000000' || n)::uuid, valor, valor from _v, (values (1, 1000), (2, 500)) x(n, valor);
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao, tipo)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, m::date, contador, valor, 'uma', 'despesa'
from _v, (values (1, 200, '2026-11-10', '2026-11-01'), (2, 1500, '2026-12-02', '2026-12-01')) x(n, valor, d, m);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, ('1f000000-0000-0000-0000-00000000000' || n)::uuid, van1, valor from _v, (values (1, 200), (2, 1500)) x(n, valor);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';


insert into socio (id, nome, cpf, pro_labore, retirada_padrao) values
  ('50c10000-0000-0000-0000-000000000001', 'Ana', '12345678909', 300, 750),
  ('50c10000-0000-0000-0000-000000000002', 'Bia', '98765432100', 200, 250);

-- novembro (resultado 800: direito Ana 600, Bia 200). Ana tira 270 de pró-labore e 400 de distribuição; Bia 100.
create temporary table _l as
select 'a1' as k, lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-11-05', 'pro_labore', 270) as id
union all select 'a2', lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-11-20', 'distribuicao', 400, ' Pix ')
union all select 'b1', lancar_retirada('50c10000-0000-0000-0000-000000000002', '2026-11-10', 'pro_labore', 100);

create temporary table _r as select retirada_mes_resumo('2026-11-01') as r;
select is((select (x -> 'confirmada') - 'confirmado_em' - 'sugerida' from _r, jsonb_array_elements(r -> 'socios') x where x ->> 'nome' = 'Ana'),
          '{"valor": 670.00, "pro_labore": 270.00, "distribuicao": 400.00}'::jsonb, 'Ana: soma dos lançamentos do mês, pró-labore à parte');
select is((select jsonb_build_array(r -> 'confirmada' -> 'valor', r -> 'confirmada' -> 'pro_labore', r -> 'capital_pet') from _r),
          '[770.00, 370.00, -970.00]'::jsonb, 'total do mês = soma dos sócios; Capital Pet: nada recebido, −200 − 770');
select is((select observacao from retirada_lancamento where id = (select id from _l where k = 'a2')), 'Pix', 'observação sem espaços');

create temporary table _s as select retirada_saldo('2026-12-01') as r;
select is((select jsonb_object_agg(x ->> 'nome', (x ->> 'saldo_anterior')::numeric) from _s, jsonb_array_elements(r -> 'socios') x),
          '{"Ana": -70, "Bia": 100}'::jsonb, 'saldo de novembro: Ana passou 70 (desconta), Bia sobrou 100 (fica)');

-- dezembro: Ana tira 50
create temporary table _d1 as select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-12-03', 'distribuicao', 50) as id;
create temporary table _d as select retirada_saldo('2026-12-01') as r;
select is((select jsonb_build_array(x -> 'retirado', x -> 'saldo_anterior', jsonb_array_length(x -> 'lancamentos'),
                                    (x ->> 'pode_retirar')::numeric = -70 + (x ->> 'direito')::numeric - 50,
                                    (x ->> 'direito')::numeric = case when (r ->> 'mes_terminou')::boolean then 0 else 750 end)
           from _d, jsonb_array_elements(r -> 'socios') x where x ->> 'nome' = 'Ana'),
          '[50.00, -70, 1, true, true]'::jsonb,
          'dezembro: direito = padrão enquanto o mês corre (resultado depois); pode retirar = saldo + direito − retirado');

-- extrato de dezembro (Tata 20/12): saída para o sócio ainda não lançada aparece para lançar com um toque
reset role;
insert into extrato_linha (id, empresa_id, conta_id, mes, data_lancamento, data_movimento, historico, valor, cpf_cnpj, chave, tipo)
select x.id::uuid, '00000000-0000-0000-0000-000000000001', c.id, '2026-12-01', x.d::date, x.d::date, 'DEB PIX CHAVE', x.v, x.cpf, x.id, x.t
from (select id from conta_bancaria where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1) c,
     (values ('e1000000-0000-0000-0000-000000000001', '2026-12-04', -50, '***.456.789-**', 'retirada_socio'),
             ('e1000000-0000-0000-0000-000000000002', '2026-12-08', -270, '***.456.789-**', 'pro_labore'),
             ('e1000000-0000-0000-0000-000000000003', '2026-12-09', -30, '***.654.321-**', 'retirada_socio')) x(id, d, v, cpf, t);
set local role authenticated;
create temporary table _e as select retirada_saldo('2026-12-01') as r;
select is((select jsonb_object_agg(x ->> 'nome', (select jsonb_agg(jsonb_build_array(y ->> 'data', (y ->> 'valor')::numeric, y ->> 'tipo'))
                                                   from jsonb_array_elements(x -> 'no_extrato') y))
           from _e, jsonb_array_elements(r -> 'socios') x),
          '{"Ana": [["2026-12-08", 270, "pro_labore"]], "Bia": [["2026-12-09", 30, "distribuicao"]]}'::jsonb,
          'no extrato, falta lançar: pelo CPF; os 50 do dia 04 já foram lançados à mão no dia 03 (não repete)');
create temporary table _ex as select lancar_retirada_extrato('e1000000-0000-0000-0000-000000000002', '50c10000-0000-0000-0000-000000000001', 'pro_labore') as id;
select is((select jsonb_build_array(data, tipo, valor, extrato_linha_id) from retirada_lancamento where id = (select id from _ex)),
          '["2026-12-08", "pro_labore", 270.00, "e1000000-0000-0000-0000-000000000002"]'::jsonb, 'lançou com a data e o valor da linha');
select is((select jsonb_build_array(x -> 'retirado', jsonb_array_length(x -> 'no_extrato'))
           from (select retirada_saldo('2026-12-01') r) s, jsonb_array_elements(r -> 'socios') x where x ->> 'nome' = 'Ana'),
          '[320.00, 0]'::jsonb, 'Ana: retirado 50 + 270 e nada mais a lançar do extrato');
select throws_ok($$select lancar_retirada_extrato('e1000000-0000-0000-0000-000000000002', '50c10000-0000-0000-0000-000000000001', 'pro_labore')$$,
                 '22023', 'Esta linha do extrato já foi lançada', 'a mesma linha não lança duas vezes');

select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-12-03', 'pro_labore', 0)$$, '22023', null, 'valor zero recusado');
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-12-03', 'vale', 10)$$, '22023', null, 'tipo inválido recusado');

-- apagar: a soma do mês acompanha; sem lançamento, a retirada do mês sai
do $$ begin perform apagar_retirada((select id from _l where k = 'a2')); end $$;
select is((select valor from retirada_socio_mes where mes = '2026-11-01' and socio_id = '50c10000-0000-0000-0000-000000000001'),
          270.00, 'apagou a distribuição: Ana fica com 270');
do $$ begin perform apagar_retirada((select id from _l where k = 'a1')); end $$;
do $$ begin perform apagar_retirada((select id from _l where k = 'b1')); end $$;
select is((select count(*)::int from retirada_socio_mes where mes = '2026-11-01') + (select count(*)::int from retirada_mes where mes = '2026-11-01'),
          0, 'sem lançamento em novembro, a retirada do mês some');

update socio set ativo = false where nome = 'Bia';
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000002', '2026-12-03', 'pro_labore', 10)$$, '22023', null, 'sócio inativo não lança');

-- a van não chama nem lê
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-12-03', 'pro_labore', 10)$$, '42501', null, 'van não lança retirada');
select throws_ok($$select retirada_saldo('2026-12-01')$$, '42501', null, 'van não vê o saldo dos sócios');
select is((select count(*)::int from retirada_lancamento), 0, 'van não lê as retiradas');

select * from finish();
rollback;
