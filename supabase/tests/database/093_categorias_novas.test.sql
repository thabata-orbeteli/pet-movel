-- U22 · Categorias novas de despesa: lista do seed e a troca numa empresa com a lista antiga
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

-- Lista do mês na empresa do seed
select set_eq(
  $$select nome from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
      and ativa and uso in ('mes', 'ambos') and nome not in ('Água', 'Gasolina', 'Material de construção',
      'Material de limpeza', 'GLP', 'Almoço Carlos')$$,
  array['DAS','Combustível','Estacionamento','Mecânica','Manutenção e equipamentos','Produtos','Toalhas',
        'Laços e bandanas','Alimentação','Água e limpeza','Sistemas e telefone','Impostos',
        'Tarifas e financiamento','Multas e licenciamento','Contador','Transporte','Diversos'],
  'lista nova de categorias do mês no seed');

-- Empresa com a lista antiga (como estava antes da 0110)
insert into empresa (id, nome) values ('00000000-0000-0000-0000-0000000000e2', 'Outra');
insert into categoria_gasto (id, empresa_id, nome, ordem, uso) values
  ('ca000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e2', 'Laços, bandanas e toalhas', 22, 'mes'),
  ('ca000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000e2', 'Manutenção', 28, 'mes'),
  ('ca000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000e2', 'Rastreador', 29, 'mes'),
  ('ca000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000e2', 'Diversos', 6, 'van');

select priv.categorias_u22('00000000-0000-0000-0000-0000000000e2');
select priv.categorias_u22('00000000-0000-0000-0000-0000000000e2');  -- rodar de novo não muda nada

select is((select nome from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000001'), 'Toalhas',
  'Laços, bandanas e toalhas vira Toalhas (mesmo id: lançamentos ficam nela)');
select is((select nome from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000002'), 'Mecânica',
  'Manutenção vira Mecânica (mesmo id)');
select is((select ativa from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000003'), false,
  'Rastreador é desativada, não apagada');
select is((select uso from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000004'), 'ambos',
  'Diversos só da van passa a aparecer também no mês');
select is((select count(*)::int from categoria_gasto where empresa_id = '00000000-0000-0000-0000-0000000000e2' and ativa), 16,
  'as 16 categorias da lista ficam ativas, sem duplicar');
select ok(exists (select 1 from categoria_gasto where empresa_id = '00000000-0000-0000-0000-0000000000e2'
  and nome = 'Laços e bandanas' and uso = 'mes'), 'Laços e bandanas é criada');

-- Nome novo já existente: a antiga só é desativada
insert into empresa (id, nome) values ('00000000-0000-0000-0000-0000000000e3', 'Terceira');
insert into categoria_gasto (id, empresa_id, nome, ordem, uso) values
  ('cb000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e3', 'Manutenção', 28, 'mes'),
  ('cb000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000e3', 'Mecânica', 1, 'mes');
select priv.categorias_u22('00000000-0000-0000-0000-0000000000e3');
select is((select ativa from categoria_gasto where id = 'cb000000-0000-0000-0000-000000000001'), false,
  'Manutenção desativada quando Mecânica já existe');
select is((select ordem from categoria_gasto where id = 'cb000000-0000-0000-0000-000000000002'), 22,
  'Mecânica existente ganha a ordem nova');

select * from finish();
rollback;
