-- T68 · Parcelas de cartão: uma linha por mês com "k/n", centavos na 1ª, virada de ano, apagar esta e as seguintes
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) as cat;
grant select on _v to authenticated;

create function pg_temp.rateio(p_id uuid) returns table (van text, valor numeric) language sql as $$
  select vn.nome, r.valor from lancamento_rateio r join van vn on vn.id = r.van_id where r.lancamento_id = p_id order by vn.nome $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create function pg_temp.parc(p uuid) returns table (n int, mes date, valor numeric) language sql as $$
  select parcela_numero, mes, valor from lancamento_financeiro
  where parcela_grupo = (select parcela_grupo from lancamento_financeiro where id = p) and apagado_em is null
  order by parcela_numero $$;

-- dezembro de 2027 (mês aberto) → vira o ano
create temporary table _l (nome text, id uuid);
insert into _l select 'cartao', salvar_lancamento(null, '2027-11-20', '2027-11-01', cat, 'Pneus', 100.01, 'todas', null, null, 'despesa', 4) from _v;
select results_eq($$select * from pg_temp.parc((select id from _l where nome = 'cartao'))$$,
  $$values (1, '2027-11-01'::date, 25.01::numeric), (2, '2027-12-01', 25.00), (3, '2028-01-01', 25.00), (4, '2028-02-01', 25.00)$$,
  'R$ 100,01 em 4: 25,01 + 25 + 25 + 25, um mês por parcela, dezembro → janeiro vira o ano');
select is((select parcela_numero || '/' || parcela_total from lancamento_financeiro
           where parcela_grupo = (select parcela_grupo from lancamento_financeiro where id = (select id from _l)) and mes = '2027-12-01'),
          '2/4', 'a 2ª aparece no mês seguinte como 2/4');
select is((select data from lancamento_financeiro where parcela_grupo = (select parcela_grupo from lancamento_financeiro where id = (select id from _l))
           and parcela_numero = 3), '2028-01-20'::date, 'a data também avança um mês por parcela');
select is((select sum(r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.parcela_grupo = (select parcela_grupo from lancamento_financeiro where id = (select id from _l))), 100.01::numeric,
          'rateio das parcelas soma o total');
select is((select count(distinct (descricao, categoria_id, divisao)) from lancamento_financeiro
           where parcela_grupo = (select parcela_grupo from lancamento_financeiro where id = (select id from _l))), 1::bigint,
          'mesma descrição, categoria e divisão');

-- por van: cada van dividida, centavos na 1ª
insert into _l select 'porvan', salvar_lancamento(null, '2027-11-20', '2027-11-01', cat, 'Seguro', 30.02, 'por_van',
                 array[van1, van2], array[10.01, 20.01], 'despesa', 3) from _v;
select results_eq($$select * from pg_temp.parc((select id from _l where nome = 'porvan'))$$,
  $$values (1, '2027-11-01'::date, 10.02::numeric), (2, '2027-12-01', 10.00), (3, '2028-01-01', 10.00)$$,
  'por van: R$ 30,02 em 3 = 10,02 + 10 + 10');
select is((select r.valor from lancamento_rateio r where r.lancamento_id = (select id from _l where nome = 'porvan') and r.van_id = (select van1 from _v)),
          3.35::numeric, 'Van 1 (10,01) na 1ª parcela: 3,33 + 0,02 (centavos da van na 1ª)');

select throws_ok($$select salvar_lancamento(null, '2027-11-20', '2027-11-01', (select cat from _v), 'x', 10, 'todas', null, null, 'despesa', 25)$$,
                 '22023', 'Parcelas: de 1 a 24', 'no máximo 24 parcelas');
select throws_ok($$select salvar_lancamento((select id from _l where nome = 'cartao'), '2027-11-20', '2027-11-01', (select cat from _v), 'x', 10, 'todas', null, null, 'despesa', 3)$$,
                 '22023', 'Para mudar o número de parcelas, apague e lance de novo', 'editar não muda o número de parcelas');
-- editar uma parcela mexe só nela e mantém o k/n
select salvar_lancamento((select id from _l where nome = 'cartao'), '2027-11-20', '2027-11-01', (select cat from _v), 'Pneus (corrigido)', 30, 'todas');
select is((select parcela_numero || '/' || parcela_total || ' ' || valor from lancamento_financeiro where id = (select id from _l where nome = 'cartao')),
          '1/4 30.00', 'editar a 1ª mantém o 1/4 e não muda as outras');

-- fecha dezembro de 2027 e apaga "esta e as seguintes" a partir da 2ª: a de dezembro fica
reset role;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em) values ('00000000-0000-0000-0000-000000000001', '2027-12-01', 'fechado', now());
set local role authenticated;
select is(apagar_lancamento((select l.id from lancamento_financeiro l where l.parcela_grupo = (select parcela_grupo from lancamento_financeiro where id = (select id from _l where nome = 'cartao')) and l.parcela_numero = 2),
                            'cartão cancelado', true), 2, 'apaga as seguintes que estão em mês aberto (3ª e 4ª)');
select results_eq($$select n, mes from pg_temp.parc((select id from _l where nome = 'cartao'))$$,
  $$values (1, '2027-11-01'::date), (2, '2027-12-01')$$, 'a de mês fechado (2/4) fica; a 1ª não é tocada');
select throws_ok($$select apagar_lancamento((select l.id from lancamento_financeiro l where l.mes = '2027-12-01' and l.descricao = 'Pneus'), 'x')$$,
                 '22023', 'O mês 12/2027 está fechado: reabra o mês para alterar', 'só esta, em mês fechado: recusado');
select is(apagar_lancamento((select id from _l where nome = 'porvan'), 'erro'), 1, 'só esta apaga uma');

select * from finish();
rollback;
