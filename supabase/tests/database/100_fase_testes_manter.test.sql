-- Fase de testes: "Apagar todos os lançamentos" mantém os tipos escolhidos (Thábata 09/12). A despesa mantida fica
-- com a divisão por van; o resto sai; tipo desconhecido ou cadastro na lista dá erro; tipo mantido que depende de
-- lançamento apagado trava tudo.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001') as v1,
  (select id from categoria_gasto where nome = 'Contador' and empresa_id = '00000000-0000-0000-0000-000000000001') as contador;
grant select on _v to authenticated;

insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao)
select ('1f000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-11-10', '2026-11-01', contador, 'Despesa ' || n, 90, 'todas'
from _v, generate_series(1, 2) n;
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, '1f000000-0000-0000-0000-000000000001', v1, 90 from _v;
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente 1', '09010000' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-11-05', v1, 'c1000000-0000-0000-0000-000000000001', 1, 'agendado' from _v;

select ok(not has_function_privilege('anon', 'public.apagar_lancamentos(text, text[])', 'execute'), 'anon não executa');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok($$select * from apagar_lancamentos('APAGAR', array['banana'])$$, '22023', 'Tipo de lançamento desconhecido: banana',
  'tipo desconhecido');
select throws_ok($$select * from apagar_lancamentos('APAGAR', array['cliente'])$$, '22023', null, 'cadastro não entra na lista');
select throws_ok($$select * from apagar_lancamentos('APAGAR', array['lancamento_rateio'])$$, '22023', null,
  'parte interna não entra na lista (vai com o tipo de cima)');
select is((select count(*)::int from atendimento), 1, 'erro não apagou nada');

create temporary table _ap as select * from apagar_lancamentos('APAGAR', array['lancamento_financeiro']);
select is((select count(*)::int from lancamento_financeiro), 2, 'as despesas mantidas ficam');
select is((select count(*)::int from lancamento_rateio), 1, 'a divisão por van da despesa mantida fica');
select ok(not exists (select 1 from atendimento) and exists (select 1 from cliente), 'o resto sai; cadastros ficam');
select ok(not exists (select 1 from _ap where tabela in ('lancamento_financeiro', 'lancamento_rateio')),
  'o resumo não lista o que foi mantido');

select * from finish();
rollback;
