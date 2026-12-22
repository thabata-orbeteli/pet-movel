-- U97 · Tempo do serviço (min) e a carga na van calculada dele
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

select is((select tempo_min::int from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Banho'), 40, 'banho: 40 min');
select is((select array_agg(peso_capacidade order by nome) from servico
            where empresa_id = '00000000-0000-0000-0000-000000000001' and nome in ('Banho', 'Corte de unhas', 'Desembolo', 'Trimming')),
          array[0.0, 0.4, 0.6, 1.0]::numeric[], 'peso = tempo ÷ tempo do banho (banho 0, unhas 0,4, desembolo 0,6, trimming 1)');

update servico set tempo_min = 50 where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Trimming';
select is((select peso_capacidade from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Trimming'), 1.3,
          'mudar o tempo recalcula o peso (50 ÷ 40 = 1,25 → 1,3)');

update servico set tempo_min = 80 where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Banho';
select is((select peso_capacidade from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Desembolo'), 0.3,
          'mudar o tempo do banho recalcula todos (25 ÷ 80)');

select throws_ok($$update servico set tempo_min = 301 where nome = 'Banho'$$, '23514', null, 'tempo até 300 min');
select throws_ok($$update servico set tempo_min = -1 where nome = 'Banho'$$, '23514', null, 'tempo não pode ser negativo');

select * from finish();
rollback;
