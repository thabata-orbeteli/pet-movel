-- 0124 · Indicadores, histórico de 12 meses e despesas por categoria (U26; Relatórios → aba "Previsão")
-- Só o administrador. Uma chamada: previsao_indicadores(mes, hoje) → {mes, indicadores, dia_semana, historico,
-- categorias, fornecedores}.
-- - Faturamento, custo e resultado vêm do resultado_mes (o mesmo número do "Resultado por van"); custo = faturamento −
--   resultado + receitas avulsas (como na meta, D-142: despesas, prestadores, rateio, DAS e reservas).
-- - Dias trabalhados da van = dias com ao menos um atendimento finalizado; total = soma dos dias das vans ÷ vans ativas
--   (de hoje), uma casa decimal. Procedimentos = pets atendidos (por atendimento). Por dia/por procedimento: divisões
--   simples; lucro por procedimento = ticket médio − custo por procedimento.
-- - Dias perdidos (van ativa): dia útil (priv.dias_uteis) antes de hoje sem atendimento finalizado da van.
-- - Faturamento por dia da semana: faturado nos dias com atendimento ÷ quantidade desses dias (a empresa toda).
-- - Histórico: o mês e os 11 anteriores; a média conta só meses com movimento (faturamento ou custo). Retirada e
--   Capital Pet ficam nulos até a U27.
-- - Despesas por categoria: lançamentos de despesa do mês (pelo mês de referência, estorno do cartão abate) + gastos
--   do caixa das vans (pela data) por categoria, mais as linhas "Prestadores" e "Reservas": o total = custo do mês.
--   % do total, média dos meses com movimento e variação (mês − média). Fornecedores: os 10 com mais gasto no mês.
-- PROVISÓRIA (D-147): ver docs/decisoes-pendentes.md.

create function priv.ind_linha(p_fat numeric, p_custo numeric, p_dias numeric, p_proc int) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'faturamento', p_fat, 'custo', p_custo, 'dias_trabalhados', p_dias, 'procedimentos', p_proc,
    'faturamento_dia', case when p_dias > 0 then round(p_fat / p_dias, 2) end,
    'procedimentos_dia', case when p_dias > 0 then round(p_proc / p_dias, 1) end,
    'ticket_medio', case when p_proc > 0 then round(p_fat / p_proc, 2) end,
    'custo_procedimento', case when p_proc > 0 then round(p_custo / p_proc, 2) end,
    'custo_dia', case when p_dias > 0 then round(p_custo / p_dias, 2) end,
    'lucro_procedimento', case when p_proc > 0 then round(p_fat / p_proc, 2) - round(p_custo / p_proc, 2) end)
$$;

-- indicadores de um mês (total e por van), a partir do resultado_mes já calculado
create function priv.ind_mes(p_empresa uuid, p_ini date, p_hoje date, p_res jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_fim   date := (p_ini + interval '1 month')::date;
  v_vans  int;
  v_tot   jsonb;
  v_lista jsonb;
  v_dias  numeric;
  v_proc  int;
  v_perd  int;
begin
  select count(*) into v_vans from public.van where empresa_id = p_empresa and ativa;

  with
  fin as (
    select a.id, a.van_id, a.data from public.atendimento a
    where a.empresa_id = p_empresa and a.situacao = 'finalizado' and a.data >= p_ini and a.data < v_fim
  ),
  proc as (
    select x.van_id, count(*)::int as n from (
      select distinct f.van_id, i.atendimento_id, i.pet_id
      from fin f join public.atendimento_item i on i.atendimento_id = f.id
      where i.feito is distinct from false) x
    group by x.van_id
  ),
  dt as (select f.van_id, count(distinct f.data)::int as n from fin f group by f.van_id),
  uteis as (
    select d::date as data from generate_series(p_ini, least(v_fim, p_hoje) - 1, interval '1 day') d
    where extract(isodow from d) <> 7
      and not exists (select 1 from public.feriado fe where fe.empresa_id = p_empresa and fe.data = d::date
                        and fe.abrangencia in ('nacional', 'estadual'))
  ),
  perd as (
    select vn.id as van_id, count(u.data)::int as n,
           coalesce(jsonb_agg(u.data order by u.data) filter (where u.data is not null), '[]'::jsonb) as datas
    from public.van vn
    left join uteis u on not exists (select 1 from fin f where f.van_id = vn.id and f.data = u.data)
    where vn.empresa_id = p_empresa and vn.ativa
    group by vn.id
  ),
  lin as (
    select (r ->> 'van_id')::uuid as van_id, r ->> 'nome' as nome, (r ->> 'ativa')::boolean as ativa,
           (r ->> 'faturamento')::numeric as fat,
           (r ->> 'faturamento')::numeric - (r ->> 'resultado')::numeric + (r ->> 'receitas')::numeric as custo
    from jsonb_array_elements(p_res -> 'vans') r
  )
  select coalesce(jsonb_agg(
           priv.ind_linha(l.fat, l.custo, coalesce(dt.n, 0), coalesce(proc.n, 0))
           || jsonb_build_object('van_id', l.van_id, 'nome', l.nome, 'ativa', l.ativa,
                                 'dias_perdidos', perd.n, 'datas_perdidas', coalesce(perd.datas, '[]'::jsonb))
           order by l.nome, l.van_id), '[]'::jsonb),
         coalesce(sum(dt.n), 0), coalesce(sum(proc.n), 0)::int, sum(perd.n)::int
  into v_lista, v_dias, v_proc, v_perd
  from lin l left join dt on dt.van_id = l.van_id left join proc on proc.van_id = l.van_id
  left join perd on perd.van_id = l.van_id;

  v_tot := priv.ind_linha(
    (p_res -> 'total' ->> 'faturamento')::numeric,
    (p_res -> 'total' ->> 'faturamento')::numeric - (p_res -> 'total' ->> 'resultado')::numeric
      + (p_res -> 'total' ->> 'receitas')::numeric,
    case when v_vans > 0 then round(v_dias / v_vans, 1) end, v_proc)
    || jsonb_build_object('dias_van', v_dias, 'vans_ativas', v_vans, 'dias_perdidos', coalesce(v_perd, 0),
                          'resultado', (p_res -> 'total' ->> 'resultado')::numeric);
  return jsonb_build_object('total', v_tot, 'vans', v_lista);
end $$;

-- despesas do mês por categoria: [{categoria, valor}] do maior para o menor (total = custo do mês)
create function priv.categorias_mes(p_empresa uuid, p_ini date, p_res jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with
  base as (
    select cg.nome as categoria, l.valor
    from public.lancamento_financeiro l join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = p_ini
    union all
    select cg.nome, mv.valor
    from public.movimento_caixa mv
    join public.caixa_van c on c.id = mv.caixa_van_id
    join public.categoria_gasto cg on cg.id = mv.categoria_gasto_id
    where mv.empresa_id = p_empresa and mv.tipo = 'gasto'
      and c.data >= p_ini and c.data < (p_ini + interval '1 month')::date
    union all
    select 'Prestadores', (p_res -> 'total' ->> 'prestadores')::numeric
    union all
    select 'Reservas', (p_res -> 'total' ->> 'reservas')::numeric
  ),
  soma as (select b.categoria, sum(b.valor) as valor from base b group by b.categoria having sum(b.valor) <> 0)
  select coalesce(jsonb_agg(jsonb_build_object('categoria', s.categoria, 'valor', s.valor)
                            order by s.valor desc, s.categoria), '[]'::jsonb)
  from soma s
$$;

create function public.previsao_indicadores(p_mes date, p_hoje date default null) returns jsonb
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

  for i in reverse 11..0 loop
    v_m    := (v_ini - make_interval(months => i))::date;
    v_res  := public.resultado_mes(v_m);
    v_ind  := priv.ind_mes(v_empresa, v_m, v_hoje, v_res);
    v_cats := priv.categorias_mes(v_empresa, v_m, v_res);
    t      := v_ind -> 'total';
    v_hist := v_hist || jsonb_build_array(jsonb_build_object(
      'mes', v_m, 'faturamento', t -> 'faturamento', 'custo', t -> 'custo', 'resultado', t -> 'resultado',
      'retirada', null, 'capital_pet', null,   -- U27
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

revoke execute on function priv.ind_linha(numeric, numeric, numeric, int), priv.ind_mes(uuid, date, date, jsonb),
  priv.categorias_mes(uuid, date, jsonb) from public, anon, authenticated;
revoke execute on function public.previsao_indicadores(date, date) from public, anon;
grant execute on function public.previsao_indicadores(date, date) to authenticated;
