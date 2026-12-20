-- Tata 20/12: tirar "Já inclui a tosa higiênica" da tabela de preços. O nome do serviço já diz
-- ("Banho com tosa higiênica", migration 20261216000190), então a descrição só repetia.
update public.servico
   set descricao = null
 where descricao ilike 'já inclui a tosa higiênica%';
