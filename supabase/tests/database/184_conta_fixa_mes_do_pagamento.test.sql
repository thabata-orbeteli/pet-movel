-- Conta fixa paga antes do vencimento conta no mês do pagamento (Thábata 19/12), sem a geração do dia 1º criar a
-- conta do mês de novo; a previsão do mês não a conta como "prevista".
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from categoria_gasto where nome = 'Contador') as cat,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;

insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, dia_vencimento, created_at)
select 'cf000000-0000-0000-0000-0000000000aa', emp, 'Aluguel', cat, 1000, 28, now() - interval '60 days' from _v;
select priv.gerar_contas_fixas((select emp from _v));
select is((select mes from lancamento_financeiro where descricao = 'Aluguel' and conta_fixa_mes = (select mes from _v)), (select mes from _v), 'nasce no mês do vencimento');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
-- pago no fim do mês anterior (o Carlos marca depois, com a data em que pagou)
select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Aluguel' and conta_fixa_mes = (select mes from _v)), (select mes - 2 from _v), 'pix');
select is((select mes from lancamento_financeiro where descricao = 'Aluguel' and conta_fixa_mes = (select mes from _v)), (select (mes - interval '1 month')::date from _v),
          'paga antes: mês do pagamento');
select is((select conta_fixa_mes from lancamento_financeiro where descricao = 'Aluguel' and conta_fixa_mes = (select mes from _v)), (select mes from _v),
          'continua sendo a conta deste mês');
reset role;

select priv.gerar_contas_fixas((select emp from _v));
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000aa'), 7,
          'a geração não cria a conta de novo (fica uma por mês, até 6 meses à frente)');
select throws_ok($$insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, valor, divisao, tipo, vencimento, conta_fixa_id)
                   select emp, mes + 27, mes, cat, 1000, 'todas', 'despesa', mes + 27, 'cf000000-0000-0000-0000-0000000000aa' from _v$$,
                 '23505', null, 'uma conta por conta fixa e mês');

select * from finish();
rollback;
