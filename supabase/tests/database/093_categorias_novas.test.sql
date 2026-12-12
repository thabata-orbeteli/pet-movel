-- U22 · Categorias novas de despesa: lista do seed e a troca numa empresa com a lista antiga
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

-- Lista do mês na empresa do seed (já em grupos: 0143, D-162)
select set_eq(
  $$select rotulo from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and ativa$$,
  array['Impostos › DAS','Vans › Combustível','Vans › Manutenção','Vans › Peças e equipamentos','Vans › Lavagem',
        'Vans › Estacionamento','Vans › Multas','Vans › IPVA e licenciamento','Gerador › Combustível','Gerador › Manutenção',
        'Gerador › Peças e equipamentos','Aquecedor › Gás','Aquecedor › Manutenção','Aquecedor › Peças e equipamentos',
        'Equipamentos de banho e tosa › Compra','Equipamentos de banho e tosa › Manutenção de máquinas',
        'Equipamentos de banho e tosa › Manutenção de secador','Equipamentos de banho e tosa › Manutenção de soprador',
        'Equipamentos de banho e tosa › Afiação de tesouras','Insumos › Produtos',
        'Insumos › Laços, bandanas, gravatas e adesivos','Insumos › Toalhas','Insumos › Água e limpeza',
        'Equipe › Alimentação','Equipe › Uniformes','Equipe › Férias','Transporte › Pessoas',
        'Transporte › Envio de equipamentos','Administrativo › Sistemas e telefone','Administrativo › Contador',
        'Administrativo › Material de escritório','Impostos › Outros impostos','Financeiro › Tarifas',
        'Financeiro › Financiamento e juros','Outros › Diversos','Sócios › Plano de saúde'],
  'lista nova de categorias do mês no seed');

-- Empresa com a lista antiga (antes da 0143): renomeia (mesmo id), junta (o que estava na antiga passa para a nova)
insert into empresa (id, nome) values ('00000000-0000-0000-0000-0000000000e2', 'Outra');
insert into categoria_gasto (id, empresa_id, nome, ordem, uso) values
  ('ca000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e2', 'Mecânica', 22, 'mes'),
  ('ca000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000e2', 'Água e limpeza', 28, 'mes'),
  ('ca000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000e2', 'Água', 1, 'van'),
  ('ca000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000e2', 'Tarifas e financiamento', 31, 'mes'),
  ('ca000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000e2', 'Minha categoria', 99, 'mes'),
  ('ca000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000e2', 'Toalhas', 25, 'mes'),
  ('ca000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000e2', 'Laços, bandanas e toalhas', 22, 'mes');
insert into fornecedor (empresa_id, nome, categoria_id)
values ('00000000-0000-0000-0000-0000000000e2', 'Fornecedor de toalhas', 'ca000000-0000-0000-0000-000000000007');

select priv.categorias_grupos('00000000-0000-0000-0000-0000000000e2');
select priv.categorias_grupos('00000000-0000-0000-0000-0000000000e2');  -- rodar de novo não muda nada

select is((select rotulo from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000001'), 'Vans › Manutenção',
  'Mecânica vira Vans › Manutenção (mesmo id: lançamentos ficam nela)');
select is((select rotulo from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000004'), 'Financeiro › Tarifas',
  'Tarifas e financiamento vira Financeiro › Tarifas');
select is((select (rotulo, uso)::text from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000002'),
  '("Insumos › Água e limpeza",ambos)', 'Água e limpeza vale também no caixa da van');
select is((select ativa from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000003'), false,
  'Água (só da van) é desativada, não apagada');
select is((select categoria_id from fornecedor where nome = 'Fornecedor de toalhas'), 'ca000000-0000-0000-0000-000000000006'::uuid,
  'o que estava na antiga passa para a nova');
select is((select (grupo, ativa)::text from categoria_gasto where id = 'ca000000-0000-0000-0000-000000000005'), '(,t)',
  'categoria criada pela empresa fica como está');
select is((select count(*)::int from categoria_gasto where empresa_id = '00000000-0000-0000-0000-0000000000e2' and ativa), 34,
  'as 33 da lista (sem DAS) + a da empresa, sem duplicar');
select throws_ok($$insert into categoria_gasto (empresa_id, grupo, nome) values ('00000000-0000-0000-0000-0000000000e2', 'VANS', 'LAVAGEM')$$,
  '23505', null, 'mesmo nome no mesmo grupo não repete (sem diferença de maiúsculas)');

select * from finish();
rollback;
