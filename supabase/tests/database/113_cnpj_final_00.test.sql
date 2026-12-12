-- Extrato: CNPJ do banco com final "00" (Vivo, SABESP) reconhece o fornecedor pela raiz + filial
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);
select ok(priv.mesmo_cnpj('11222333000181', '11.222.333/0001-00'), 'final 00 do banco casa com a raiz + filial');
select ok(priv.mesmo_cnpj('11222333000181', '11222333000181'), 'igual casa');
select ok(not priv.mesmo_cnpj('11222333000181', '11.222.333/0002-00'), 'outra filial não casa');
select ok(not priv.mesmo_cnpj('11222333000181', '11.222.333/0001-55'), 'outro final que não é 00 não casa');
select * from finish();
rollback;
