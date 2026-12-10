-- 0125 · Retirada do sócio e Capital Pet (U27; requisitos Financeiro → "Meta, retirada e capital de giro")
-- Só o administrador (tabelas com politica_admin; funções com priv.is_admin). A van não lê nada disso.
-- - retirada_config: retirada padrão mensal e pró-labore (um por empresa). Fora da tabela empresa, que a equipe lê.
-- - retirada_mes: a retirada confirmada do mês (valor, pró-labore e distribuição congelados na confirmação).
-- - retirada_mes_resumo(mes): resultado do mês (vans somadas, do resultado_mes), sugestão = o padrão, ou o resultado
--   se for menor; zero se negativo (sem padrão: sem sugestão); a confirmada; pró-labore = o fixo (ou o valor, se
--   menor) e distribuição = o resto; Capital Pet = resultado − retirada; acumulado = soma dos meses confirmados até o
--   mês; por van: a retirada dividida igualmente pelas vans ativas do resultado (o centavo que sobra fica na última),
--   com a sobra de cada van (resultado da van − parte da retirada).
-- - confirmar_retirada(mes, valor): valor nulo = "Peguei isso" (a sugestão); senão o valor digitado (≥ 0). Pode
--   confirmar de novo para corrigir (vale a última). Mês fechado também (não muda o resultado das vans).
-- - fluxo_caixa: a retirada confirmada sai no mês de referência ('retirada', somada às saídas).
-- - previsao_indicadores: histórico de 12 meses com retirada e Capital Pet dos meses confirmados.
-- PROVISÓRIA (D-148): ver docs/decisoes-pendentes.md.

create table public.retirada_config (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id) unique,
  retirada_padrao numeric(12,2) check (retirada_padrao >= 0),
  pro_labore      numeric(12,2) check (pro_labore >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
select priv.preparar_tabela('public.retirada_config'::regclass);
select priv.politica_admin('public.retirada_config'::regclass);

create table public.retirada_mes (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  mes            date not null check (extract(day from mes) = 1),
  valor          numeric(12,2) not null check (valor >= 0),
  pro_labore     numeric(12,2) not null check (pro_labore >= 0 and pro_labore <= valor),
  sugerida       numeric(12,2),                 -- a sugestão no momento da confirmação (para conferência)
  confirmado_por uuid references public.usuario(id),
  confirmado_em  timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (empresa_id, mes)
);
select priv.preparar_tabela('public.retirada_mes'::regclass);
select priv.politica_admin('public.retirada_mes'::regclass);
select priv.fk_empresa('public.retirada_mes'::regclass, 'confirmado_por', 'public.usuario'::regclass);
-- só pela função (a sugestão e o pró-labore são calculados lá)
revoke insert, update, delete, truncate on public.retirada_mes from authenticated, anon;

-- resultado total do mês (vans somadas) e a sugestão
create function priv.retirada_sugerida(p_padrao numeric, p_resultado numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_padrao is not null then greatest(0, least(p_padrao, p_resultado)) end
$$;

create function public.retirada_mes_resumo(p_mes date) returns jsonb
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

  -- por van: só as ativas recebem parte; o último centavo fica na última ativa (o total bate)
  with l as (
    select (x ->> 'van_id')::uuid as van_id, x ->> 'nome' as nome, (x ->> 'ativa')::boolean as ativa,
           (x ->> 'resultado')::numeric as resultado, ord
    from jsonb_array_elements(v_res -> 'vans') with ordinality as t(x, ord)
  ),
  a as (
    select l.*, count(*) filter (where l.ativa) over () as n,
           row_number() over (partition by l.ativa order by l.ord) as k
    from l
  ),
  p as (
    select a.*, case when v_ret.id is null or not a.ativa then case when v_ret.id is null then null else 0 end
                     when a.k < a.n then round(v_ret.valor / a.n, 2)
                     else v_ret.valor - round(v_ret.valor / a.n, 2) * (a.n - 1) end as parte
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

create function public.confirmar_retirada(p_mes date, p_valor numeric default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_cfg     public.retirada_config;
  v_sug     numeric;
  v_valor   numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if p_valor is not null and p_valor < 0 then
    raise exception 'A retirada não pode ser negativa' using errcode = '22023';
  end if;
  select * into v_cfg from public.retirada_config where empresa_id = v_empresa;
  v_sug := priv.retirada_sugerida(v_cfg.retirada_padrao, (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric);
  v_valor := round(coalesce(p_valor, v_sug), 2);
  if v_valor is null then
    raise exception 'Sem retirada padrão: digite quanto pegou' using errcode = '22023';
  end if;
  insert into public.retirada_mes (empresa_id, mes, valor, pro_labore, sugerida, confirmado_por, confirmado_em)
  values (v_empresa, v_ini, v_valor, least(coalesce(v_cfg.pro_labore, 0), v_valor), v_sug, auth.uid(), now())
  on conflict (empresa_id, mes) do update set
    valor = excluded.valor, pro_labore = excluded.pro_labore, sugerida = excluded.sugerida,
    confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  return public.retirada_mes_resumo(v_ini);
end $$;

revoke execute on function priv.retirada_sugerida(numeric, numeric) from public, anon, authenticated;
revoke execute on function public.retirada_mes_resumo(date), public.confirmar_retirada(date, numeric) from public, anon;
grant execute on function public.retirada_mes_resumo(date), public.confirmar_retirada(date, numeric) to authenticated;

-- ---------------------------------------------------------------- fluxo de caixa: a retirada sai no mês
create or replace function public.fluxo_caixa(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
    and l.pago_em >= v_ini and l.pago_em < v_fim;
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
end $$;

-- ---------------------------------------------------------------- fase de testes
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('retirada_config', 'Retirada padrão do sócio', 18, false, true,
  $d$'padrão ' || priv.mt_reais(t.retirada_padrao) || ' · pró-labore ' || priv.mt_reais(t.pro_labore)$d$),
('retirada_mes', 'Retirada do mês', 57, true, true, $d$to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.valor)$d$);

-- ---------------------------------------------------------------- histórico de 12 meses com retirada e Capital Pet
create or replace function public.previsao_indicadores(p_mes date, p_hoje date default null) returns jsonb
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
