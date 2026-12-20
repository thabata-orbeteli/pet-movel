-- Pedido das Pendências sai sozinho com atendimento avulso do cliente (Tata 20/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as v1;

insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000'
from _v, (values (1, 'Ana'), (2, 'Bia')) x(n, nome);

insert into pedido_encaixe (id, empresa_id, cliente_id, pedido, data_pedido)
select ('d1000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, p, d::date
from _v, (values (1, 1, 'banho extra', '2026-12-10'), (2, 1, 'tosa no Natal', '2026-12-15'), (3, 2, 'quer quinzenal', '2026-12-20')) x(n, c, p, d);

-- Ana: avulso em 12/12 dá baixa só no pedido mais antigo feito até esse dia
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-12-12', v1, 'c1000000-0000-0000-0000-000000000001', 'manual' from _v;
select is((select situacao::text || ':' || atendimento_id::text from pedido_encaixe where id = 'd1000000-0000-0000-0000-000000000001'),
  'encaixado:a1000000-0000-0000-0000-000000000001', 'avulso dá baixa no pedido mais antigo do cliente');
select is((select situacao::text from pedido_encaixe where id = 'd1000000-0000-0000-0000-000000000002'),
  'aberto', 'pedido feito depois do dia do atendimento continua aberto');

-- Bia: agenda fixa (projetado) não dá baixa; avulso antes do pedido também não
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000002', emp, '2026-12-22', v1, 'c1000000-0000-0000-0000-000000000002', 'projetado' from _v;
select is((select situacao::text from pedido_encaixe where id = 'd1000000-0000-0000-0000-000000000003'),
  'aberto', 'atendimento da agenda fixa não dá baixa');
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000003', emp, '2026-12-18', v1, 'c1000000-0000-0000-0000-000000000002', 'manual' from _v;
select is((select situacao::text from pedido_encaixe where id = 'd1000000-0000-0000-0000-000000000003'),
  'aberto', 'avulso antes do dia do pedido não dá baixa');
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000004', emp, '2026-12-23', v1, 'c1000000-0000-0000-0000-000000000002', 'manual' from _v;
select is((select atendimento_id from pedido_encaixe where id = 'd1000000-0000-0000-0000-000000000003'),
  'a1000000-0000-0000-0000-000000000004'::uuid, 'avulso depois do pedido dá baixa');

select * from finish();
rollback;
