-- Faturamento por cliente: valor do mês, em aberto e se já pagou (Tata 21/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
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
  (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to authenticated;

insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
select 'cd000000-0000-0000-0000-000000000001', emp, 'Swiss Park', '09010000', 'Rua A', '1', 'Centro', 'SAO BERNARDO DO CAMPO' from _v;
insert into cliente (id, empresa_id, nome, cep, condominio_id, apto)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000',
       case when n = 1 then 'cd000000-0000-0000-0000-000000000001'::uuid end, case when n = 1 then '622' end
from _v, (values (1, 'Ana'), (2, 'Bia'), (3, 'Cris'), (4, 'Duda')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 4) n;

-- atendimento n do cliente c com um banho de valor v (nulo = sem preço)
create function pg_temp.at(p_n int, p_cli int, p_data date, p_sit text, p_valor numeric) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, v1,
         ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_n, p_sit::situacao_atendimento,
         case when p_sit = 'finalizado' then (p_data + time '11:00') at time zone 'America/Sao_Paulo' end
  from _v;
  insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
  select ('d1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp,
         ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
         ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, banho, case when p_sit = 'finalizado' then true end
  from _v;
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  select emp, ('d1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, p_valor, p_valor
  from _v where p_valor is not null;
$$;

select pg_temp.at(1, 1, '2026-11-05', 'finalizado', 100);  -- Ana: dois finalizados e um ainda agendado
select pg_temp.at(2, 1, '2026-11-19', 'finalizado', 50);
select pg_temp.at(3, 1, '2026-11-26', 'agendado', null);
select pg_temp.at(4, 2, '2026-11-06', 'finalizado', 120);  -- Bia: com desconto e pagamento em parte
select pg_temp.at(5, 3, '2026-10-20', 'finalizado', 80);   -- Cris: outubro não pago
select pg_temp.at(6, 3, '2026-11-17', 'finalizado', 90);
select pg_temp.at(7, 3, '2026-11-18', 'finalizado', null); -- e um serviço sem preço
select pg_temp.at(8, 4, '2026-11-03', 'cancelado', null);  -- Duda: só cancelado

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create function pg_temp.linha(p_nome text) returns jsonb language sql as $$
  select x from jsonb_array_elements(relatorio_faturamento_clientes('2026-11-01') -> 'clientes') x
  where x -> 'cliente' ->> 'nome' = p_nome
$$;

select is(pg_temp.linha('Ana') ->> 'situacao', 'sem_fatura', 'antes de gerar as faturas, não diz que está pago nem em aberto');
select gerar_faturas('2026-10-01');
select gerar_faturas('2026-11-01');
select ajustar_fatura('c1000000-0000-0000-0000-000000000002', '2026-11-01', -20, 'Desconto');
select registrar_pagamento((pg_temp.linha('Ana') ->> 'fatura_id')::uuid, 150);
select registrar_pagamento((pg_temp.linha('Bia') ->> 'fatura_id')::uuid, 40);

select is((select jsonb_agg((x -> 'cliente' ->> 'nome') || ' ' || (x ->> 'valor')::numeric::int)
           from jsonb_array_elements(relatorio_faturamento_clientes('2026-11-01') -> 'clientes') x),
          '["Ana 150", "Bia 120", "Cris 90"]'::jsonb, 'do maior para o menor, só quem teve atendimento finalizado');
select is(pg_temp.linha('Ana') ->> 'situacao', 'pago', 'pagou tudo: pago, mesmo com atendimento ainda agendado no mês');
select is(pg_temp.linha('Bia') - 'cliente' - 'cliente_id' - 'fatura_id',
          '{"atendimentos": 1, "valor": 120, "sem_preco": 0, "em_aberto": 60, "a_conferir": false, "situacao": "parte"}'::jsonb,
          'pagou parte: falta o resto da fatura (com o desconto); o valor do mês é só dos serviços');
select is(pg_temp.linha('Cris') - 'cliente' - 'cliente_id' - 'fatura_id',
          '{"atendimentos": 2, "valor": 90, "sem_preco": 1, "em_aberto": 170, "a_conferir": false, "situacao": "aberto"}'::jsonb,
          'não pagou: em aberto junta o mês anterior; avisa o serviço sem preço');
select is((select sum((x ->> 'valor')::numeric) from jsonb_array_elements(relatorio_faturamento_clientes('2026-11-01') -> 'clientes') x),
          (relatorio_geral('2026-11-01') -> 'atual' ->> 'faturamento')::numeric, 'a soma bate com o faturamento de Números do mês');
select is(pg_temp.linha('Ana') -> 'cliente' -> 'condominio' ->> 'nome', 'Swiss Park', 'vem com o endereço');
select throws_ok($$select relatorio_faturamento_clientes(null)$$, '22023', null, 'sem mês, recusa');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_faturamento_clientes('2026-11-01')$$, '42501', null, 'van não chama');
reset role;

select * from finish();
rollback;
