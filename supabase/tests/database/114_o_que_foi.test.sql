-- "O que foi" (Thábata 12/12): texto livre da compra do cartão e da linha do extrato; o extrato mostra para onde
-- foi o dinheiro (categoria e "o que foi" do que está ligado, a fatura aberta nas compras)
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
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Vans › Combustível') as vans,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and rotulo = 'Gerador › Combustível') as gerador;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _f as select importar_fatura_cartao('2026-11-01', '2026-11-14', jsonb_build_array(
  jsonb_build_object('data', '2026-10-20', 'descricao', 'POSTO EXEMPLO', 'valor', 100, 'cd', 'D', 'categoria_id', (select vans from _v)),
  jsonb_build_object('data', '2026-10-21', 'descricao', 'POSTO EXEMPLO', 'valor', 50, 'cd', 'D', 'categoria_id', (select gerador from _v),
                     'o_que_foi', '  Gasolina do gerador  '),
  jsonb_build_object('data', '2026-10-22', 'descricao', 'POSTO EXEMPLO', 'valor', 30, 'cd', 'D', 'categoria_id', (select gerador from _v),
                     'o_que_foi', 'Gasolina do gerador')
)) as id;

select is((select array_agg(o_que_foi order by data) from lancamento_financeiro where fatura_cartao_id = (select id from _f)),
          array[null, 'Gasolina do gerador', 'Gasolina do gerador'], 'compra do cartão guarda o "o que foi" (opcional)');

select importar_extrato($j$[
  {"data_lancamento":"2026-11-14","data_movimento":"2026-11-14","historico":"PAGAMENTO DE BOLETO","documento":"141146","valor":-180,"saldo":-180,"cpf_cnpj":"99999999000199","nome":"CARTOES CAIXA VISA PJ"}
]$j$::jsonb);
do $$ begin
  if not exists (select 1 from extrato_vinculo where fatura_cartao_id = (select id from _f)) then
    perform ligar_extrato((select id from extrato_linha where documento = '141146'),
                          jsonb_build_array(jsonb_build_object('tipo', 'fatura', 'id', (select id from _f))));
  end if;
end $$;

create temporary table _m as select x from jsonb_array_elements(extrato_mes('2026-11-01') -> 'linhas') x
where x ->> 'documento' = '141146';
select is((select jsonb_array_length(x -> 'para_onde') from _m), 2, 'fatura abre nas compras, somadas por categoria e "o que foi"');
select is((select d from _m, jsonb_array_elements(x -> 'para_onde') d where d ->> 'categoria' = 'Gerador › Combustível'),
          jsonb_build_object('categoria', 'Gerador › Combustível', 'o_que_foi', 'Gasolina do gerador', 'valor', 80),
          'gerador: R$ 80 de gasolina do gerador');
select is((select (d ->> 'valor')::numeric from _m, jsonb_array_elements(x -> 'para_onde') d where d ->> 'categoria' = 'Vans › Combustível'),
          100::numeric, 'vans: R$ 100');

select o_que_foi_extrato((select id from extrato_linha where documento = '141146'), ' Fatura de outubro ');
select is((select x ->> 'o_que_foi' from jsonb_array_elements(extrato_mes('2026-11-01') -> 'linhas') x where x ->> 'documento' = '141146'),
          'Fatura de outubro', 'o Carlos digita o "o que foi" na linha do extrato');
select throws_ok(format('select o_que_foi_extrato(%L, %L)', (select id from extrato_linha where documento = '141146'), repeat('x', 121)),
                 '22023', 'Escreva em até 120 letras', 'até 120 letras');

reset role;
select is((select o_que_foi from extrato_linha where documento = '141146'), 'Fatura de outubro', 'gravado sem espaços nas pontas');

select * from finish();
rollback;
