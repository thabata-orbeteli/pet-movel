-- U35 · Notas fiscais do mês: competência (finalizado, pago ou não), uma nota por cliente marcado, nota sem tomador com
-- o restante, ajuste de fatura fora, marcado sem CPF com aviso, marcado sem serviço fora; só o admin
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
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
  (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to authenticated;

-- 1 Ana (PF), 2 Empresa Bia (PJ, nome da nota), 3 Cris (marcada sem CPF), 4 Davi (não marcado),
-- 5 Eva (marcada, sem serviço no mês), 6 Fábio (marcou e desmarcou: não emite)
insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000'
from _v, (values (1, 'Ana'), (2, 'Bia'), (3, 'Cris'), (4, 'Davi'), (5, 'Eva'), (6, 'Fábio')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 6) n;
insert into cliente_nf (empresa_id, cliente_id, emite_nf, nf_documento, nf_nome)
select emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emite, doc, nome
from _v, (values (1, true, '52998224725', null), (2, true, '11222333000181', 'Bia Pet Ltda'), (3, true, null, null),
                 (5, true, '52998224725', null), (6, false, '52998224725', null)) x(n, emite, doc, nome);

create function pg_temp.at(p_n int, p_cli int, p_data date, p_sit text, p_valor numeric, p_feito boolean) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, v1,
         ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_n, p_sit::situacao_atendimento,
         case when p_sit = 'finalizado' then now() end from _v;
  with i as (
    insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
    select emp, ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
           ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, banho, p_feito
    from _v returning id, empresa_id)
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original) select empresa_id, id, p_valor, p_valor from i
$$;

select pg_temp.at(1, 1, '2026-11-03', 'finalizado', 60, true);
select pg_temp.at(2, 1, '2026-11-17', 'finalizado', 60, true);
select pg_temp.at(3, 2, '2026-11-05', 'finalizado', 90, true);   -- não pago: conta (competência)
select pg_temp.at(4, 2, '2026-11-12', 'finalizado', 20, false);  -- serviço desmarcado: fora
select pg_temp.at(5, 3, '2026-11-06', 'finalizado', 70, true);
select pg_temp.at(6, 4, '2026-11-07', 'finalizado', 80, true);   -- não marcado: vai para a nota sem tomador
select pg_temp.at(7, 5, '2026-11-08', 'cancelado', 50, null);    -- Eva: cancelado fora
select pg_temp.at(8, 5, '2026-10-30', 'finalizado', 50, true);   -- Eva: outubro fora
select pg_temp.at(9, 6, '2026-11-09', 'finalizado', 40, true);   -- Fábio desmarcado: sem tomador

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-10-01');
select gerar_faturas('2026-11-01');
select ajustar_fatura('c1000000-0000-0000-0000-000000000001', '2026-11-01', -30, 'cortesia');
select ajustar_fatura('c1000000-0000-0000-0000-000000000004', '2026-11-01', 200, 'saldo antigo');

create temporary table _r as select notas_fiscais_mes('2026-11-20') as r, relatorio_geral('2026-11-01') as g;

select is((select (r ->> 'total')::numeric from _r), 400::numeric, 'total = finalizados do mês, pago ou não; ajustes fora');
select is((select (r ->> 'total')::numeric from _r), (select (g -> 'atual' ->> 'faturamento')::numeric from _r),
          'o mesmo faturamento dos Números gerais');
select is((select jsonb_agg(x ->> 'nome') from _r, jsonb_array_elements(r -> 'notas') x), '["Ana", "Bia Pet Ltda", "Cris"]'::jsonb,
          'uma nota por cliente marcado com serviço no mês; sem serviço, não marcado e desmarcado ficam fora');
select is((select x - 'cliente_id' from _r, jsonb_array_elements(r -> 'notas') x where x ->> 'nome' = 'Ana'),
          '{"nome": "Ana", "documento": "52998224725", "tipo": "PF", "sem_cpf": false, "valor": 120.00}'::jsonb,
          'PF: soma do mês do cliente, sem o desconto da fatura');
select is((select x - 'cliente_id' from _r, jsonb_array_elements(r -> 'notas') x where x ->> 'nome' = 'Bia Pet Ltda'),
          '{"nome": "Bia Pet Ltda", "documento": "11222333000181", "tipo": "PJ", "sem_cpf": false, "valor": 90.00}'::jsonb,
          'PJ com o nome da nota; atendimento não pago conta, serviço desmarcado não');
select is((select x - 'cliente_id' from _r, jsonb_array_elements(r -> 'notas') x where x ->> 'nome' = 'Cris'),
          '{"nome": "Cris", "documento": null, "tipo": null, "sem_cpf": true, "valor": 70.00}'::jsonb, 'marcado sem CPF aparece com aviso');
select is((select (r ->> 'sem_tomador')::numeric from _r), 80::numeric + 40, 'nota sem tomador = total − individuais');
select is((select (r ->> 'mes') from _r), '2026-11-01', 'mês pelo primeiro dia');
select is((select notas_fiscais_mes('2026-09-01') ->> 'sem_tomador')::numeric, 0::numeric, 'mês sem atendimento: tudo zero');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select notas_fiscais_mes('2026-11-01')$$, '42501', null, 'a van não chama');

select * from finish();
rollback;
