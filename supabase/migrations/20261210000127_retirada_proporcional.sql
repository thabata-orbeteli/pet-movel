-- 0127 · Retirada dividida pelas vans de acordo com o resultado de cada uma (Thábata 10/12, D-150)
-- Antes (0125) a retirada se dividia igual entre as vans ativas. Agora a parte de cada van é proporcional ao resultado
-- positivo dela (faturamento − todas as despesas da van); van com resultado zero ou negativo não paga parte.
-- Sem nenhuma van com resultado positivo: divide igual entre as ativas. "Fica na empresa" = resultado − parte.

create or replace function public.retirada_mes_resumo(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_cfg     public.retirada_config;
  v_ret     public.retirada_mes;
  v_res     jsonb;
  v_result  numeric;
  v_vans    jsonb;
  v_acum    numeric := 0;
  v_meses   int := 0;
  m         record;
  r         jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  select * into v_cfg from public.retirada_config where empresa_id = v_empresa;
  select * into v_ret from public.retirada_mes where empresa_id = v_empresa and mes = v_ini;
  v_res    := public.resultado_mes(v_ini);
  v_result := (v_res -> 'total' ->> 'resultado')::numeric;

  -- por van: proporcional ao resultado positivo de cada van (faturamento − despesas da van); van com resultado zero
  -- ou negativo não recebe parte. Se nenhuma van teve resultado positivo, divide igual entre as ativas. O centavo
  -- que sobra do arredondamento fica na última van que recebe parte (o total bate).
  with l as (
    select (x ->> 'van_id')::uuid as van_id, x ->> 'nome' as nome, (x ->> 'ativa')::boolean as ativa,
           (x ->> 'resultado')::numeric as resultado, ord
    from jsonb_array_elements(v_res -> 'vans') with ordinality as t(x, ord)
  ),
  pos as (select coalesce(sum(greatest(l.resultado, 0)), 0) as soma, count(*) filter (where l.ativa) as ativas from l),
  pe as (
    select l.*, case when pos.soma > 0 then greatest(l.resultado, 0) / pos.soma
                     when l.ativa and pos.ativas > 0 then 1.0 / pos.ativas else 0 end as peso
    from l, pos
  ),
  a as (
    select pe.*, round(v_ret.valor * pe.peso, 2) as bruto,
           max(pe.ord) filter (where pe.peso > 0) over () as ultima
    from pe
  ),
  p as (
    select a.*, case when v_ret.id is null then null
                     when a.ord = a.ultima then v_ret.valor - coalesce(sum(a.bruto) filter (where a.ord <> a.ultima) over (), 0)
                     else a.bruto end as parte
    from a
  )
  select coalesce(jsonb_agg(jsonb_build_object('van_id', p.van_id, 'nome', p.nome, 'ativa', p.ativa,
           'resultado', p.resultado, 'retirada', p.parte, 'sobra', p.resultado - p.parte) order by p.ord), '[]'::jsonb)
  into v_vans from p;

  -- Capital Pet acumulado: meses confirmados até este
  for m in select rm.mes, rm.valor from public.retirada_mes rm
           where rm.empresa_id = v_empresa and rm.mes <= v_ini order by rm.mes loop
    if m.mes = v_ini then
      r := v_res;
    else
      r := public.resultado_mes(m.mes);
    end if;
    v_acum  := v_acum + (r -> 'total' ->> 'resultado')::numeric - m.valor;
    v_meses := v_meses + 1;
  end loop;

  return jsonb_build_object(
    'mes', v_ini, 'fechado', v_res -> 'fechado',
    'retirada_padrao', v_cfg.retirada_padrao, 'pro_labore_padrao', v_cfg.pro_labore,
    'resultado', v_result, 'sugerida', priv.retirada_sugerida(v_cfg.retirada_padrao, v_result),
    'confirmada', case when v_ret.id is not null then jsonb_build_object(
      'valor', v_ret.valor, 'pro_labore', v_ret.pro_labore, 'distribuicao', v_ret.valor - v_ret.pro_labore,
      'sugerida', v_ret.sugerida, 'confirmado_em', v_ret.confirmado_em) end,
    'capital_pet', case when v_ret.id is not null then v_result - v_ret.valor end,
    'capital_acumulado', case when v_meses > 0 then v_acum end, 'meses_confirmados', v_meses,
    'vans', v_vans);
end $$;
