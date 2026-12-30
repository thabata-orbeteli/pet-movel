-- Tata 30/12 · Prestador que não emite NF: fora da nota e do contador; pago com o dinheiro que o sócio retira; o suprimento
-- das vans sai do mesmo dinheiro; a sobra passa de mês e entra no giro
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(18);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Admin', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
create temporary table _v as select '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao, (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as cat;

insert into socio (id, empresa_id, nome, cpf, pro_labore, retirada_padrao)
values ('50c10000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '12345678909', 300, 1000);
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento, emite_nf)
select ('b0000000-0000-0000-0000-00000000000' || n)::uuid, emp, nm, 'banhista', 'diaria', nf from _v, (values (1, 'Beto', false), (2, 'Nina', true)) x(n, nm, nf);
insert into semana_pagamento (id, empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select ('5e000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('b0000000-0000-0000-0000-00000000000' || p)::uuid, d::date, (d::date + 5) + time '12:00', 'a0000000-0000-0000-0000-000000000001',
       jsonb_build_object('total', vl, 'valor_diarias', vl)
from _v, (values (1, 1, '2026-10-05', 300), (2, 1, '2026-10-12', 200), (3, 2, '2026-10-05', 500)) x(n, p, d, vl);
insert into caixa_van (id, empresa_id, van_id, data) select ('ca000000-0000-0000-0000-00000000000' || n)::uuid, emp, v1, d::date
from _v, (values (1, '2026-10-01'), (2, '2026-10-06')) x(n, d);
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, hora_celular)
select gen_random_uuid(), emp, ('ca000000-0000-0000-0000-00000000000' || n)::uuid, 'dinheiro_carlos', vl, now() from _v, (values (1, 70), (2, 50)) x(n, vl);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((select jsonb_agg(x ->> 'nome') from (select nf_do_mes('2026-10-01') r) s, jsonb_array_elements(r -> 'pessoas') x), '["Nina"]'::jsonb, 'quem não emite NF não aparece na nota do mês');
select is((select jsonb_agg(x ->> 'fornecedor') from (select pagamentos_contador('2026-10-01') r) s, jsonb_array_elements(r -> 'linhas') x), '["Nina"]'::jsonb, 'nem no contador');

create temporary table _l as select lancar_retirada('50c10000-0000-0000-0000-000000000001', '2026-10-02', 'distribuicao', 1000, null, '[{"tipo":"reserva","valor":600}]') as id;
create temporary table _d as select dinheiro_prestadores('2026-10-01') as r;
select is((select jsonb_build_array(r -> 'retirado', r -> 'sobra', jsonb_array_length(r -> 'suprimentos')) from _d), '[600.00, 550.00, 1]'::jsonb,
          'o suprimento desconta sozinho, só depois da primeira retirada com esse dinheiro');
select is((select jsonb_agg(jsonb_build_array(x ->> 'nome', x -> 'livre') order by x ->> 'semana') from _d, jsonb_array_elements(r -> 'faltam') x), '[["Beto", 300.00], ["Beto", 200.00]]'::jsonb,
          'pergunta para quem foi: só as semanas de quem não emite NF');
select lives_ok($$select usar_reserva(p_socio => '50c10000-0000-0000-0000-000000000001', p_data => '2026-10-10', p_semana => '5e000000-0000-0000-0000-000000000001')$$, 'foi para o Beto');
select is((select jsonb_build_array(r -> 'sobra', jsonb_array_length(r -> 'faltam'), r -> 'pagamentos' -> 0 ->> 'descricao') from (select dinheiro_prestadores('2026-10-01') r) s),
          '[250.00, 1, "Beto · semana de 05/10"]'::jsonb, 'sobra em dinheiro');
select is((select jsonb_build_array(r -> 'saldo_anterior', r -> 'sobra') from (select dinheiro_prestadores('2026-11-01') r) s), '[250.00, 250.00]'::jsonb, 'a sobra passa de mês');
select is((select (r -> 'atual' ->> 'dinheiro_socio')::numeric from (select giro_empresa('2026-10-01') r) s), 250::numeric, 'e entra no giro');
select is((select jsonb_build_array(x -> 'dele', x -> 'da_empresa') from (select retirada_saldo('2026-10-01') r) s, jsonb_array_elements(r -> 'socios') x), '[400.00, 600.00]'::jsonb, 'da sócia é só o resto');
select lives_ok($$select dividir_retirada((select id from _l), '[{"tipo":"reserva","valor":200}]')$$, 'dá para corrigir para menos');
select is((dinheiro_prestadores('2026-10-01') ->> 'sobra')::numeric, -150::numeric, 'faltou dinheiro: aparece negativo, sem travar');

select lives_ok($$select dividir_retirada((select id from _l), '[{"tipo":"reserva","valor":400},{"tipo":"caixa","valor":120}]')$$, 'prestadores e caixa separados');
select is((select jsonb_build_array(r -> 'retirado', r -> 'retirado_caixa', r -> 'sobra') from (select dinheiro_prestadores('2026-10-01') r) s), '[400.00, 120.00, 170.00]'::jsonb,
          'cada parte com o seu valor; o saldo soma as duas: 400 + 120 − 300 − 50');

select is((select jsonb_build_array(r -> 'sobra_prestadores', r -> 'sobra_caixa', r -> 'anterior_caixa') from (select dinheiro_prestadores('2026-10-01') r) s), '[100.00, 70.00, 0]'::jsonb,
          'cada um com o seu saldo: 400 − 300 e 120 − 50, sem somar');
select is((select jsonb_build_array(r -> 'atual' -> 'dinheiro_socio_prestadores', r -> 'atual' -> 'dinheiro_socio_caixa') from (select giro_empresa('2026-10-01') r) s), '[100.00, 70.00]'::jsonb, 'no giro também');
select is((select jsonb_agg(jsonb_build_array(x -> 'nome', x -> 'dinheiro', x -> 'pix', x -> 'falta_dizer')) from jsonb_array_elements(relatorio_forma_prestadores('2026-10-01')) x),
          '[["Beto", 300.00, 0, 200.00], ["Nina", 0, 500.00, 0]]'::jsonb, 'relatório: quem recebeu em dinheiro, por Pix e o que falta confirmar');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_forma_prestadores('2026-10-01')$$, '42501', 'Sem permissão', 'nem a forma de pagamento');
select throws_ok($$select dinheiro_prestadores('2026-10-01')$$, '42501', 'Sem permissão', 'a van não vê');
select * from finish();
rollback;
