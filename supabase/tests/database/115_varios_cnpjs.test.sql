-- Compra com mais de um CNPJ (Thábata 12/12: Mercado Livre com vários vendedores): a compra do cartão guarda os
-- CNPJs, o arquivo do contador mostra a lista, a planilha antiga de parcelas também guarda; número errado é recusado
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

select is(priv.cnpjs('11.222.333/0001-44 - 05.666.777/0001-88, 1999888000177'),
          '11222333000144, 05666777000188, 01999888000177', 'separa por " - " e vírgula; 13 dígitos ganha o zero da frente');
select is(priv.cnpjs('12.345.678/0001-90; 12345678000190'), '12345678000190', 'repetido entra uma vez');
select is(priv.cnpjs('   '), null, 'vazio fica vazio');
select throws_ok($$select priv.cnpjs('12.345.678/0001-90, 123')$$, '22023', 'CNPJ ou CPF inválido: 123', 'número errado é recusado');
select is(priv.cnpjs('12.345.678/0001-90, 123', false), '12345678000190', 'na planilha antiga, número errado é ignorado');

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
create temporary table _v as select
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
     and rotulo = 'Insumos › Laços, bandanas, gravatas e adesivos') as cat;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _f as select importar_fatura_cartao('2026-11-01', '2026-11-14', jsonb_build_array(
  jsonb_build_object('data', '2026-10-20', 'descricao', 'MERCADOLIVRE*MERCADOLIVRE', 'valor', 60.93, 'cd', 'D',
    'categoria_id', (select cat from _v), 'nf', '000111, 000222', 'cnpjs', '11.222.333/0001-44, 05.666.777/0001-88'),
  jsonb_build_object('data', '2026-10-21', 'descricao', 'LOJA UNICA', 'valor', 10, 'cd', 'D', 'categoria_id', (select cat from _v))
)) as id;
select is((select array_agg(cnpjs order by data) from lancamento_financeiro where fatura_cartao_id = (select id from _f)),
          array['11222333000144, 05666777000188', null], 'compra guarda os CNPJs; compra de um vendedor só fica sem');
select throws_ok(format('select importar_fatura_cartao(%L, %L, %L::jsonb, true)', '2026-11-01', '2026-11-14',
  jsonb_build_array(jsonb_build_object('data', '2026-10-20', 'descricao', 'X', 'valor', 1, 'cd', 'D', 'categoria_id', (select cat from _v),
    'cnpjs', '11.222.333/0001-44, 999'))), '22023', 'CNPJ ou CPF inválido: 999', 'CNPJ errado na compra é recusado');

select importar_historico_parcelas('[{"data":"2026-08-11","descricao":"MERCADOLIVRE*MERCADOLIVRE 01 DE 05","cnpj":"11222333000144,22333444000155","nf":"000333,000444"}]');
select is((select cnpj from parcela_historico where descricao = 'MERCADOLIVRE*MERCADOLIVRE 01 DE 05'),
          '11222333000144, 22333444000155', 'planilha antiga guarda os dois CNPJs');

reset role;
select set_config('pet.fatura_cartao', 'sim', true);
update lancamento_financeiro set pago_em = '2026-11-14' where fatura_cartao_id = (select id from _f);
set local role authenticated;
select is((select x ->> 'cnpj' from jsonb_array_elements(pagamentos_contador('2026-11-01') -> 'linhas') x
           where x ->> 'descricao' = 'MERCADOLIVRE*MERCADOLIVRE'),
          '11222333000144, 05666777000188', 'arquivo do contador sai com os CNPJs da compra');

select * from finish();
rollback;
