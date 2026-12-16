-- 200200 · Módulos por empresa: a empresa nasce com tudo ligado; só os nomes conhecidos; a van não altera.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

select is((select modulos from empresa where id = '00000000-0000-0000-0000-000000000001'),
  '{financeiro,email,ponto,pedidos_rotina}'::text[], 'a empresa fica com todos os módulos ligados');
select throws_ok($$update empresa set modulos = '{financeiro,estoque}' where id = '00000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'módulo desconhecido é recusado');
select lives_ok($$update empresa set modulos = '{}' where id = '00000000-0000-0000-0000-000000000001'$$,
  'dá para desligar todos (o núcleo não depende disto)');

select * from finish();
rollback;
