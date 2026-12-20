-- Juntar clientes com fatura no mesmo mês junta as faturas (Thábata 20/12): antes dava "junte as faturas antes".
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana Fica', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Ana Sai', '09010000');

-- mesmo mês nos dois; o repetido também tem o mês anterior (só ele)
insert into fatura (id, empresa_id, cliente_id, mes, total, ajustes) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
   date_trunc('month', priv.hoje())::date, 50, 50),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002',
   date_trunc('month', priv.hoje())::date, 30, 30),
  ('f1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002',
   (date_trunc('month', priv.hoje()) - interval '1 month')::date, 10, 10);
insert into fatura_ajuste (empresa_id, fatura_id, valor, motivo) values
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 50, 'saldo antigo'),
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 30, 'saldo antigo'),
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000003', 10, 'saldo antigo');
insert into pagamento (empresa_id, fatura_id, valor, data, origem, conferido_em, conferido_por) values
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 20, priv.hoje(), 'carlos',
   now(), 'a0000000-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((juntar_clientes('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002') ->> 'faturas_juntadas')::int,
          1, 'junta mesmo com fatura no mesmo mês nos dois');
select is((select count(*)::int from cliente where id = 'c1000000-0000-0000-0000-000000000002'), 0, 'o repetido sai');
select is((select count(*)::int from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 2,
          'uma fatura por mês: a do mês igual virou uma só; o mês só do repetido vem junto');
select is((select id from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = date_trunc('month', priv.hoje())::date),
          'f1000000-0000-0000-0000-000000000001'::uuid, 'fica a fatura (e o link) de quem fica');
select is((select (ajustes, total) from fatura where id = 'f1000000-0000-0000-0000-000000000001'),
          (80.00::numeric(12,2), 80.00::numeric(12,2)), 'ajustes dos dois somam no total');
select is((select count(*)::int from pagamento where fatura_id = 'f1000000-0000-0000-0000-000000000001'), 1,
          'o pagamento do repetido passa para a fatura que fica');
select is((select saldo_anterior from fatura where id = 'f1000000-0000-0000-0000-000000000001'), 10.00::numeric(12,2),
          'o mês anterior do repetido entra no saldo anterior');
select is(saldo_fatura('f1000000-0000-0000-0000-000000000001'), 70.00::numeric, 'em aberto: 10 + 80 − 20');
select is((select situacao from fatura where id = 'f1000000-0000-0000-0000-000000000001'), 'paga_parcial',
          'situação refeita com o pagamento');

select * from finish();
rollback;
