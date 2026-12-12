-- 0148 · Categoria "Sócios › Plano de saúde" (Thábata 12/12: a Amil é o plano dos sócios). Só despesas do mês.
insert into public.categoria_gasto (empresa_id, grupo, nome, ordem, uso)
select e.id, 'Sócios', 'Plano de saúde', 120, 'mes'
from public.empresa e
where not exists (select 1 from public.categoria_gasto c
                  where c.empresa_id = e.id and lower(coalesce(c.grupo, '')) = 'sócios' and lower(c.nome) = 'plano de saúde');
