-- Tata 30/12 · Retirada do sócio, etapa 1: saldo inicial, contas da empresa dentro do Pix, conta do sócio paga pela
-- empresa (fora dos relatórios, desconta dele), reserva, retirada extra; a van não lê nem chama nada disso.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(31);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Admin', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as van1,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as cat;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
insert into socio (id, nome, cpf, pro_labore, retirada_padrao) values ('50c10000-0000-0000-0000-000000000001', 'Ana', '12345678909', 300, 1000);

-- receita de 5000 em out/2026, para o direito valer a retirada padrão; e as contas do mês:
-- 1 financiamento 400 e 2 limpeza 40 (sócia paga); 3 convênio 150 (dela); 4 aluguel 100 (empresa)
reset role;
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, pago_em)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-10-05', '2026-10-01', case when t = 'despesa' then cat end, ds, vl, 'uma', t, '2026-10-05'
from _v, (values (1, 'Financiamento', 400, 'despesa'), (2, 'Limpeza', 40, 'despesa'), (3, 'Convênio', 150, 'despesa'),
                 (4, 'Aluguel', 100, 'despesa'), (5, 'Receita', 5000, 'receita')) x(n, ds, vl, t);
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, l.id, van1, l.valor from _v, lancamento_financeiro l where l.id::text like '1f000000%';
set local role authenticated;

create temporary table _antes as select resultado_mes('2026-10-01') as r, fluxo_caixa('2026-10-01') as f;
select lives_ok($$select definir_acerto('1f000000-0000-0000-0000-000000000001', 'socio_paga')$$, 'marca o financiamento; um sócio só não precisa escolher');
select lives_ok($$select definir_acerto('1f000000-0000-0000-0000-000000000002', 'socio_paga')$$, 'marca a limpeza');
select is((resultado_mes('2026-10-01') -> 'total' ->> 'resultado')::numeric, (select (r -> 'total' ->> 'resultado')::numeric from _antes),
          'conta da empresa paga pela sócia continua no resultado');
select lives_ok($$select definir_acerto('1f000000-0000-0000-0000-000000000003', 'do_socio')$$, 'marca o convênio');
select is((resultado_mes('2026-10-01') -> 'total' ->> 'resultado')::numeric, (select (r -> 'total' ->> 'resultado')::numeric + 150 from _antes),
          'o convênio sai do resultado do mês');
select is((select count(*)::int from jsonb_path_query(resultado_mes('2026-10-01'), '$.**') x where x #>> '{}' = '150.00' or x #>> '{}' = '150'), 0,
          'o convênio não aparece em nenhuma linha do resultado');
select is((select jsonb_build_array(valor, transferido, pro_labore) from retirada_socio_mes where mes = '2026-10-01'), '[150.00, 0, 0]'::jsonb,
          'mês só com o convênio: já é custo da sócia');

-- saldo inicial 100 em outubro; Pix de 300 (pró-labore) + 1200 (distribuição) no dia 2. Da empresa: 400 + 40 + 60 avulsa + 200 de reserva
select lives_ok($$select definir_saldo_inicial_socio('50c10000-0000-0000-0000-000000000001', '2026-10-15', 100)$$, 'saldo inicial');
create temporary table _l as select
  lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-02', 'pro_labore', 300) as pl,
  lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-02', 'distribuicao', 1200, null,
    '[{"tipo":"conta","lancamento_id":"1f000000-0000-0000-0000-000000000001"},{"tipo":"conta","lancamento_id":"1f000000-0000-0000-0000-000000000002"},
      {"tipo":"conta","descricao":"Banhista","valor":60},{"tipo":"reserva","valor":200}]') as di;
create temporary table _s as select x from (select retirada_saldo('2026-10-01') r) s, jsonb_array_elements(r -> 'socios') x;
select is((select jsonb_build_array(x -> 'retirado', x -> 'da_empresa', x -> 'dele', x -> 'saldo_anterior', x -> 'contas_dele', x -> 'reserva') from _s),
          '[1500.00, 700.00, 800.00, 100.00, 150.00, 200.00]'::jsonb, 'o Pix separado: 700 da empresa, 800 da sócia');
select is((select (x ->> 'a_receber')::numeric from _s), -700::numeric, 'dos 800, 100 eram do saldo: 700 adiantados do mês');
select is((select (x ->> 'pode_retirar')::numeric from _s), 150::numeric, 'fim do mês: 100 + 1000 − 150 − 800');
select is((select jsonb_agg(c ->> 'situacao') from _s, jsonb_array_elements(x -> 'contas_empresa') c), '["pegou", "pegou"]'::jsonb, 'as duas contas já foram pegas');
select is((select jsonb_build_array(valor, transferido) from retirada_socio_mes where mes = '2026-10-01'), '[950.00, 1500.00]'::jsonb,
          'custo da sócia = 800 + convênio 150; transferido = Pix inteiro');
select is((retirada_mes_resumo('2026-10-01') ->> 'capital_pet')::numeric,
          (fluxo_caixa('2026-10-01') ->> 'saldo')::numeric, 'Capital Pet = o dinheiro que entrou menos o que saiu');
select is((select (x ->> 'saldo_anterior')::numeric from (select retirada_saldo('2026-11-01') r) s, jsonb_array_elements(r -> 'socios') x), 150::numeric,
          'a sobra de 150 passa para novembro');

-- mudar o convênio acompanha
reset role;
update lancamento_financeiro set valor = 170 where id = '1f000000-0000-0000-0000-000000000003';
set local role authenticated;
select is((select valor from retirada_socio_mes where mes = '2026-10-01'), 970.00, 'convênio mudou: o custo da sócia acompanha');

-- travas
select throws_like($$select definir_acerto('1f000000-0000-0000-0000-000000000001', null)$$, '%já está dentro de uma retirada%', 'conta já pega não desmarca');
select throws_like($$select apagar_lancamento('1f000000-0000-0000-0000-000000000002', 'x', false)$$, '%já está dentro de uma retirada%', 'nem apaga');
select throws_ok($$select dividir_retirada((select di from _l), '[{"tipo":"reserva","valor":1201}]')$$, '22023', null, 'partes não passam do Pix');
select throws_ok($$select dividir_retirada((select pl from _l), '[{"tipo":"reserva","valor":1}]')$$, '22023', null, 'pró-labore não se divide');
select throws_ok($$select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-03', 'distribuicao', 500, null,
                   '[{"tipo":"conta","lancamento_id":"1f000000-0000-0000-0000-000000000001"}]')$$, '22023', null, 'a mesma conta não entra duas vezes');

-- reserva: paga o aluguel de 100 com ela; sobra 100
do $$ begin perform definir_acerto('1f000000-0000-0000-0000-000000000004', 'socio_paga'); end $$;
create temporary table _u as select usar_reserva('50c10000-0000-0000-0000-000000000001', '2026-10-20', '1f000000-0000-0000-0000-000000000004') as id;
select is((select jsonb_build_array(x -> 'reserva', x -> 'dele') from (select retirada_saldo('2026-10-01') r) s, jsonb_array_elements(r -> 'socios') x),
          '[100.00, 800.00]'::jsonb, 'usar a reserva baixa a reserva e não mexe no que é dela');
select lives_ok($$select apagar_retirada((select di from _l))$$, 'apagar a retirada não trava por pagamento já feito com o dinheiro (Tata 30/12)');
select is((dinheiro_prestadores('2026-10-01') -> 'pagamentos' -> 0 ->> 'valor')::numeric, 100::numeric, 'e o pagamento continua à mostra');
do $$ begin perform desfazer_uso_reserva((select id from _u)); end $$;
select is((select count(*)::int from retirada_parte), 0, 'desfeito o uso, apagar a retirada leva as partes');

-- retirada extra: aumenta o direito do mês
do $$ begin perform definir_retirada_extra('50c10000-0000-0000-0000-000000000001', '2026-10-01', 50); end $$;
select is((select (x ->> 'saldo_anterior')::numeric from (select retirada_saldo('2026-11-01') r) s, jsonb_array_elements(r -> 'socios') x), 680::numeric,
          'extra não desconta: 100 + 1000 + 50 − 170 − 300');

-- a van não lê nem chama
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from retirada_extra), 0, 'van não lê a retirada extra');
select throws_ok($$select definir_acerto('1f000000-0000-0000-0000-000000000001', 'do_socio')$$, '42501', null, 'van não marca conta');
select throws_ok($$select dividir_retirada(gen_random_uuid(), '[]')$$, '42501', null, 'van não divide retirada');
select throws_ok($$select usar_reserva('50c10000-0000-0000-0000-000000000001', '2026-10-20')$$, '42501', null, 'van não usa a reserva');
select throws_ok($$select definir_saldo_inicial_socio('50c10000-0000-0000-0000-000000000001', '2026-10-01', 1)$$, '42501', null, 'van não muda o saldo');
select * from finish();
rollback;
