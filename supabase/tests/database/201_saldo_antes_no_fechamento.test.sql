-- U110: saldo de antes do sistema (ficha do cliente) continua na fatura e no em aberto do Fechamento
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
-- 1: sem atendimento no mês; 2: com atendimento ainda agendado no mês (mês em andamento)
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Sem banho', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Agendada', '09010000');
insert into atendimento (empresa_id, data, van_id, cliente_id, situacao)
select '00000000-0000-0000-0000-000000000001', priv.hoje(), (select id from van where nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000002', 'agendado';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- um saldo antes de gerar as faturas e outros depois, de vários meses
select ajustar_fatura('c1000000-0000-0000-0000-000000000001', (now() at time zone 'America/Sao_Paulo')::date, 150, 'Saldo de novembro de 2026');
select gerar_faturas((now() at time zone 'America/Sao_Paulo')::date);
select ajustar_fatura('c1000000-0000-0000-0000-000000000001', (now() at time zone 'America/Sao_Paulo')::date, 50, 'Saldo de outubro de 2026');
select ajustar_fatura('c1000000-0000-0000-0000-000000000002', (now() at time zone 'America/Sao_Paulo')::date, 80, 'Saldo de 2025');
select gerar_faturas((now() at time zone 'America/Sao_Paulo')::date);
set constraints all immediate;

create temp view f as select fa.*, (em_aberto_faturas(array[fa.id]) ->> fa.id::text)::numeric as aberto from public.fatura fa;
select is((select total from f where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 200.00, 'gerar as faturas mantém os saldos de vários meses');
select is((select aberto from f where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 200.00, 'cliente sem banho no mês aparece em aberto pelo saldo');
select is((select aberto from f where cliente_id = 'c1000000-0000-0000-0000-000000000002'), 80.00, 'cliente com banho agendado também');
select is((select bloqueada from f where cliente_id = 'c1000000-0000-0000-0000-000000000002'), true, 'e continua como mês em andamento');
select is((resumo_fechamento((now() at time zone 'America/Sao_Paulo')::date) ->> 'a_cobrar')::numeric, 280.00, 'a cobrar do Fechamento soma os saldos');
select is((resumo_fechamento((now() at time zone 'America/Sao_Paulo')::date) ->> 'faturado')::numeric, 0.00, 'saldo de antes não vira faturamento do mês');

select * from finish();
rollback;
