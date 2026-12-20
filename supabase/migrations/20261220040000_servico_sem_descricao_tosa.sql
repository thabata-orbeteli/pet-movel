-- Tata 20/12: tirar "Já inclui a tosa higiênica" da tabela de preços. O nome do serviço já é
-- "Banho com tosa higiênica" (0190), então a descrição ficou repetida.
update public.servico set descricao = null where descricao = 'Já inclui a tosa higiênica';
