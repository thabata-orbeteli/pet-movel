-- D-158 · Fatura do cartão: valor por van na linha ("vans": [{van_id, valor}]) vira divisão por_van; estorno fica
-- negativo em cada van; soma diferente, van repetida ou inativa são recusadas; uma van só vira "uma"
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
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2') as van2,
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 3') as van3,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
     and uso <> 'van' and codigo is null and ativa order by nome limit 1) as cat,
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;

-- linha com dois valores: R$ 338,00 na Van 2 e R$ 127,50 na Van 3
create or replace function pg_temp.linha(p_desc text, p_valor numeric, p_cd text, p_vans jsonb) returns jsonb
language sql as $$
  select jsonb_build_object('data', (select mes - 3 from _v), 'descricao', p_desc, 'valor', p_valor, 'cd', p_cd,
    'categoria_id', (select cat from _v), 'vans', p_vans)
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _f as select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v), jsonb_build_array(
  pg_temp.linha('GERADORES 04 DE 04', 465.50, 'D', jsonb_build_array(
    jsonb_build_object('van_id', (select van2 from _v), 'valor', 338), jsonb_build_object('van_id', (select van3 from _v), 'valor', 127.5))),
  pg_temp.linha('ESTORNO PECA', 10, 'C', jsonb_build_array(
    jsonb_build_object('van_id', (select van2 from _v), 'valor', 6), jsonb_build_object('van_id', (select van3 from _v), 'valor', 4))),
  pg_temp.linha('PECA SO DA VAN 3', 50, 'D', jsonb_build_array(jsonb_build_object('van_id', (select van3 from _v), 'valor', 50)))
)) as id;

select is((select divisao from lancamento_financeiro where descricao = 'GERADORES 04 DE 04'), 'por_van', 'dois valores: por_van');
select is((select array_agg(r.valor order by r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'GERADORES 04 DE 04'), array[127.50, 338.00]::numeric[], 'cada van com o seu valor');
select is((select array_agg(r.valor order by r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'ESTORNO PECA'), array[-6.00, -4.00]::numeric[], 'estorno negativo em cada van');
select is((select divisao from lancamento_financeiro where descricao = 'PECA SO DA VAN 3'), 'uma', 'uma van só: "uma"');
select is((select total from fatura_cartao where id = (select id from _f)), 505.50::numeric, 'total = D − C');

select throws_ok(format('select importar_fatura_cartao(%L, %L, %L::jsonb, true)', (select mes from _v), (select hoje + 2 from _v),
  jsonb_build_array(pg_temp.linha('SOMA ERRADA', 100, 'D', jsonb_build_array(
    jsonb_build_object('van_id', (select van2 from _v), 'valor', 60), jsonb_build_object('van_id', (select van3 from _v), 'valor', 30))))),
  '22023', 'Os valores por van precisam somar R$ 100,00: SOMA ERRADA', 'soma diferente do valor é recusada');
select throws_ok(format('select importar_fatura_cartao(%L, %L, %L::jsonb, true)', (select mes from _v), (select hoje + 2 from _v),
  jsonb_build_array(pg_temp.linha('REPETIDA', 100, 'D', jsonb_build_array(
    jsonb_build_object('van_id', (select van2 from _v), 'valor', 50), jsonb_build_object('van_id', (select van2 from _v), 'valor', 50))))),
  '22023', 'Van repetida na divisão: REPETIDA', 'van repetida é recusada');
select throws_ok(format('select importar_fatura_cartao(%L, %L, %L::jsonb, true)', (select mes from _v), (select hoje + 2 from _v),
  jsonb_build_array(pg_temp.linha('VAN DE FORA', 100, 'D', jsonb_build_array(
    jsonb_build_object('van_id', gen_random_uuid(), 'valor', 100))))),
  '22023', 'Escolha uma van ativa: VAN DE FORA', 'van que não é da empresa é recusada');
select throws_ok(format('select importar_fatura_cartao(%L, %L, %L::jsonb, true)', (select mes from _v), (select hoje + 2 from _v),
  jsonb_build_array(pg_temp.linha('VALOR ZERO', 100, 'D', jsonb_build_array(
    jsonb_build_object('van_id', (select van2 from _v), 'valor', 100), jsonb_build_object('van_id', (select van3 from _v), 'valor', 0))))),
  '22023', 'Valor por van inválido: VALOR ZERO', 'valor zero numa van é recusado');

select * from finish();
rollback;
