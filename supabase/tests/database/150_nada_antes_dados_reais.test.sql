-- 1000 · Com dados reais desde uma data, atendimento, caixa e viagem antes dela são recusados; faturas ignoram o antes.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
       'Rex', e.id, 'P' from especie e where e.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão';

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome like 'Banho%' limit 1) as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and uso <> 'mes' and ativa limit 1) as cat,
  priv.hoje() - 20 as antes, priv.hoje() - 5 as depois;
grant select on _v to authenticated;

-- atendimento antigo, de antes de ligar os dados reais (como sobra da fase de testes)
insert into atendimento (empresa_id, data, van_id, cliente_id, ordem)
select '00000000-0000-0000-0000-000000000001', antes, van1, 'c1000000-0000-0000-0000-000000000001', 1 from _v;

update empresa set dados_reais_desde = priv.hoje() - 10 where id = '00000000-0000-0000-0000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok(
  $$select criar_atendimento(jsonb_build_object('data', (select antes from _v), 'van_id', (select van1 from _v),
      'cliente_id', 'c1000000-0000-0000-0000-000000000001'),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))$$,
  '22023', null, 'avulso antes dos dados reais é recusado');
select lives_ok(
  $$select criar_atendimento(jsonb_build_object('data', (select depois from _v), 'van_id', (select van1 from _v),
      'cliente_id', 'c1000000-0000-0000-0000-000000000001'),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))$$,
  'avulso depois dos dados reais continua valendo');
select throws_ok(
  $$update atendimento set data = (select antes from _v) - 1 where data = (select depois from _v)$$,
  '22023', null, 'mudar o dia para antes dos dados reais é recusado');
select lives_ok(
  $$update atendimento set ordem = 2 where data = (select antes from _v)$$,
  'o atendimento antigo continua editável sem mudar o dia');
select throws_ok(
  $$select lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select antes from _v), 'gasto', 10, (select cat from _v),
      null, null, null, null)$$,
  '22023', null, 'caixa antes dos dados reais é recusado');
select is(
  lancar_no_caixa(gen_random_uuid(), (select van1 from _v), (select depois from _v), 'gasto', 10, (select cat from _v),
      null, null, null, null),
  'aplicado', 'caixa depois dos dados reais continua valendo');
select throws_ok(
  $$select registrar_viagem('c1000000-0000-0000-0000-000000000001', (select antes from _v), (select depois from _v), null)$$,
  '22023', null, 'viagem com ida antes dos dados reais é recusada');
-- o mês do atendimento que vale: nos 5 primeiros dias do mês, "hoje - 5" ainda é o mês anterior
select lives_ok(
  $$select gerar_faturas(date_trunc('month', (select depois from _v))::date)$$,
  'faturas do mês geram mesmo com atendimento antigo sem fatura');
select ok(exists (select 1 from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'),
  'a fatura do cliente foi criada');

select * from finish();
rollback;
