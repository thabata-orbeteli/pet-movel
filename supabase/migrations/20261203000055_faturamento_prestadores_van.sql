-- 0055 · Faturamento e prestadores por van (T65, etapa 5)
-- Base do resultado do mês (T71) e do rateio do DAS (T69). Só funções internas (priv): ninguém pela API.
-- - priv.faturamento_van(empresa, mes): valores gravados dos serviços feitos (feito não falso) dos atendimentos
--   finalizados com `data` no mês, pela van do atendimento. A mesma conta do total da fatura (0040), então a soma
--   das vans = soma dos totais das faturas do mês.
-- - priv.prestadores_van(empresa, mes): regime de caixa. Cada semana paga entra no mês do seu sábado
--   (`semana + 5`), pelo total congelado no "Pago". O total de cada pessoa é dividido entre as vans pelos dias
--   dela em cada van naquela semana (domingo a sábado): van da escala do dia; sem escala, a van do ponto (dia com
--   entrada); sem nenhum dia com van, partes iguais entre as vans ativas. Centavos: cada parte arredondada e a diferença na
--   primeira van em ordem de nome, para a soma bater com o total pago.
-- PROVISÓRIA (D-085): regras embutidas da etapa 5, ver docs/decisoes-pendentes.md.

create function priv.faturamento_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  soma as (
    select a.van_id, sum(v.valor) as valor
    from m, public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.empresa_id = p_empresa and a.situacao = 'finalizado' and a.data >= m.ini and a.data < m.fim
    group by a.van_id
  )
  -- todas as vans ativas (com 0) e as inativas que tiveram faturamento no mês
  select vn.id, coalesce(s.valor, 0)
  from public.van vn left join soma s on s.van_id = vn.id
  where vn.empresa_id = p_empresa and (vn.ativa or s.valor is not null)
$$;

create function priv.prestadores_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  pagas as (   -- semanas pagas cujo sábado cai no mês
    select s.prestador_id, s.semana, round((s.congelado ->> 'total')::numeric, 2) as total
    from m, public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null
      and s.semana + 5 >= m.ini and s.semana + 5 < m.fim
  ),
  dias as (    -- van de cada dia da pessoa na semana: escala; sem escala, ponto
    select p.prestador_id, p.semana, p.semana - 1 + g.k as data,
           coalesce((select e.van_id from public.escala e
                     where e.empresa_id = p_empresa and e.prestador_id = p.prestador_id and e.data = p.semana - 1 + g.k),
                    (select pt.van_id from public.ponto pt
                     where pt.empresa_id = p_empresa and pt.prestador_id = p.prestador_id and pt.data = p.semana - 1 + g.k
                       and pt.entrada is not null)) as van_id
    from pagas p, generate_series(0, 6) g(k)
  ),
  peso as (    -- dias por van; sem nenhum dia, 1 para cada van ativa
    select prestador_id, semana, van_id, count(*)::numeric as n
    from dias where van_id is not null group by 1, 2, 3
    union all
    select p.prestador_id, p.semana, vn.id, 1
    from pagas p join public.van vn on vn.empresa_id = p_empresa
      -- nenhuma van ativa: todas as vans da empresa, para o total pago não sumir
      and (vn.ativa or not exists (select 1 from public.van x where x.empresa_id = p_empresa and x.ativa))
    where not exists (select 1 from dias d where d.prestador_id = p.prestador_id and d.semana = p.semana and d.van_id is not null)
  ),
  partes as (
    select w.prestador_id, w.semana, w.van_id, p.total,
           round(p.total * w.n / sum(w.n) over (partition by w.prestador_id, w.semana), 2) as parte,
           row_number() over (partition by w.prestador_id, w.semana order by vn.nome, vn.id) as ordem
    from peso w
    join pagas p on p.prestador_id = w.prestador_id and p.semana = w.semana
    join public.van vn on vn.id = w.van_id
  ),
  acertadas as (   -- a diferença do arredondamento fica na primeira van em ordem de nome
    select van_id,
           case when ordem = 1
                then parte + total - sum(parte) over (partition by prestador_id, semana)
                else parte end as valor
    from partes
  ),
  soma as (select van_id, sum(valor) as valor from acertadas group by van_id)
  select vn.id, coalesce(s.valor, 0)
  from public.van vn left join soma s on s.van_id = vn.id
  where vn.empresa_id = p_empresa and (vn.ativa or s.valor is not null)
$$;

revoke execute on function priv.faturamento_van(uuid, date), priv.prestadores_van(uuid, date)
  from public, anon, authenticated;
