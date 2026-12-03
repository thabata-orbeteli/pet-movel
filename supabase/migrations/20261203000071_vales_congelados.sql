-- 0071 · Vales no resultado do mês congelados no "Pago" (R63, da revisão da T71; D-099.7)
-- O custo de prestadores no resultado = o que foi pago + os vales. Até aqui os vales vinham do congelado da
-- própria semana, repartidos por van com os dados de agora. Isso errava em três casos:
--   (1) vale apagado depois do pago: o ajuste (+) entra no pago da semana seguinte e o vale continuava contado;
--   (2) vale lançado numa semana já paga: o ajuste (−) reduz o pago seguinte e o vale não era contado;
--   (3) apagar o vale ou trocar a escala depois do pago mudava a van do vale num mês já apurado.
-- Agora, no "Pago" (gatilho depois de congelar_vans):
-- - congelado.vans_vales: os vales da própria semana por van (van do caixa, van escolhida pelo Carlos ou van do
--   dia), arredondados por van com o centavo na primeira em ordem de nome;
-- - congelado.vales_ajuste: para cada semana de origem do ajuste automático, a parte que é vale, por van =
--   vales de agora da semana de origem − vales congelados dela − o que outras semanas pagas já levaram.
-- priv.vales_pagos_van soma vans_vales + vales_ajuste das semanas pagas com sábado no mês (semana paga antes
-- desta migration: vales da semana com a repartição de agora, como antes).
-- Vale de semana que nunca é paga não entra no resultado (regime de caixa pelo sábado da semana paga):
-- resultado_mes devolve à parte `vales_sem_pagamento` (vales de semanas encerradas com sábado no mês e ainda não
-- pagas) para a tela avisar. Vale lançado ou apagado numa semana já paga só entra no resultado no próximo "Pago"
-- da pessoa.
-- PROVISÓRIA (D-100): ver docs/decisoes-pendentes.md.

-- Vales de uma lista de dias ({data, vales}) repartidos por van, arredondados; soma = total dos vales
create function priv.partes_vales(p_empresa uuid, p_prestador uuid, p_semana date, p_dias jsonb)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with d as (
    select coalesce(jsonb_agg(jsonb_build_object('data', x ->> 'data', 'vales', x -> 'vales')), '[]'::jsonb) as dias,
           coalesce(sum((x ->> 'vales')::numeric), 0) as total
    from jsonb_array_elements(coalesce(p_dias, '[]'::jsonb)) x
    where coalesce((x ->> 'vales')::numeric, 0) <> 0
  ),
  p as (
    select pd.van_id, round(sum(-pd.valor), 2) as valor
    from d, lateral priv.partes_dias(p_empresa, p_prestador, p_semana, d.dias) pd
    where d.total <> 0 and pd.van_id is not null
    group by pd.van_id
  ),
  o as (
    select p.*, row_number() over (order by vn.nome, vn.id) as ordem, sum(p.valor) over () as soma
    from p join public.van vn on vn.id = p.van_id
  )
  select o.van_id, case when o.ordem = 1 then o.valor + d.total - o.soma else o.valor end
  from o, d
$$;

-- Vales congelados de uma semana paga, por van (antes desta migration: repartidos com os dados de agora)
create function priv.vales_congelados(p_empresa uuid, p_prestador uuid, p_semana date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  select (v.key)::uuid, (v.value #>> '{}')::numeric
  from public.semana_pagamento s, jsonb_each(s.congelado -> 'vans_vales') v
  where s.empresa_id = p_empresa and s.prestador_id = p_prestador and s.semana = p_semana and s.pago_em is not null
  union all
  select pv.van_id, pv.valor
  from public.semana_pagamento s, lateral priv.partes_vales(p_empresa, p_prestador, p_semana, s.congelado -> 'dias') pv
  where s.empresa_id = p_empresa and s.prestador_id = p_prestador and s.semana = p_semana and s.pago_em is not null
    and not (s.congelado ? 'vans_vales')
$$;

create function priv.congelar_vales() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_aj  jsonb := '{}'::jsonb;
  v_sem date;
  v_obj jsonb;
begin
  if new.pago_em is null or new.congelado is null or new.congelado ? 'vans_vales' then
    return new;
  end if;
  for v_sem in
    -- todas as semanas pagas da pessoa na janela dos ajustes (não só as de ajuste_semanas: uma mudança de vale
    -- compensada por outra correção na mesma semana não aparece no ajuste, mas muda o vale)
    select o.semana from public.semana_pagamento o
    where o.empresa_id = new.empresa_id and o.prestador_id = new.prestador_id and o.pago_em is not null
      and o.semana < new.semana and o.semana >= new.semana - 182
  loop
    with agora as (
      select pv.van_id, pv.valor from priv.partes_vales(new.empresa_id, new.prestador_id, v_sem,
        (select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'vales', d.vales)), '[]'::jsonb)
         from priv.dias_semana(new.empresa_id, v_sem) d where d.prestador_id = new.prestador_id)) pv
    ),
    antes as (select vc.van_id, vc.valor from priv.vales_congelados(new.empresa_id, new.prestador_id, v_sem) vc),
    levado as (
      select (x.key)::uuid as van_id, (x.value #>> '{}')::numeric as valor
      from public.semana_pagamento o, jsonb_each(o.congelado -> 'vales_ajuste' -> v_sem::text) x
      where o.empresa_id = new.empresa_id and o.prestador_id = new.prestador_id and o.pago_em is not null
        and o.semana <> new.semana
    ),
    dif as (
      select t.van_id, sum(t.valor) as valor from (
        select van_id, valor from agora union all
        select van_id, -valor from antes union all
        select van_id, -valor from levado) t
      where t.van_id is not null
      group by t.van_id
    )
    -- total de vales da semana de origem igual: não leva só troca de van (a diária daquele dia também não muda)
    select jsonb_object_agg(van_id, valor) into v_obj from dif
    where valor <> 0 and (select sum(d2.valor) from dif d2) <> 0;
    if v_obj is not null then
      v_aj := v_aj || jsonb_build_object(v_sem::text, v_obj);
    end if;
  end loop;
  new.congelado := new.congelado || jsonb_build_object(
    'vans_vales', coalesce((select jsonb_object_agg(pv.van_id, pv.valor)
                            from priv.partes_vales(new.empresa_id, new.prestador_id, new.semana, new.congelado -> 'dias') pv
                            where pv.valor <> 0), '{}'::jsonb),
    'vales_ajuste', v_aj);
  return new;
end $$;
-- o nome vem depois de "congelar_vans" (os gatilhos BEFORE rodam em ordem de nome)
create trigger congelar_vans_vales before insert or update of pago_em, congelado on public.semana_pagamento
  for each row execute function priv.congelar_vales();

create or replace function priv.vales_pagos_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  sem as (
    select s.prestador_id, s.semana, s.congelado
    from m, public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null
      and s.semana + 5 >= m.ini and s.semana + 5 < m.fim
  ),
  partes as (
    select vc.van_id, vc.valor from sem x, lateral priv.vales_congelados(p_empresa, x.prestador_id, x.semana) vc
    union all
    select (v.key)::uuid, (v.value #>> '{}')::numeric
    from sem x, jsonb_each(coalesce(x.congelado -> 'vales_ajuste', '{}'::jsonb)) a, jsonb_each(a.value) v
  )
  select p.van_id, sum(p.valor) from partes p where p.van_id is not null group by p.van_id
$$;

-- Vales de semanas já encerradas (sábado no mês e antes de hoje) que ainda não foram pagas: não entram no
-- resultado até o "Pago"; a tela avisa
create function priv.vales_sem_pagamento(p_empresa uuid, p_mes date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(v.valor), 0) from public.vale v
  where v.empresa_id = p_empresa and v.apagado_em is null
    and priv.semana_de(v.data) + 5 >= date_trunc('month', p_mes)::date
    and priv.semana_de(v.data) + 5 < (date_trunc('month', p_mes) + interval '1 month')::date
    and priv.semana_de(v.data) + 5 < priv.hoje()
    and not exists (select 1 from public.semana_pagamento s
                    where s.empresa_id = p_empresa and s.prestador_id = v.prestador_id and s.pago_em is not null
                      and s.semana = priv.semana_de(v.data))
$$;

revoke execute on function priv.partes_vales(uuid, uuid, date, jsonb), priv.vales_congelados(uuid, uuid, date),
  priv.congelar_vales(), priv.vales_sem_pagamento(uuid, date) from public, anon, authenticated;

-- resultado_mes passa a devolver vales_sem_pagamento (o resto igual à 0070)
create or replace function public.resultado_mes(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_vans    jsonb;
  v_total   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  if v_ini <= date_trunc('month', priv.hoje())::date and exists (select 1 from public.reserva where empresa_id = v_empresa and ativa) then
    perform public.garantir_reservas(v_ini);
  end if;

  with
  fat as (select f.van_id, f.valor from priv.faturamento_van(v_empresa, v_ini) f),
  vis as (select v.van_id, v.visitas, v.atendimentos from priv.visitas_van(v_empresa, v_ini) v),
  pago as (select p.van_id, p.valor from priv.prestadores_van(v_empresa, v_ini) p),
  vale as (select p.van_id, p.valor from priv.vales_pagos_van(v_empresa, v_ini) p),
  lanc as (
    select r.van_id,
           sum(r.valor) filter (where l.tipo = 'despesa' and not coalesce(cg.codigo = 'das', false) and l.divisao in ('uma', 'por_van')) as desp_van,
           sum(r.valor) filter (where l.tipo = 'despesa' and not coalesce(cg.codigo = 'das', false) and l.divisao in ('todas', 'duas')) as rateio,
           sum(r.valor) filter (where l.tipo = 'despesa' and cg.codigo = 'das') as das,
           sum(r.valor) filter (where l.tipo = 'receita') as receitas
    from public.lancamento_financeiro l
    join public.lancamento_rateio r on r.lancamento_id = l.id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.mes = v_ini
    group by r.van_id
  ),
  gasto as (
    select c.van_id, sum(mv.valor) as valor
    from public.movimento_caixa mv join public.caixa_van c on c.id = mv.caixa_van_id
    where mv.empresa_id = v_empresa and mv.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
    group by c.van_id
  ),
  res as (
    select (v.key)::uuid as van_id, sum((v.value #>> '{}')::numeric) as valor
    from public.reserva_movimento rm, jsonb_each(rm.vans) v
    where rm.empresa_id = v_empresa and rm.tipo = 'guardado' and rm.mes = v_ini
    group by (v.key)::uuid
  ),
  linhas as (
    select vn.id as van_id, vn.nome, vn.ativa,
           coalesce(vis.visitas, 0) as visitas, coalesce(vis.atendimentos, 0) as atendimentos,
           coalesce(fat.valor, 0) as faturamento,
           coalesce(lanc.desp_van, 0) as lancamentos_van, coalesce(gasto.valor, 0) as gastos_caixa,
           coalesce(pago.valor, 0) as prestadores_pago, coalesce(vale.valor, 0) as vales,
           coalesce(lanc.rateio, 0) as rateio, coalesce(lanc.das, 0) as das,
           coalesce(res.valor, 0) as reservas, coalesce(lanc.receitas, 0) as receitas
    from public.van vn
    left join fat on fat.van_id = vn.id left join vis on vis.van_id = vn.id
    left join pago on pago.van_id = vn.id left join vale on vale.van_id = vn.id
    left join lanc on lanc.van_id = vn.id left join gasto on gasto.van_id = vn.id
    left join res on res.van_id = vn.id
    where vn.empresa_id = v_empresa
  ),
  calc as (
    select l.*, l.lancamentos_van + l.gastos_caixa as despesas_van, l.prestadores_pago + l.vales as prestadores,
           l.faturamento - (l.lancamentos_van + l.gastos_caixa) - (l.prestadores_pago + l.vales) as margem
    from linhas l
    where l.ativa or l.visitas <> 0 or l.faturamento <> 0 or l.lancamentos_van <> 0 or l.gastos_caixa <> 0
       or l.prestadores_pago <> 0 or l.vales <> 0 or l.rateio <> 0 or l.das <> 0 or l.reservas <> 0 or l.receitas <> 0
  ),
  fim as (select c.*, c.margem + c.receitas - c.rateio - c.das - c.reservas as resultado from calc c)
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'van_id', f.van_id, 'nome', f.nome, 'ativa', f.ativa, 'visitas', f.visitas, 'atendimentos', f.atendimentos,
      'faturamento', f.faturamento, 'despesas_van', f.despesas_van, 'lancamentos_van', f.lancamentos_van,
      'gastos_caixa', f.gastos_caixa, 'prestadores', f.prestadores, 'prestadores_pago', f.prestadores_pago,
      'vales', f.vales, 'margem', f.margem, 'rateio', f.rateio, 'das', f.das, 'reservas', f.reservas,
      'receitas', f.receitas, 'resultado', f.resultado) order by f.nome, f.van_id), '[]'::jsonb),
    jsonb_build_object(
      'visitas', coalesce(sum(f.visitas), 0), 'atendimentos', coalesce(sum(f.atendimentos), 0),
      'faturamento', coalesce(sum(f.faturamento), 0), 'despesas_van', coalesce(sum(f.despesas_van), 0),
      'lancamentos_van', coalesce(sum(f.lancamentos_van), 0), 'gastos_caixa', coalesce(sum(f.gastos_caixa), 0),
      'prestadores', coalesce(sum(f.prestadores), 0), 'prestadores_pago', coalesce(sum(f.prestadores_pago), 0),
      'vales', coalesce(sum(f.vales), 0), 'margem', coalesce(sum(f.margem), 0), 'rateio', coalesce(sum(f.rateio), 0),
      'das', coalesce(sum(f.das), 0), 'reservas', coalesce(sum(f.reservas), 0),
      'receitas', coalesce(sum(f.receitas), 0), 'resultado', coalesce(sum(f.resultado), 0))
  into v_vans, v_total
  from fim f;

  return jsonb_build_object('mes', v_ini, 'fechado', priv.mes_fechado(v_empresa, v_ini), 'vans', v_vans, 'total', v_total,
                            'vales_sem_pagamento', priv.vales_sem_pagamento(v_empresa, v_ini));
end $$;

