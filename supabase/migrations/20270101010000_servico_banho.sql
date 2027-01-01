-- Tata 01/01: o serviço "Banho com tosa higiênica" (nome dado na 0190) volta a se chamar só "Banho".
-- O nome é do cadastro do serviço: vale na hora para a agenda, a van, os relatórios e as cobranças, inclusive o que já
-- foi lançado. Preços, comissões e atendimentos apontam para o id do serviço e não mudam.
do $$
declare v_n int;
begin
  update public.servico s set nome = 'Banho'
  where s.nome = 'Banho com tosa higiênica'
    and not exists (select 1 from public.servico o where o.empresa_id = s.empresa_id and o.nome = 'Banho');
  get diagnostics v_n = row_count;
  raise notice 'servico renomeado para Banho: % linha(s)', v_n;
end $$;
