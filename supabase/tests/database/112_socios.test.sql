-- U33 · Sócios com pró-labore próprio: CPF validado, sugestão dividida pela retirada padrão de cada sócio,
-- confirmação por sócio (pró-labore = o do sócio, ou o retirado se menor), total do mês = soma dos sócios (Capital
-- Pet e fluxo de caixa), sócio inativo, sócio reconhecido no extrato pelo CPF; a van não chama nada disso
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);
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

-- novembro: resultado 800
select throws_ok($$insert into socio (nome, cpf) values ('X', '12345678900')$$, '23514', null, 'CPF com dígito errado recusado');
insert into socio (id, nome, cpf, pro_labore, retirada_padrao) values
  ('50c10000-0000-0000-0000-000000000001', 'Ana', '12345678909', 300, 750),
  ('50c10000-0000-0000-0000-000000000002', 'Bia', '98765432100', 200, 250);
select throws_ok($$insert into socio (nome, cpf) values ('Outra', '12345678909')$$, '23505', null, 'mesmo CPF duas vezes recusado');

create temporary table _r0 as select retirada_mes_resumo('2026-11-01') as r;
select is((select (r -> 'sugerida') || (r -> 'retirada_padrao') || (r -> 'pro_labore_padrao') from _r0),
          '[800.00, 1000.00, 500.00]'::jsonb, 'total: padrões somados (1000) > resultado 800 → sugere 800; pró-labore somado');
select is((select jsonb_agg(jsonb_build_array(x ->> 'nome', (x ->> 'sugerida')::numeric)) from _r0, jsonb_array_elements(r -> 'socios') x),
          '[["Ana", 600], ["Bia", 200]]'::jsonb, 'cada sócio: proporcional à retirada padrão (750 e 250 de 1000)');
select throws_ok($$select confirmar_retirada('2026-11-01')$$, '22023', 'Há mais de um sócio: confirme a retirada de cada um',
                 'com dois sócios, confirma um por um');

create temporary table _r1 as select confirmar_retirada_socio('2026-11-01', '50c10000-0000-0000-0000-000000000001') as r;
select is((select (x -> 'confirmada') - 'confirmado_em' from _r1, jsonb_array_elements(r -> 'socios') x where x ->> 'nome' = 'Ana'),
          '{"valor": 600.00, "pro_labore": 300.00, "distribuicao": 300.00, "sugerida": 600.00}'::jsonb,
          'Ana "Peguei isso": pró-labore dela (300) + distribuição 300');
select is((select (r -> 'socios_pendentes') || (r -> 'confirmada' -> 'valor') from _r1), '[1, 600.00]'::jsonb,
          'falta a Bia; o total do mês já soma a Ana');

create temporary table _r2 as select confirmar_retirada_socio('2026-11-01', '50c10000-0000-0000-0000-000000000002', 100) as r;
select is((select (x -> 'confirmada') - 'confirmado_em' - 'sugerida' from _r2, jsonb_array_elements(r -> 'socios') x where x ->> 'nome' = 'Bia'),
          '{"valor": 100.00, "pro_labore": 100.00, "distribuicao": 0.00}'::jsonb, 'Bia pegou 100: pró-labore limitado ao valor');
select is((select ((r -> 'confirmada') - 'confirmado_em' - 'sugerida') || jsonb_build_object('capital_pet', r -> 'capital_pet') from _r2),
          '{"valor": 700.00, "pro_labore": 400.00, "distribuicao": 300.00, "capital_pet": -900.00}'::jsonb,
          'total do mês = soma dos sócios; Capital Pet: nada recebido, −200 − 700');
select is((select fluxo_caixa('2026-11-01') -> 'retirada'), '700.00'::jsonb, 'fluxo de caixa usa a soma dos sócios');

-- Bia sai: continua aparecendo em novembro (tem retirada), some de dezembro
update socio set ativo = false where nome = 'Bia';
select is((select jsonb_agg(x ->> 'nome') from (select retirada_mes_resumo('2026-11-01') r) s, jsonb_array_elements(r -> 'socios') x)
          || (select jsonb_agg(x ->> 'nome') from (select retirada_mes_resumo('2026-12-01') r) s, jsonb_array_elements(r -> 'socios') x),
          '["Ana", "Bia", "Ana"]'::jsonb, 'sócio inativo só aparece no mês em que tem retirada');

-- extrato: sócio pelo CPF (a Caixa mascara: ***.456.789-**)
reset role;
select is(array[priv.extrato_tipo(emp, -300, 'DEB PIX CHAVE', '***.456.789-**', 'ANA QUALQUER'),
                priv.extrato_tipo(emp, -500, 'DEB PIX CHAVE', '***.456.789-**', 'ANA QUALQUER'),
                priv.extrato_tipo(emp, 100, 'CRED PIX CHAVE', '***.456.789-**', 'ANA QUALQUER'),
                priv.extrato_tipo(emp, -300, 'DEB PIX CHAVE', '***.111.111-**', 'ANA QUALQUER'),
                priv.extrato_tipo(emp, -200, 'DEB PIX CHAVE', '***.654.321-**', 'BIA')],
          array['pro_labore', 'retirada_socio', 'socio_aporte', 'outra_saida', 'outra_saida'],
          'pelo CPF: pró-labore pelo valor do sócio, resto retirada, entrada = empréstimo; outro CPF ou sócio inativo não')
from _v;

-- a van não chama
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select confirmar_retirada_socio('2026-11-01', '50c10000-0000-0000-0000-000000000001', 1)$$, '42501', null,
                 'van não confirma retirada de sócio');
select is((select count(*)::int from socio), 0, 'van não lê sócios');

select * from finish();
rollback;
