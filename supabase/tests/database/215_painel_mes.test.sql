-- U117 · Painel, visão Mês: mês contra mês anterior até o mesmo dia, categorias acima da média, clientes e a receber
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);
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
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Vans › Combustível') as combustivel,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'Cliente ' || n, '09010000' from _v, generate_series(1, 3) n;

-- novembro: clientes 1 e 2; dezembro: 1 e 3 (3 é novo). 2027 não conta: depois do "hoje" do teste
insert into atendimento (empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select emp, d, van1, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, o, 'finalizado', now()
from _v, (values ('2026-11-10'::date, 1, 1), ('2026-11-11', 2, 1), ('2026-12-02', 1, 1), ('2026-12-03', 3, 1)) x(d, c, o);

-- faturas: 1 deve 60 de novembro; 2 pagou tudo; 3 só tem a de dezembro (aberta, não atrasada)
insert into fatura (id, empresa_id, cliente_id, mes, total)
select ('fa000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, m, t
from _v, (values (1, '2026-11-01'::date, 100), (2, '2026-11-01', 80), (3, '2026-12-01', 50)) x(n, m, t);
insert into pagamento (empresa_id, fatura_id, valor, data, origem)
select emp, ('fa000000-0000-0000-0000-00000000000' || n)::uuid, v, d, 'carlos'
from _v, (values (1, 40, '2026-12-05'::date), (2, 50, '2026-11-20'), (2, 30, '2026-11-28')) x(n, v, d);

-- saídas pagas: combustível 100 em outubro, 100 em novembro (mais 500 no dia 28, depois do corte) e 150 em dezembro;
-- contador 90 nos dois meses (na média); conta ainda não paga e retirada do sócio ficam fora
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, valor, divisao, pago_em, vencimento)
select emp, d, date_trunc('month', d)::date, case when c = 'comb' then combustivel else contador end, v, 'todas', p, d
from _v, (values ('2026-10-10'::date, 'comb', 100, '2026-10-10'::date), ('2026-11-10', 'comb', 100, '2026-11-10'),
                 ('2026-11-28', 'comb', 500, '2026-11-28'), ('2026-12-10', 'comb', 150, '2026-12-10'),
                 ('2026-10-05', 'cont', 90, '2026-10-05'), ('2026-11-05', 'cont', 90, '2026-11-05'), ('2026-12-05', 'cont', 90, '2026-12-05'),
                 ('2026-12-20', 'cont', 999, null)) x(d, c, v, p);
insert into retirada_mes (empresa_id, mes, valor, pro_labore) select emp, '2026-12-01', 5000, 1000 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _p as select painel_mes('2026-12-23') as p;

select is((select p ->> 'mes' from _p), '2026-12-01', 'mês do dia');
select is((select (p ->> 'dia')::int from _p), 23, 'até o dia 23');
select is((select (p ->> 'entradas')::numeric from _p), 40::numeric, 'entradas de dezembro = pagamentos recebidos');
select is((select (p ->> 'entradas_anterior')::numeric from _p), 50::numeric, 'novembro só até o dia 23 (os 30 do dia 28 ficam fora)');
select is((select (p ->> 'saidas')::numeric from _p), 240::numeric, 'saídas = só o que foi pago; sem a retirada do sócio');
select is((select (p ->> 'saidas_anterior')::numeric from _p), 190::numeric, 'saídas de novembro até o dia 23');
select is((select (p ->> 'meses_media')::int from _p), 2, 'média só com os meses que têm saída (setembro vazio não conta)');
select is((select p -> 'acima_da_media' from _p),
          '[{"categoria": "Vans › Combustível", "valor": 150, "media": 100}]'::jsonb, 'só combustível passou da média em mais de 10%');
select is((select (p #>> '{clientes,atendidos}')::int from _p), 2, 'clientes atendidos no mês');
select is((select (p #>> '{clientes,novos}')::int from _p), 1, 'novo = primeiro banho neste mês');
select is((select (p #>> '{clientes,media}')::int from _p), 2, 'média de clientes por mês');
select is((select (p #>> '{a_receber,total}')::numeric from _p), 110::numeric, 'a receber = 60 de novembro + 50 de dezembro');
select is((select (p #>> '{a_receber,atrasados}')::int from _p), 1, 'atrasado = deve de mês que já passou');
select is((select painel_mes('2026-10-15') #>> '{clientes,novos}'), null, 'sem atendimento antes do mês, não diz quem é novo');
select is((select painel_mes('2026-10-15') ->> 'entradas_anterior'), null, 'mês anterior sem movimento: sem comparação');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select painel_mes('2026-12-23')$$, '42501', null, 'van não vê o dinheiro do mês');

select * from finish();
rollback;
