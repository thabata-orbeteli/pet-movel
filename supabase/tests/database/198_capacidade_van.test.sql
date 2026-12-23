-- 20261221000000 · U82: limite de pets por van/dia (padrão 10) e peso de cada serviço na capacidade.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

select is((select limite_pets_van from empresa where id = '00000000-0000-0000-0000-000000000001'), 10::smallint,
  'limite padrão: 10 por van por dia (Thábata 23/12, U117)');
select is((select peso_capacidade from servico where nome = 'Tosa da raça'), 1.0, 'tosa da raça soma +1 (pet com banho + tosa = 2)');
select is((select peso_capacidade from servico where nome = 'Desembolo'), 0.6, 'desembolo soma +0,6');
select is((select peso_capacidade from servico where nome = 'Hidratação'), 0.1, 'hidratação soma 0,1 (5 min de 40, U97)');
select throws_ok($$update empresa set limite_pets_van = 0$$, '23514', null, 'limite precisa ser pelo menos 1');
select throws_ok($$update servico set peso_capacidade = -1 where nome = 'Banho'$$, '23514', null, 'peso não pode ser negativo');

select * from finish();
rollback;
