-- 0126 · Histórico da aba Previsão com período escolhido (Thábata 10/12, D-149)
-- previsao_indicadores ganha p_meses (1 a 36, padrão 12): o histórico mostra o mês escolhido e os (p_meses − 1)
-- anteriores, com a média dos meses com movimento. O mês escolhido no topo de Relatórios é o fim do período.

drop function public.previsao_indicadores(date, date);
create function public.previsao_indicadores(p_mes date, p_hoje date default null, p_meses int default 12) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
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
      'capital_pet', (select (t ->> 'resultado')::numeric - rm.valor from public.retirada_mes rm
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
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = v_ini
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
end $$;

revoke execute on function public.previsao_indicadores(date, date, int) from public, anon;
grant execute on function public.previsao_indicadores(date, date, int) to authenticated;
