-- Editar despesa em Despesas (Thábata 19/12): salvar_lancamento com o id muda só ela, o pagamento vai junto (e a
-- regra do mês do vencimento vale na edição); várias NFs (até 200 letras) ao editar e ao pagar.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  (select id from categoria_gasto where nome = 'Contador') as cat,
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select cat from _v), 'Boleto', 90, 'todas');
-- a tela edita: mesmo id, outra descrição e outro valor; depois o pagamento com vencimento no mês que vem
create temporary table _id as select id from lancamento_financeiro where descricao = 'Boleto';
select is(salvar_lancamento((select id from _id), (select hoje from _v),
            (select mes from _v), (select cat from _v), 'Boleto corrigido', 120, 'todas'),
          (select id from _id), 'editar devolve o mesmo lançamento');
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'Boleto corrigido'), 120::numeric, 'a divisão pelas vans é refeita com o valor novo');

select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Boleto corrigido'),
  (select (mes + interval '1 month')::date + 4 from _v), null, 'boleto', null,
  '000111, 000112, 000113, 000114, 000115, 000116, 000117, 000118, 000119');
select is((select mes from lancamento_financeiro where descricao = 'Boleto corrigido'), (select (mes + interval '1 month')::date from _v),
          'editada com vencimento no mês que vem: vai para o mês que vem');
select is((select length(nf) from lancamento_financeiro where descricao = 'Boleto corrigido'), 70, 'NF com mais de 60 letras ao editar');

-- editar de novo (o mês agora é o do vencimento) tirando o vencimento: volta para o mês da data
select salvar_lancamento((select id from lancamento_financeiro where descricao = 'Boleto corrigido'), (select hoje from _v),
  (select (mes + interval '1 month')::date from _v), (select cat from _v), 'Boleto corrigido', 120, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Boleto corrigido'),
  null, null, 'pix', null, null);
select is((select mes from lancamento_financeiro where descricao = 'Boleto corrigido'), (select mes from _v),
          'sem vencimento: paga na data, no mês da data');

-- pagar com várias NFs
select salvar_lancamento(null, (select hoje from _v), (select mes from _v), (select cat from _v), 'Conta', 50, 'todas');
select definir_pagamento_lancamento((select id from lancamento_financeiro where descricao = 'Conta'),
  (select hoje from _v), null, null, null, null);
select marcar_conta_paga((select id from lancamento_financeiro where descricao = 'Conta'), (select hoje from _v), 'pix',
  '000111, 000112, 000113, 000114, 000115, 000116, 000117, 000118, 000119');
select is((select length(nf) from lancamento_financeiro where descricao = 'Conta'), 70, 'NF com mais de 60 letras ao pagar');

select * from finish();
rollback;
