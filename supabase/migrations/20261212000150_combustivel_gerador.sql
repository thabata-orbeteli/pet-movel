-- 0150 · Categoria "Gerador › Combustível" (Thábata 12/12): o combustível do gerador sai do mesmo posto que o das
-- vans, então são duas categorias (Vans › Combustível e Gerador › Combustível) e o posto não tem categoria fixa
-- (o Carlos escolhe a cada compra, como no Mercado Livre). Vale no caixa da van e nas despesas do mês, como a das vans.
insert into public.categoria_gasto (empresa_id, grupo, nome, ordem, uso)
select e.id, 'Gerador', 'Combustível', 19, 'ambos'
from public.empresa e
where not exists (select 1 from public.categoria_gasto c
                  where c.empresa_id = e.id and lower(coalesce(c.grupo, '')) = 'gerador' and lower(c.nome) = 'combustível');
