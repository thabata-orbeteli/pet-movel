-- Editar compra do cartão já salva (Thábata 20/12): trocar fornecedor/categoria/NF, dividir entre vendedores
-- (soma = valor da compra, total da fatura não muda), van mantida na proporção, NF depois com mês fechado.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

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

insert into fornecedor (id, empresa_id, nome) values
  ('f0000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000001', 'Mercado Livre · Loja A'),
  ('f0000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000001', 'Mercado Livre · Loja B');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _f as select importar_fatura_cartao((select mes from _v), (select hoje + 2 from _v), jsonb_build_array(
  pg_temp.linha('MERCADOLIVRE 01 DE 03', 100, 'D', jsonb_build_array(
    jsonb_build_object('van_id', (select van2 from _v), 'valor', 75), jsonb_build_object('van_id', (select van3 from _v), 'valor', 25))),
  pg_temp.linha('POSTO', 50, 'D', null)
)) as id;
grant select on _f to authenticated;

-- uma parte: fornecedor e NF
select lives_ok(format('select editar_compra_cartao(%L, %L::jsonb)',
  (select id from lancamento_financeiro where descricao = 'POSTO'),
  jsonb_build_array(jsonb_build_object('fornecedor_id', 'f0000000-0000-0000-0000-0000000000c1', 'categoria_id', (select cat from _v), 'nf', ' 77 '))),
  'edita fornecedor e NF');
select is((select fornecedor_id::text || ' ' || nf from lancamento_financeiro where descricao = 'POSTO'),
          'f0000000-0000-0000-0000-0000000000c1 77', 'fornecedor e NF gravados');

-- dividir entre vendedores
select throws_ok(format('select editar_compra_cartao(%L, %L::jsonb)',
  (select id from lancamento_financeiro where descricao = 'MERCADOLIVRE 01 DE 03'),
  jsonb_build_array(
    jsonb_build_object('fornecedor_id', 'f0000000-0000-0000-0000-0000000000c1', 'categoria_id', (select cat from _v), 'valor', 60),
    jsonb_build_object('fornecedor_id', 'f0000000-0000-0000-0000-0000000000c2', 'categoria_id', (select cat from _v), 'valor', 30))),
  '22023', 'As partes precisam somar R$ 100,00 (a compra)', 'partes precisam somar a compra');
select lives_ok(format('select editar_compra_cartao(%L, %L::jsonb)',
  (select id from lancamento_financeiro where descricao = 'MERCADOLIVRE 01 DE 03'),
  jsonb_build_array(
    jsonb_build_object('fornecedor_id', 'f0000000-0000-0000-0000-0000000000c1', 'categoria_id', (select cat from _v), 'nf', '111', 'valor', 60),
    jsonb_build_object('fornecedor_id', 'f0000000-0000-0000-0000-0000000000c2', 'categoria_id', (select cat from _v), 'nf', '222', 'valor', 40))),
  'divide entre dois vendedores');
select is((select array_agg(valor::text || ' ' || nf order by valor) from lancamento_financeiro
           where descricao = 'MERCADOLIVRE 01 DE 03' and apagado_em is null), array['40.00 222', '60.00 111'], 'duas linhas, cada uma com a sua NF');
select is((select count(distinct fatura_cartao_id)::int from lancamento_financeiro where descricao = 'MERCADOLIVRE 01 DE 03'), 1,
          'as duas na mesma fatura');
select is((select sum(valor) from lancamento_financeiro where fatura_cartao_id = (select id from _f) and apagado_em is null),
          (select total from fatura_cartao where id = (select id from _f)), 'total da fatura não muda');
select is((select array_agg(r.valor order by r.valor) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'MERCADOLIVRE 01 DE 03' and l.valor = 40), array[10.00, 30.00]::numeric[], 'vans na proporção de antes (75/25)');

-- van: todas numa só
select lives_ok(format('select editar_compra_cartao(%L, %L::jsonb, %L)',
  (select id from lancamento_financeiro where descricao = 'POSTO'),
  jsonb_build_array(jsonb_build_object('fornecedor_id', 'f0000000-0000-0000-0000-0000000000c1', 'categoria_id', (select cat from _v), 'nf', '77')),
  (select van3 from _v)), 'troca a van');
select is((select array_agg(r.van_id) from lancamento_rateio r join lancamento_financeiro l on l.id = r.lancamento_id
           where l.descricao = 'POSTO'), (select array[van3] from _v), 'tudo na van escolhida');

reset role;
select throws_ok(format('set local role authenticated; set local request.jwt.claims = %L; select editar_compra_cartao(%L, %L::jsonb)',
  '{"sub":"00000000-0000-0000-0000-0000000000ff"}', (select id from lancamento_financeiro where descricao = 'POSTO'), '[]'),
  '42501', null, 'quem não é admin não edita');

select * from finish();
rollback;
