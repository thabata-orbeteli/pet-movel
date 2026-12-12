-- U32 · Contas bancárias da empresa: cada empresa começa com uma; com duas, o extrato de cada uma fica separado no
-- mesmo mês (a mesma linha em duas contas são duas linhas); sem conta escolhida, importar e apagar recusam; cartão
-- ligado a uma conta; a van não lê nem cadastra
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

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

select is((select count(*)::int from conta_bancaria where empresa_id = '00000000-0000-0000-0000-000000000001'), 1,
          'a empresa começa com uma conta');
select ok((select conta_id is not null from cartao where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1),
          'o cartão da empresa fica na conta inicial');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _c as select (select id from conta_bancaria limit 1) as c1;
-- com uma conta só, importa sem escolher
select is((importar_extrato($j$[
  {"data_lancamento":"2026-11-04","data_movimento":"2026-11-04","historico":"CRED PIX CHAVE","documento":"041000","valor":200,"saldo":300,"cpf_cnpj":"***.222.222-**","nome":"CLIENTE DOIS"},
  {"data_lancamento":"2026-11-05","data_movimento":"2026-11-05","historico":"DEB PIX CHAVE","documento":"051000","valor":-50,"saldo":250,"cpf_cnpj":null,"nome":"LOJA"}
]$j$::jsonb) ->> 'conta_id')::uuid, (select c1 from _c), 'uma conta só: o extrato vai para ela');

select lives_ok($$select salvar_conta_bancaria(null, 'Inter', 'Banco Inter', '0001', '12345-6')$$, 'cadastra a segunda conta');
select throws_ok($$select salvar_conta_bancaria(null, 'inter ', null, null, null)$$, '23505', null, 'nome repetido recusado');
alter table _c add column c2 uuid;
update _c set c2 = (select id from conta_bancaria where nome = 'Inter');

select throws_ok($$select importar_extrato('[{"data_lancamento":"2026-11-06","data_movimento":"2026-11-06","historico":"X","valor":10}]'::jsonb)$$,
                 '22023', 'Escolha a conta do extrato', 'duas contas: importar sem escolher recusa');
-- a mesma linha (mesma chave) na outra conta entra de novo; e uma linha só dela
select is((importar_extrato($j$[
  {"data_lancamento":"2026-11-04","data_movimento":"2026-11-04","historico":"CRED PIX CHAVE","documento":"041000","valor":200,"saldo":200,"cpf_cnpj":"***.222.222-**","nome":"CLIENTE DOIS"},
  {"data_lancamento":"2026-11-09","data_movimento":"2026-11-09","historico":"DEB PIX CHAVE","documento":"091000","valor":-30,"saldo":170,"cpf_cnpj":null,"nome":"OUTRA LOJA"}
]$j$::jsonb, (select c2 from _c)) ->> 'novas')::int, 2, 'a mesma linha em outra conta não é repetida');
select is((importar_extrato($j$[
  {"data_lancamento":"2026-11-04","data_movimento":"2026-11-04","historico":"CRED PIX CHAVE","documento":"041000","valor":200,"saldo":300,"cpf_cnpj":"***.222.222-**","nome":"CLIENTE DOIS"}
]$j$::jsonb, (select c1 from _c)) ->> 'repetidas')::int, 1, 'na mesma conta continua não duplicando');

select is((select jsonb_array_length(extrato_mes('2026-11-01', c1) -> 'linhas') from _c), 2, 'extrato da conta 1 no mês');
select is((select (extrato_mes('2026-11-01', c2) -> 'resumo' ->> 'saidas')::numeric from _c), 30.00, 'resumo da conta 2 só com as linhas dela');
select is((select jsonb_array_length(extrato_mes('2026-11-01') -> 'linhas')), 4, 'sem conta: todas as contas');
select is((select (extrato_meses(2026, c2) -> 0 ->> 'linhas')::int from _c), 2, 'já importado por conta');

select throws_ok($$select apagar_extrato_mes('2026-11-01')$$, '22023', 'Escolha a conta do extrato', 'apagar sem conta recusa');
select is((select apagar_extrato_mes('2026-11-01', c2) from _c), 2, 'apaga só o extrato da conta 2');
select is((select count(*)::int from extrato_linha), 2, 'o da conta 1 fica');

select lives_ok($$select conta_do_cartao((select id from cartao limit 1), (select c2 from _c))$$, 'cartão ligado à outra conta');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select salvar_conta_bancaria(null, 'Van', null, null, null)$$, '42501', null, 'van não cadastra conta');

select * from finish();
rollback;
