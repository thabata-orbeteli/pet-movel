-- Contas fixas do mês seguinte já em Contas a pagar (Thábata 20/12): a geração cria o mês atual e o seguinte, não
-- duplica a conta lançada à mão, a conta do mês seguinte acompanha o cadastro, e a NF de uma despesa pode ser incluída
-- sem pagar.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from categoria_gasto where nome = 'Contador') as cat,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes,
  (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date as prox;
grant select on _v to authenticated;

insert into fornecedor (id, empresa_id, nome, cnpj) values
  ('f0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Contabilidade Teste', '11222333000181'),
  ('f0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'Imobiliária Teste', '11444777000161');

-- contador: nada lançado à mão; aluguel: o do mês seguinte já foi lançado à mão
insert into conta_fixa (id, empresa_id, descricao, fornecedor_id, categoria_id, valor, dia_vencimento, created_at)
select 'cf000000-0000-0000-0000-0000000000b1'::uuid, emp, 'Contador', 'f0000000-0000-0000-0000-0000000000a1'::uuid, cat, 500, 10,
       now() - interval '60 days' from _v
union all
select 'cf000000-0000-0000-0000-0000000000b2', emp, 'Aluguel', 'f0000000-0000-0000-0000-0000000000a2', cat, 1000, 5,
       now() - interval '60 days' from _v;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, vencimento, fornecedor_id)
select emp, prox + 4, prox, cat, 'Aluguel lançado à mão', 1000, 'todas', 'despesa', prox + 4, 'f0000000-0000-0000-0000-0000000000a2' from _v;

select priv.gerar_contas_fixas((select emp from _v));

select is((select count(*)::int from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1'), 7,
          'conta fixa: cria a do mês e as dos 6 meses seguintes');
select is((select vencimento from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select prox from _v)),
          (select prox + 9 from _v), 'a do mês seguinte vence no dia certo');
select is((select count(*)::int from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b2' and conta_fixa_mes = (select prox from _v)), 0,
          'já lançada à mão no mês seguinte: não duplica');
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b2'), 6,
          'aluguel: todas menos a do mês lançado à mão');

select priv.gerar_contas_fixas((select emp from _v));
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id in ('cf000000-0000-0000-0000-0000000000b1', 'cf000000-0000-0000-0000-0000000000b2')), 13, 'rodar de novo não duplica');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- giro do mês atual: das contas fixas, só a do mês seguinte é dívida (contador 500 + aluguel lançado à mão 1000)
reset role;
select is((select sum((x ->> 'boleto')::numeric) from jsonb_array_elements(priv.giro_meses_seguintes((select emp from _v), (select mes from _v))) x),
          1500.00, 'giro: contas fixas de mais de um mês à frente não viram dívida');
-- o Carlos ajustou uma conta lá na frente: o cadastro novo não passa por cima
update lancamento_financeiro set valor = 777 where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select (prox + interval '2 months')::date from _v);
set local role authenticated;

-- reajuste do contador: a do mês seguinte (não paga) acompanha; a do mês atual fica como estava
update conta_fixa set valor = 600, dia_vencimento = 12 where id = 'cf000000-0000-0000-0000-0000000000b1';
select is((select valor from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select prox from _v)),
          600.00::numeric(10,2), 'mês seguinte: valor novo');
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and l.conta_fixa_mes = (select prox from _v)),
          600.00::numeric, 'mês seguinte: divisão pelas vans refeita');
select is((select vencimento from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select prox from _v)),
          (select prox + 11 from _v), 'mês seguinte: dia novo');
select is((select valor from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select mes from _v)),
          500.00::numeric(10,2), 'mês atual não muda');

select is((select valor from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1'
           and conta_fixa_mes = (select (prox + interval '2 months')::date from _v)), 777.00::numeric(10,2), 'valor já ajustado pelo Carlos fica');
select is((select vencimento from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1'
           and conta_fixa_mes = (select (prox + interval '2 months')::date from _v)), (select (prox + interval '2 months')::date + 11 from _v), 'mas o dia novo vale nela');
select is((select valor from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1'
           and conta_fixa_mes = (select (prox + interval '1 month')::date from _v)), 600.00::numeric(10,2), 'as outras acompanham');

-- NF sem pagar
select definir_nf_despesa((select id from lancamento_financeiro
                           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select prox from _v)), ' 1234 ');
select is((select nf from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and conta_fixa_mes = (select prox from _v)),
          '1234', 'inclui a NF sem pagar');

-- desativar: a do mês seguinte sai de Contas a pagar (apagada e solta da conta fixa)
update conta_fixa set ativa = false where id = 'cf000000-0000-0000-0000-0000000000b1';
select is((select count(*)::int from lancamento_financeiro
           where descricao = 'Contador' and apagado_em is not null and conta_fixa_id is null and mes = (select prox from _v)), 1,
          'desativada: a do mês seguinte é apagada');
select is((select count(*)::int from lancamento_financeiro
           where conta_fixa_id = 'cf000000-0000-0000-0000-0000000000b1' and apagado_em is null), 1,
          'desativada: a do mês atual continua');
reset role;

-- pagamento sem fornecedor escolhido, mas com o CNPJ de um fornecedor que não emite NF: não fica destacado
insert into fornecedor (empresa_id, nome, cnpj, usa_recibo, sem_nf_texto)
values ('00000000-0000-0000-0000-000000000001', 'Estacionamento Teste', '11555999000102', true, 'Recibo');
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, cnpjs)
select emp, mes, mes, cat, 'Estacionamento', 30, 'todas', 'despesa', '11555999000102' from _v;
set local role authenticated;
select is((select (x ->> 'sem_nf') || ' ' || (x ->> 'nf') || ' ' || (x ->> 'fornecedor_sem_nf')
           from jsonb_array_elements(pagamentos_contador((select mes from _v)) -> 'linhas') x where x ->> 'descricao' = 'Estacionamento'),
          'false Recibo true', 'CNPJ de fornecedor que não emite NF: sai o texto dele, sem destaque');
reset role;

select * from finish();
rollback;
