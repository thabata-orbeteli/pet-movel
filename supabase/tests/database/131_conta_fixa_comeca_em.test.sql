-- U55 · Conta fixa com "começa em": não gera nem prevê conta antes do mês escolhido; sem ele, regra de antes
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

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

-- cadastrada hoje, vence no último dia (ainda não passou), mas começa só no mês seguinte
insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, dia_vencimento, comeca_em)
select 'cf000000-0000-0000-0000-000000000001', emp, 'Aluguel', cat, 500, 31, prox from _v;
-- mesma situação sem "começa em": gera neste mês, como antes
insert into conta_fixa (id, empresa_id, descricao, categoria_id, valor, dia_vencimento)
select 'cf000000-0000-0000-0000-000000000002', emp, 'Internet', cat, 100, 31 from _v;

select throws_ok($$insert into conta_fixa (empresa_id, descricao, categoria_id, valor, dia_vencimento, comeca_em)
                   select emp, 'X', cat, 10, 5, mes + 3 from _v$$, '23514', null, 'começa em é sempre dia 1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lives_ok($$select atualizar_contas_a_pagar()$$, 'admin atualiza as contas a pagar');
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000001' and conta_fixa_mes = (select mes from _v)), 0,
          'com começa em no mês seguinte: não gera a deste mês');
select is((select count(*)::int from lancamento_financeiro where conta_fixa_id = 'cf000000-0000-0000-0000-000000000002' and conta_fixa_mes = (select mes from _v)), 1,
          'sem começa em: gera a deste mês como antes');
select is((select count(*)::int from jsonb_array_elements(previsao_proximo_mes((select mes from _v))->'contas') c
           where c->>'descricao' = 'Aluguel'), 0, 'previsão deste mês não mostra a conta');
select is((select count(*)::int from jsonb_array_elements(previsao_proximo_mes((select prox from _v))->'contas') c
           where c->>'descricao' = 'Aluguel'), 1, 'previsão do mês do começa em mostra a conta');

-- chega o mês do "começa em": gera
reset role;
update conta_fixa set comeca_em = (select mes from _v) where id = 'cf000000-0000-0000-0000-000000000001';
select is(priv.gerar_contas_fixas('00000000-0000-0000-0000-000000000001'), 1, 'no mês do começa em gera a conta');

select * from finish();
rollback;
