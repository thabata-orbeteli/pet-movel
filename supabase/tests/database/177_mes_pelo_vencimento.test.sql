-- Despesa conta no mês do vencimento; paga antes, no mês do pagamento; paga atrasada, continua no do vencimento;
-- conta fixa e compra do cartão ficam como estão; mês fechado não perde nem ganha despesa (Thábata 18/12/2026)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from categoria_gasto where nome = 'Contador') as cat,
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- lançada hoje, vence no mês que vem: vai para o mês que vem
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select cat from _v), 'Toalhas', 196.56, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Toalhas'),
  (select (mes + interval '1 month')::date + 6 from _v), null, 'boleto', null, null);
select is((select mes from lancamento_financeiro where descricao = 'Toalhas'), (select (mes + interval '1 month')::date from _v),
          'a pagar: mês do vencimento');
select is((select count(*)::int from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'Toalhas'), 3, 'a divisão pelas vans vai junto');

-- paga antes do vencimento: volta para o mês do pagamento
select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Toalhas'), (select hoje from _v), 'pix', null);
select is((select mes from lancamento_financeiro where descricao = 'Toalhas'), (select mes from _v),
          'paga antes: mês do pagamento');

-- vence este mês e é paga no mês que vem: continua neste mês
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select cat from _v), 'DAS atrasado', 100, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'DAS atrasado'),
  (select hoje from _v), (select (mes + interval '1 month')::date + 2 from _v), 'pix', null, null);
select is((select mes from lancamento_financeiro where descricao = 'DAS atrasado'), (select mes from _v),
          'paga depois do vencimento: continua no mês do vencimento');

-- sem vencimento, paga no mês que vem: mês do pagamento
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select cat from _v), 'Paga depois', 50, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Paga depois'),
  null, (select (mes + interval '1 month')::date + 1 from _v), 'pix', null, null);
select is((select mes from lancamento_financeiro where descricao = 'Paga depois'), (select (mes + interval '1 month')::date from _v),
          'sem vencimento: mês do "paga em"');

-- receita avulsa não muda
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), null, 'Receita', 30, 'todas', null, null, 'receita');
select is((select mes from lancamento_financeiro where descricao = 'Receita'), (select mes from _v), 'receita avulsa não muda');

-- mês de destino fechado: a despesa fica onde está
reset role;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em) select emp, (mes + interval '2 months')::date, 'fechado', now() from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select cat from _v), 'Longe', 70, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Longe'),
  (select (mes + interval '2 months')::date + 4 from _v), null, 'boleto', null, null);
select is((select mes from lancamento_financeiro where descricao = 'Longe'), (select mes from _v),
          'não entra em mês fechado');

-- mês de origem fechado: pagar é livre, mas a despesa não sai dele
reset role;
update mes_financeiro set situacao = 'aberto', fechado_em = null where mes = (select (mes + interval '2 months')::date from _v);
update lancamento_financeiro set mes = mes where descricao = 'Longe';
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em) select emp, (mes + interval '2 months')::date, 'fechado', now() from _v
on conflict (empresa_id, mes) do update set situacao = 'fechado', fechado_em = now();
select is((select mes from lancamento_financeiro where descricao = 'Longe'), (select (mes + interval '2 months')::date from _v),
          'reaberto o destino, a despesa vai para o mês do vencimento');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Longe'), (select hoje from _v), 'pix', null);
select is((select mes from lancamento_financeiro where descricao = 'Longe'), (select (mes + interval '2 months')::date from _v),
          'paga antes, mas o mês do vencimento está fechado: não sai dele');

select * from finish();
rollback;
