-- 0110 · Categorias novas de despesa (U22, Thábata 09/12)
-- Lista do mês: Combustível, Estacionamento, Mecânica, Manutenção e equipamentos, Produtos, Toalhas,
-- Laços e bandanas, Alimentação, Água e limpeza, Sistemas e telefone (inclui rastreador), Impostos,
-- Tarifas e financiamento, Multas e licenciamento, Contador, Transporte, Diversos (+ DAS, fixa).
-- - "Laços, bandanas e toalhas" vira "Toalhas" e "Manutenção" vira "Mecânica": os lançamentos antigos ficam
--   na categoria renomeada (mesmo id). Se o nome novo já existir, a antiga só é desativada.
-- - "Rastreador" é desativada (não apagada): os lançamentos antigos continuam nela; os novos vão em
--   "Sistemas e telefone" (D-141).
-- - As que faltam são criadas (uso 'mes'); as que já existem só ganham a ordem nova, voltam a ficar ativas
--   e, se eram só da van, passam a 'ambos'.

create function priv.categorias_u22(_empresa uuid) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in select * from (values ('Laços, bandanas e toalhas', 'Toalhas'), ('Manutenção', 'Mecânica')) v(velho, novo) loop
    if exists (select 1 from public.categoria_gasto c where c.empresa_id = _empresa and c.nome = r.novo) then
      update public.categoria_gasto c set ativa = false
      where c.empresa_id = _empresa and c.nome = r.velho and c.codigo is null;
    else
      update public.categoria_gasto c set nome = r.novo
      where c.empresa_id = _empresa and c.nome = r.velho and c.codigo is null;
    end if;
  end loop;

  update public.categoria_gasto c set ativa = false
  where c.empresa_id = _empresa and c.nome = 'Rastreador' and c.codigo is null;

  insert into public.categoria_gasto as c (empresa_id, nome, ordem, uso)
  select _empresa, l.nome, l.ordem, 'mes'
  from (values
    ('Combustível',20),('Estacionamento',21),('Mecânica',22),('Manutenção e equipamentos',23),('Produtos',24),
    ('Toalhas',25),('Laços e bandanas',26),('Alimentação',27),('Água e limpeza',28),('Sistemas e telefone',29),
    ('Impostos',30),('Tarifas e financiamento',31),('Multas e licenciamento',32),('Contador',33),
    ('Transporte',34),('Diversos',35)
  ) l(nome, ordem)
  on conflict (empresa_id, nome) do update
    set ordem = excluded.ordem, ativa = true,
        uso = case when c.uso = 'van' then 'ambos' else c.uso end
    where c.codigo is null;
end $$;
revoke all on function priv.categorias_u22(uuid) from public, anon, authenticated;

select priv.categorias_u22(e.id) from public.empresa e;
