-- Capital Pet pelo dinheiro (Tata 30/12): o que entrou menos o que saiu no mês (Entradas e saídas), já sem a retirada dos
-- sócios, no lugar de "resultado − retirada" (que conta serviço ainda não recebido). O resultado e a parte de cada van não mudam.
-- Conta da empresa que o sócio já pegou sai no dia do Pix, mesmo sem "Pago". Resto igual à 20261230200000.
CREATE OR REPLACE FUNCTION priv.movimento_ate(p_empresa uuid, p_ini date, p_ate date)
 RETURNS TABLE(tipo text, categoria text, valor numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with base as (
    select 'entrada' as tipo, 'Clientes' as categoria, p.valor
    from public.pagamento p
    where p.empresa_id = p_empresa and p.estornado_em is null and p.data >= p_ini and p.data < p_ate
    union all
    select 'entrada', 'Outras receitas', l.valor
    from public.lancamento_financeiro l
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = p_ini and l.data < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), l.valor
    from public.lancamento_financeiro l
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.acerto is distinct from 'do_socio' and
      coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) >= p_ini
      and coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), m.valor
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = p_empresa and m.tipo = 'gasto' and c.data >= p_ini and c.data < p_ate
    union all
    select 'saida', 'Prestadores', round((s.congelado ->> 'total')::numeric, 2)
    from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= p_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < p_ate
    union all
    select 'saida', 'Prestadores', v.valor
    from public.vale v
    where v.empresa_id = p_empresa and v.apagado_em is null and v.data >= p_ini and v.data < p_ate
  )
  select b.tipo, b.categoria, sum(b.valor) from base b group by b.tipo, b.categoria
$function$;

CREATE OR REPLACE FUNCTION public.fluxo_caixa(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_rec     numeric; v_rav numeric; v_desp numeric; v_gasto numeric; v_prest numeric; v_vale numeric; v_ret numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  select coalesce(sum(p.valor), 0) into v_rec from public.pagamento p
  where p.empresa_id = v_empresa and p.estornado_em is null and p.data >= v_ini and p.data < v_fim;
  select coalesce(sum(l.valor), 0) into v_rav
  from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = v_ini;
  -- despesa paga no mês (conta a pagar ainda não paga fica fora)
  select coalesce(sum(l.valor), 0) into v_desp
  from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.acerto is distinct from 'do_socio'
    and coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) >= v_ini
    and coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) < v_fim;
  select coalesce(sum(m.valor), 0) into v_gasto from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
  where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim;
  select coalesce(sum(round((s.congelado ->> 'total')::numeric, 2)), 0) into v_prest from public.semana_pagamento s
  where s.empresa_id = v_empresa and s.pago_em is not null
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim;
  select coalesce(sum(v.valor), 0) into v_vale from public.vale v
  where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim;
  select coalesce(sum(r.valor), 0) into v_ret from public.retirada_mes r where r.empresa_id = v_empresa and r.mes = v_ini;
  return jsonb_build_object(
    'mes', v_ini, 'recebido', v_rec, 'receitas_avulsas', v_rav, 'despesas', v_desp, 'gastos_caixa', v_gasto,
    'prestadores', v_prest, 'vales', v_vale, 'retirada', v_ret,
    'entradas', v_rec + v_rav, 'saidas', v_desp + v_gasto + v_prest + v_vale + v_ret,
    'saldo', v_rec + v_rav - v_desp - v_gasto - v_prest - v_vale - v_ret);
end $function$;

CREATE OR REPLACE FUNCTION public.retirada_mes_resumo(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_ret     public.retirada_mes;
  v_res     jsonb;
  v_result  numeric;
  v_fluxo   jsonb;
  v_vans    jsonb;
  v_socios  jsonb;
  v_padrao  numeric;
  v_pl      numeric;
  v_pend    int;
  v_acum    numeric := 0;
  v_meses   int := 0;
  m         record;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  select * into v_ret from public.retirada_mes where empresa_id = v_empresa and mes = v_ini;
  v_res    := public.resultado_mes(v_ini);
  v_result := (v_res -> 'total' ->> 'resultado')::numeric;
  v_fluxo  := public.fluxo_caixa(v_ini);

  select coalesce(jsonb_agg(jsonb_build_object(
           'socio_id', s.socio_id, 'nome', s.nome, 'cpf', s.cpf, 'ativo', s.ativo,
           'pro_labore_padrao', s.pro_labore, 'retirada_padrao', s.retirada_padrao, 'sugerida', s.sugerida,
           'confirmada', case when rs.id is not null then jsonb_build_object(
             'valor', rs.valor, 'pro_labore', rs.pro_labore, 'distribuicao', coalesce(rs.transferido, rs.valor) - rs.pro_labore,
             'sugerida', rs.sugerida, 'confirmado_em', rs.confirmado_em) end) order by s.ordem), '[]'::jsonb),
         sum(s.retirada_padrao) filter (where s.ativo), sum(s.pro_labore) filter (where s.ativo),
         count(*) filter (where s.ativo and rs.id is null)
  into v_socios, v_padrao, v_pl, v_pend
  from priv.retirada_socios(v_empresa, v_ini, v_result) s
  left join public.retirada_socio_mes rs on rs.socio_id = s.socio_id and rs.mes = v_ini;

  -- por van: proporcional ao resultado positivo de cada van (D-150; igual a 0127)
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

  for m in select rm.mes from public.retirada_mes rm
           where rm.empresa_id = v_empresa and rm.mes <= v_ini order by rm.mes loop
    v_acum  := v_acum + (public.fluxo_caixa(m.mes) ->> 'saldo')::numeric;
    v_meses := v_meses + 1;
  end loop;

  return jsonb_build_object(
    'mes', v_ini, 'fechado', v_res -> 'fechado',
    'retirada_padrao', v_padrao, 'pro_labore_padrao', v_pl,
    'resultado', v_result, 'sugerida', priv.retirada_sugerida(v_padrao, v_result),
    'socios', v_socios, 'socios_pendentes', v_pend,
    'confirmada', case when v_ret.id is not null then jsonb_build_object(
      'valor', v_ret.valor, 'pro_labore', v_ret.pro_labore, 'distribuicao', coalesce(v_ret.transferido, v_ret.valor) - v_ret.pro_labore,
      'sugerida', v_ret.sugerida, 'confirmado_em', v_ret.confirmado_em) end,
    'capital_pet', case when v_ret.id is not null then (v_fluxo ->> 'saldo')::numeric end,
    'entrou', v_fluxo -> 'entradas', 'saiu', (v_fluxo ->> 'saidas')::numeric - (v_fluxo ->> 'retirada')::numeric,
    'capital_acumulado', case when v_meses > 0 then v_acum end, 'meses_confirmados', v_meses,
    'vans', v_vans);
end $function$;

CREATE OR REPLACE FUNCTION public.previsao_indicadores(p_mes date, p_hoje date DEFAULT NULL::date, p_meses integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_m       date;
  v_res     jsonb;
  v_ind     jsonb;
  v_cats    jsonb;
  v_atual   jsonb;
  v_cats_at jsonb;
  v_hist    jsonb := '[]'::jsonb;
  v_media   jsonb;
  v_cat_med jsonb;
  v_n       int;
  v_total   numeric;
  v_categ   jsonb;
  v_forn    jsonb;
  v_dsem    jsonb;
  t         jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if p_meses is null or p_meses < 1 or p_meses > 36 then
    raise exception 'O histórico vai de 1 a 36 meses' using errcode = '22023';
  end if;

  for i in reverse (p_meses - 1)..0 loop
    v_m    := (v_ini - make_interval(months => i))::date;
    v_res  := public.resultado_mes(v_m);
    v_ind  := priv.ind_mes(v_empresa, v_m, v_hoje, v_res);
    v_cats := priv.categorias_mes(v_empresa, v_m, v_res);
    t      := v_ind -> 'total';
    v_hist := v_hist || jsonb_build_array(jsonb_build_object(
      'mes', v_m, 'faturamento', t -> 'faturamento', 'custo', t -> 'custo', 'resultado', t -> 'resultado',
      'retirada', (select rm.valor from public.retirada_mes rm where rm.empresa_id = v_empresa and rm.mes = v_m),
      'capital_pet', (select (public.fluxo_caixa(v_m) ->> 'saldo')::numeric from public.retirada_mes rm
                      where rm.empresa_id = v_empresa and rm.mes = v_m),
      'dias_trabalhados', t -> 'dias_trabalhados', 'procedimentos', t -> 'procedimentos',
      'ticket_medio', t -> 'ticket_medio', 'lucro_procedimento', t -> 'lucro_procedimento',
      'movimento', (t ->> 'faturamento')::numeric <> 0 or (t ->> 'custo')::numeric <> 0,
      'categorias', coalesce((select jsonb_object_agg(c ->> 'categoria', (c ->> 'valor')::numeric)
                              from jsonb_array_elements(v_cats) c), '{}'::jsonb)));
    if i = 0 then
      v_atual := v_ind;
      v_cats_at := v_cats;
    end if;
  end loop;

  -- média dos meses com movimento
  select count(*) into v_n from jsonb_array_elements(v_hist) h where (h ->> 'movimento')::boolean;
  if v_n > 0 then
    select jsonb_object_agg(k, (select round(avg((h ->> k)::numeric), case when k in ('dias_trabalhados') then 1 else 2 end)
                                from jsonb_array_elements(v_hist) h where (h ->> 'movimento')::boolean))
    into v_media
    from unnest(array['faturamento', 'custo', 'resultado', 'retirada', 'capital_pet', 'dias_trabalhados',
                      'procedimentos', 'ticket_medio', 'lucro_procedimento']) k;
    select coalesce(jsonb_object_agg(x.cat, round(x.soma / v_n, 2)), '{}'::jsonb) into v_cat_med
    from (select c.key as cat, sum((c.value #>> '{}')::numeric) as soma
          from jsonb_array_elements(v_hist) h, jsonb_each(h -> 'categorias') c
          where (h ->> 'movimento')::boolean group by c.key) x;
    v_media := v_media || jsonb_build_object('meses', v_n, 'categorias', v_cat_med);
  end if;

  -- categorias do mês: %, média e variação; categorias só de outros meses entram com 0 no mês
  select sum((c ->> 'valor')::numeric) into v_total from jsonb_array_elements(v_cats_at) c;
  select coalesce(jsonb_agg(jsonb_build_object(
           'categoria', x.cat, 'valor', x.valor,
           'percentual', case when v_total > 0 then round(x.valor / v_total * 100, 1) end,
           'media', x.media, 'variacao', case when x.media is not null then x.valor - x.media end)
           order by x.valor desc, x.cat), '[]'::jsonb)
  into v_categ
  from (
    select coalesce(a.cat, m.key) as cat, coalesce(a.valor, 0) as valor, (m.value #>> '{}')::numeric as media
    from (select c ->> 'categoria' as cat, (c ->> 'valor')::numeric as valor from jsonb_array_elements(v_cats_at) c) a
    full join jsonb_each(coalesce(v_cat_med, '{}'::jsonb)) m on m.key = a.cat
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('fornecedor', f.nome, 'valor', f.valor) order by f.valor desc, f.nome), '[]'::jsonb)
  into v_forn
  from (
    select fo.nome, sum(l.valor) as valor
    from public.lancamento_financeiro l join public.fornecedor fo on fo.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = v_ini and l.acerto is distinct from 'do_socio'
    group by fo.nome having sum(l.valor) <> 0
    order by sum(l.valor) desc, fo.nome limit 10
  ) f;

  with
  dia as (
    select a.data, sum(v.valor) as valor
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.empresa_id = v_empresa and a.situacao = 'finalizado'
      and a.data >= v_ini and a.data < (v_ini + interval '1 month')::date
    group by a.data
  ),
  ds as (select extract(isodow from d.data)::int as dow, count(*)::int as dias, sum(d.valor) as fat from dia d group by 1)
  select jsonb_agg(jsonb_build_object(
           'dia_semana', s.dow,
           'nome', (array['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'])[s.dow],
           'dias', coalesce(ds.dias, 0), 'faturamento', coalesce(ds.fat, 0),
           'media', case when ds.dias > 0 then round(ds.fat / ds.dias, 2) end) order by s.dow)
  into v_dsem
  from generate_series(1, 7) s(dow) left join ds on ds.dow = s.dow
  where s.dow < 7 or ds.dias > 0;

  return jsonb_build_object('mes', v_ini, 'indicadores', v_atual, 'dia_semana', v_dsem,
    'historico', jsonb_build_object('meses', v_hist, 'media', v_media),
    'categorias', v_categ, 'fornecedores', v_forn);
end $function$;
