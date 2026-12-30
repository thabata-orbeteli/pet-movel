-- T65 · Faturamento e prestadores por van (regime de caixa pelo sábado da semana)
-- S08: prestadores pelo ganho congelado (priv.ganho_van, congelado.vans_ganho; D-099.1, D-100): vales fora
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
set constraints all immediate;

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
  (select id from van where nome = 'Van 3') as van3,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;

-- atendimento finalizado n na van, com um item (valor, feito)
create function pg_temp.at(p_n int, p_van uuid, p_data date) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, p_van,
         'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v
$$;
create function pg_temp.item(p_n int, p_i int, p_valor numeric, p_feito boolean) returns void language sql as $$
  insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
  select ('17000000-0000-0000-0000-0000000000' || p_n || p_i)::uuid, emp,
         ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, 'be000000-0000-0000-0000-000000000001',
         case when p_i = 1 then banho else (select id from servico where id <> banho order by nome limit 1) end, p_feito from _v;
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  select emp, ('17000000-0000-0000-0000-0000000000' || p_n || p_i)::uuid, p_valor, p_valor from _v;
$$;

select pg_temp.at(1, van1, '2026-12-02') from _v;  select pg_temp.item(1, 1, 100, true);
select pg_temp.at(2, van1, '2026-12-10') from _v;  select pg_temp.item(2, 1, 50, true);  select pg_temp.item(2, 2, 30, false);  -- não feito
select pg_temp.at(3, van2, '2026-12-15') from _v;  select pg_temp.item(3, 1, 70, true);
select pg_temp.at(4, van3, '2026-11-28') from _v;  select pg_temp.item(4, 1, 40, true);  -- novembro
select pg_temp.at(5, van2, '2026-12-16') from _v;  select pg_temp.item(5, 1, 20, null);  -- feito sem marcar: conta
select pg_temp.at(6, van1, '2026-12-17') from _v;  select pg_temp.item(6, 1, null, true);  -- sem preço: 0
-- agendado no mês, com valor: não conta
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao)
select 'a1000000-0000-0000-0000-000000000007', emp, '2026-12-28', van3, 'c1000000-0000-0000-0000-000000000001', 'agendado' from _v;
select pg_temp.item(7, 1, 999, null);

create function pg_temp.fat(p_mes date) returns table (van text, valor numeric) language sql as $$
  select vn.nome, f.valor from priv.faturamento_van('00000000-0000-0000-0000-000000000001', p_mes) f
  join van vn on vn.id = f.van_id order by vn.nome $$;
create function pg_temp.prest(p_mes date) returns table (van text, valor numeric) language sql as $$
  select vn.nome, coalesce(sum(f.valor), 0) from van vn
  left join priv.ganho_van('00000000-0000-0000-0000-000000000001', p_mes) f on f.van_id = vn.id
  where vn.empresa_id = '00000000-0000-0000-0000-000000000001' group by vn.nome order by vn.nome $$;
create function pg_temp.ganho(p_n int, p_semana date) returns table (van text, valor numeric) language sql as $$
  select vn.nome, (v.value #>> '{}')::numeric from semana_pagamento s, jsonb_each(s.congelado -> 'vans_ganho') v
  join van vn on vn.id = (v.key)::uuid
  where s.prestador_id = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid and s.semana = p_semana order by vn.nome $$;

-- ================================================================ faturamento
select results_eq($$select * from pg_temp.fat('2026-12-01')$$,
                  $$values ('Van 1'::text, 150::numeric), ('Van 2', 90), ('Van 3', 0)$$,
                  'faturamento de dezembro por van: serviços feitos (ou não marcados) dos finalizados do mês');
select results_eq($$select * from pg_temp.fat('2026-11-01')$$,
                  $$values ('Van 1'::text, 0::numeric), ('Van 2', 0), ('Van 3', 40)$$,
                  'novembro fica em novembro, pela data do atendimento');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');
select gerar_faturas('2026-12-01');
reset role;
select is((select sum(valor) from pg_temp.fat('2026-12-01')),
          (select sum(total) from fatura where mes = '2026-12-01'),
          'soma do faturamento das vans = soma dos totais das faturas do mês');

-- ================================================================ prestadores
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, funcao::funcao_prestador, 'diaria'
from _v, (values (1, 'Banhista Um', 'banhista'), (2, 'Tosador Dois', 'tosador'), (3, 'Motorista Três', 'motorista')) x(n, nome, funcao);

create function pg_temp.pagar(p_n int, p_semana date, p_congelado jsonb, p_van uuid default null) returns void language sql as $$
  insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado, van_id)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, p_semana,
          now(), 'a0000000-0000-0000-0000-000000000001', p_congelado, p_van)
$$;
create function pg_temp.dia(p_data text, p_diaria numeric, p_comissoes numeric default 0, p_vales numeric default 0) returns jsonb
language sql as $$ select jsonb_build_object('data', p_data, 'diaria', p_diaria, 'valor_horas', 0, 'comissoes', p_comissoes, 'vales', p_vales) $$;

-- R55: cada parte na van onde aconteceu (sem proporção de dias)
-- Tosador, semana de 29/11 a 05/12: escala Van 1 (01/12), Van 2 (02/12), Van 3 (03/12).
--   02/12: comissões pagas R$ 10; hoje as comissões do dia são 10 num atendimento da Van 1 e 20 num da Van 2 → 1/3 e 2/3.
--   03/12: vale de R$ 20 lançado pelo Carlos na Van 2. Extra R$ 15 na Van 3 (escolhida pelo Carlos).
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-12-01'::date, van1, 'f1000000-0000-0000-0000-000000000002'::uuid, 'tosador'::funcao_prestador from _v union all
select emp, '2026-12-02', van2, 'f1000000-0000-0000-0000-000000000002', 'tosador' from _v union all
select emp, '2026-12-03', van3, 'f1000000-0000-0000-0000-000000000002', 'tosador' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000008', emp, '2026-12-02', van2, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, prestador_id, valor)
select emp, a, 'be000000-0000-0000-0000-000000000001', (select id from tipo_comissao where not marcada_pela_equipe order by nome limit 1),
       'f1000000-0000-0000-0000-000000000002', v
from _v, (values ('a1000000-0000-0000-0000-000000000001'::uuid, 10::numeric), ('a1000000-0000-0000-0000-000000000008', 20)) x(a, v);
insert into vale (empresa_id, prestador_id, data, valor, origem, van_id)
select emp, 'f1000000-0000-0000-0000-000000000002', '2026-12-03', 20, 'carlos', van2 from _v;
select pg_temp.pagar(2, '2026-11-30', jsonb_build_object('total', 305, 'extra', 15, 'ajuste', 0,
  'dias', jsonb_build_array(pg_temp.dia('2026-12-01', 100), pg_temp.dia('2026-12-02', 100, 10), pg_temp.dia('2026-12-03', 100, 0, 20))),
  van3) from _v;
-- Motorista, semana de 06/12 a 12/12: sem escala, ponto na Van 3 (o ponto sem entrada na Van 1 não conta)
insert into ponto (empresa_id, prestador_id, data, van_id, entrada)
select emp, 'f1000000-0000-0000-0000-000000000003', d, van3, (d + time '09:00') at time zone 'America/Sao_Paulo'
from _v, unnest(array['2026-12-08'::date, '2026-12-09']) d;
insert into ponto (empresa_id, prestador_id, data, van_id)
select emp, 'f1000000-0000-0000-0000-000000000003', '2026-12-10', van1 from _v;
select pg_temp.pagar(3, '2026-12-07', jsonb_build_object('total', 210.50,
  'dias', jsonb_build_array(pg_temp.dia('2026-12-08', 105.25), pg_temp.dia('2026-12-09', 105.25), pg_temp.dia('2026-12-10', 0))));
-- Banhista: semana de 29/11 paga com 0; depois sai uma comissão de R$ 25 no atendimento da Van 1 de 02/12, que vira
-- ajuste na semana de 06/12 → a parte de ganho vai para a van da semana de origem (sem escala: a primeira van, Van 1; D-123)
select pg_temp.pagar(1, '2026-11-30', jsonb_build_object('total', 0, 'dias', '[]'::jsonb));
insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, prestador_id, valor)
select emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001',
       (select id from tipo_comissao where not marcada_pela_equipe order by nome offset 1 limit 1), 'f1000000-0000-0000-0000-000000000001', 25 from _v;
select pg_temp.pagar(1, '2026-12-07', jsonb_build_object('total', 25, 'ajuste_auto', 25,
  'ajuste_semanas', jsonb_build_array(jsonb_build_object('semana', '2026-11-30', 'valor', 25, 'ganho', 25)), 'dias', '[]'::jsonb));
-- Tosador: semana de 13/12 a 19/12 com extra, mas não paga → fora
insert into semana_pagamento (empresa_id, prestador_id, semana, extra, motivo_extra)
select emp, 'f1000000-0000-0000-0000-000000000002', '2026-12-14', 50, 'cobriu folga' from _v;
-- Banhista: semana de 27/12/2026 a 02/01/2027 (paga no sábado 02/01), escala na Van 2 → janeiro
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-12-29', van2, 'f1000000-0000-0000-0000-000000000001', 'banhista' from _v;
select pg_temp.pagar(1, '2026-12-28', jsonb_build_object('total', 300, 'dias', jsonb_build_array(pg_temp.dia('2026-12-29', 300))));
-- Banhista: semana de 04/01 só com extra, sem van escolhida e sem dia → van da semana = primeira van ativa
select pg_temp.pagar(1, '2027-01-04', jsonb_build_object('total', 100, 'extra', 100, 'dias', '[]'::jsonb));

-- com gente na escala do sábado, vale o mês do sábado (sem ninguém, o do pagamento: teste 232)
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, d, van3, 'f1000000-0000-0000-0000-000000000003', 'motorista' from _v, unnest(array['2027-01-02'::date, '2027-01-09']) d;

select results_eq($$select * from pg_temp.prest('2026-12-01')$$,
                  $$values ('Van 1'::text, 128.33::numeric), ('Van 2', 106.67), ('Van 3', 325.50)$$,
                  'dezembro: diária pela escala (ou ponto), comissão pela van do atendimento, extra pela van escolhida, correção na van da semana de origem; vale fora');
select is((select sum(valor) from pg_temp.prest('2026-12-01')), 560.50::numeric,
          'soma das vans = ganho das semanas pagas com sábado em dezembro (total pago + vales)');
select is((select sum(valor) from pg_temp.ganho(2, '2026-11-30')),
          325::numeric, 'o ganho da semana repartido soma o total pago + o vale (centavos acertados)');
select results_eq($$select * from pg_temp.prest('2027-01-01')$$,
                  $$values ('Van 1'::text, 100::numeric), ('Van 2', 300), ('Van 3', 0)$$,
                  'janeiro: a semana paga em 02/01 na Van 2; extra sem van nem dia na primeira van');
select is((select sum(valor) from pg_temp.prest('2027-01-01')), 400::numeric, 'janeiro soma as semanas pagas com sábado em janeiro');

-- ================================================================ repartição congelada no "Pago" (revisão da R55)
-- correções depois do pago não mudam o mês já apurado
update escala set van_id = (select van3 from _v)
where prestador_id = 'f1000000-0000-0000-0000-000000000002' and data = '2026-12-01';
update vale set apagado_em = now(), apagado_por = 'a0000000-0000-0000-0000-000000000001', motivo_apagado = 'teste'
where prestador_id = 'f1000000-0000-0000-0000-000000000002';
insert into vale (empresa_id, prestador_id, data, valor, origem, van_id)
select emp, 'f1000000-0000-0000-0000-000000000001', '2026-12-03', 24.99, 'carlos', van2 from _v;
select results_eq($$select * from pg_temp.prest('2026-12-01')$$,
                  $$values ('Van 1'::text, 128.33::numeric), ('Van 2', 106.67), ('Van 3', 325.50)$$,
                  'escala trocada, vale apagado e vale novo depois do pago não mudam dezembro');
-- correção só de vale levada depois: fica fora do ganho
select pg_temp.pagar(1, '2026-12-14', jsonb_build_object('total', 25.01, 'extra', 50,
  'ajuste_semanas', jsonb_build_array(jsonb_build_object('semana', '2026-11-30', 'valor', -24.99)), 'dias', '[]'::jsonb),
  (select van3 from _v));
select results_eq($$select * from pg_temp.ganho(1, '2026-12-14')$$,
                  $$values ('Van 3'::text, 50.00::numeric)$$,
                  'correção de −24,99 só de vale fica fora; extra na Van 3');
select is((select count(*)::int from semana_pagamento where pago_em is not null and not (congelado ? 'vans_ganho')), 0,
          'toda semana paga guarda o ganho por van');

-- ================================================================ ninguém pela API
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select * from priv.faturamento_van('00000000-0000-0000-0000-000000000001', '2026-12-01')$$,
                 '42501', null, 'van não executa faturamento_van');
select throws_ok($$select * from priv.ganho_van('00000000-0000-0000-0000-000000000001', '2026-12-01')$$,
                 '42501', null, 'van não executa ganho_van');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select * from priv.ganho_van('00000000-0000-0000-0000-000000000001', '2026-12-01')$$,
                 '42501', null, 'nem o admin chama direto (só pelas funções do resultado)');
select throws_ok($$select * from priv.faturamento_van('00000000-0000-0000-0000-000000000001', '2026-12-01')$$,
                 '42501', null, 'admin também não chama faturamento_van direto');
reset role;
set local role anon;
select throws_ok($$select * from priv.faturamento_van('00000000-0000-0000-0000-000000000001', '2026-12-01')$$,
                 '42501', null, 'anon não executa');

select * from finish();
rollback;
