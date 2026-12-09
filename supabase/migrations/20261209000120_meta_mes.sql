-- 0120 · Meta do mês e acompanhamento (U25, Thábata 09/12; aba "Previsão" em Relatórios)
-- - Dias úteis: segunda a sábado, menos feriados nacionais e estaduais cadastrados (municipal não tira o dia).
-- - meta_mes: por mês, o que o Carlos digita: custo por dia útil, retirada prevista e meta própria. Só o administrador.
-- - Custo por dia útil sugerido = custo dos meses fechados antes do mês (até os 12 últimos) ÷ dias úteis desses meses.
--   Custo de um mês = faturamento − resultado + receitas avulsas do resultado_mes (despesas, prestadores, rateio, DAS
--   e reservas; a receita avulsa não abate custo — D-141).
-- - Meta calculada = custo por dia útil (digitado, senão sugerido) × dias úteis + retirada prevista; meta = digitada,
--   senão calculada. Meta por dia = meta ÷ dias úteis; meta por van = meta por dia ÷ vans ativas (de hoje).
-- - meta_mes_acompanhamento(mes, hoje): dia × van com faturado (atendimentos finalizados), meta e diferença; dia não
--   útil não tem meta (o faturado é "a mais"); acumulado até hoje × meta até hoje; projeção = faturado dos dias antes
--   de hoje ÷ dias úteis antes de hoje × dias úteis do mês (sem dia útil passado: sem projeção).

create table public.meta_mes (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default priv.empresa_id() references public.empresa(id),
  mes               date not null check (extract(day from mes) = 1),
  custo_dia_util    numeric(12,2) check (custo_dia_util >= 0),     -- digitado; null = usar o sugerido
  retirada_prevista numeric(12,2) check (retirada_prevista >= 0),
  meta_digitada     numeric(12,2) check (meta_digitada > 0),       -- null = usar a calculada
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (empresa_id, mes)
);
select priv.preparar_tabela('public.meta_mes'::regclass);
select priv.politica_admin('public.meta_mes'::regclass);

-- Dias úteis em [p_ini, p_fim)
create function priv.dias_uteis(p_empresa uuid, p_ini date, p_fim date) returns int
language sql stable set search_path = '' as $$
  select count(*)::int
  from generate_series(p_ini, p_fim - 1, interval '1 day') d
  where extract(isodow from d) <> 7
    and not exists (select 1 from public.feriado f
                    where f.empresa_id = p_empresa and f.data = d::date and f.abrangencia in ('nacional', 'estadual'))
$$;

create function public.meta_mes_acompanhamento(p_mes date, p_hoje date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa   uuid := priv.empresa_id();
  v_ini       date := date_trunc('month', p_mes)::date;
  v_fim       date;
  v_hoje      date := coalesce(p_hoje, priv.hoje());
  v_dias      int;
  v_vans      int;
  v_cfg       public.meta_mes;
  v_custo_tot numeric := 0;
  v_dias_tot  int := 0;
  v_meses     int := 0;
  v_r         jsonb;
  m           record;
  v_sugerido  numeric;
  v_custo     numeric;
  v_calc      numeric;
  v_meta      numeric;
  v_meta_dia  numeric;
  v_meta_van  numeric;
  v_lista     jsonb;
  v_vans_lst  jsonb;
  v_acum      jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim  := (v_ini + interval '1 month')::date;
  v_dias := priv.dias_uteis(v_empresa, v_ini, v_fim);
  select count(*) into v_vans from public.van where empresa_id = v_empresa and ativa;
  select * into v_cfg from public.meta_mes where empresa_id = v_empresa and mes = v_ini;

  -- custo sugerido: meses fechados antes deste, até os 12 últimos
  for m in
    select mf.mes from public.mes_financeiro mf
    where mf.empresa_id = v_empresa and mf.situacao = 'fechado' and mf.mes < v_ini
    order by mf.mes desc limit 12
  loop
    v_r := public.resultado_mes(m.mes) -> 'total';
    v_custo_tot := v_custo_tot + (v_r ->> 'faturamento')::numeric - (v_r ->> 'resultado')::numeric + (v_r ->> 'receitas')::numeric;
    v_dias_tot  := v_dias_tot + priv.dias_uteis(v_empresa, m.mes, (m.mes + interval '1 month')::date);
    v_meses     := v_meses + 1;
  end loop;
  if v_dias_tot > 0 then
    v_sugerido := round(v_custo_tot / v_dias_tot, 2);
  end if;

  v_custo := coalesce(v_cfg.custo_dia_util, v_sugerido);
  if v_custo is not null then
    v_calc := round(v_custo * v_dias + coalesce(v_cfg.retirada_prevista, 0), 2);
  end if;
  v_meta := coalesce(v_cfg.meta_digitada, v_calc);
  if v_meta is not null and v_dias > 0 then
    v_meta_dia := round(v_meta / v_dias, 2);
    if v_vans > 0 then
      v_meta_van := round(v_meta / v_dias / v_vans, 2);
    end if;
  end if;

  with
  fat as (
    select a.data, a.van_id, sum(v.valor) as valor
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
    group by a.data, a.van_id
  ),
  vans as (
    select vn.id, vn.nome from public.van vn
    where vn.empresa_id = v_empresa and (vn.ativa or exists (select 1 from fat where fat.van_id = vn.id))
  ),
  dias as (
    select d::date as data,
           extract(isodow from d) <> 7 and not exists (
             select 1 from public.feriado f where f.empresa_id = v_empresa and f.data = d::date
               and f.abrangencia in ('nacional', 'estadual')) as util,
           (select string_agg(f.nome, ', ' order by f.nome) from public.feriado f
             where f.empresa_id = v_empresa and f.data = d::date and f.abrangencia in ('nacional', 'estadual')) as feriado
    from generate_series(v_ini, v_fim - 1, interval '1 day') d
  ),
  cel as (
    select dd.data, dd.util, dd.feriado, vs.id as van_id, vs.nome, coalesce(fat.valor, 0) as faturado,
           case when dd.util then v_meta_van end as meta
    from dias dd cross join vans vs
    left join fat on fat.data = dd.data and fat.van_id = vs.id
  ),
  por_dia as (
    select c.data, c.util, c.feriado, sum(c.faturado) as faturado,
           case when c.util then v_meta_dia end as meta,
           jsonb_agg(jsonb_build_object('van_id', c.van_id, 'faturado', c.faturado, 'meta', c.meta,
                                        'diferenca', c.faturado - coalesce(c.meta, 0)) order by c.nome, c.van_id) as vans
    from cel c group by c.data, c.util, c.feriado
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'data', p.data, 'util', p.util, 'feriado', p.feriado, 'faturado', p.faturado, 'meta', p.meta,
           'diferenca', p.faturado - coalesce(p.meta, 0), 'vans', p.vans) order by p.data), '[]'::jsonb),
         (select coalesce(jsonb_agg(jsonb_build_object('van_id', vs.id, 'nome', vs.nome) order by vs.nome, vs.id), '[]'::jsonb) from vans vs),
         jsonb_build_object(
           'faturado', coalesce(sum(p.faturado) filter (where p.data <= v_hoje), 0),
           'dias_uteis_ate_hoje', count(*) filter (where p.util and p.data <= v_hoje),
           'meta_ate_hoje', case when v_meta is not null and v_dias > 0
                              then round(v_meta / v_dias * count(*) filter (where p.util and p.data <= v_hoje), 2) end,
           'dias_uteis_passados', count(*) filter (where p.util and p.data < v_hoje),
           'projecao', case when count(*) filter (where p.util and p.data < v_hoje) > 0
                         then round(coalesce(sum(p.faturado) filter (where p.data < v_hoje), 0)
                                    / count(*) filter (where p.util and p.data < v_hoje) * v_dias, 2) end)
  into v_lista, v_vans_lst, v_acum
  from por_dia p;

  v_acum := v_acum || jsonb_build_object('diferenca',
    case when v_acum ->> 'meta_ate_hoje' is not null
         then (v_acum ->> 'faturado')::numeric - (v_acum ->> 'meta_ate_hoje')::numeric end);

  return jsonb_build_object(
    'mes', v_ini, 'dias_uteis', v_dias, 'vans_ativas', v_vans,
    'custo_sugerido', v_sugerido, 'meses_base', v_meses, 'custo_digitado', v_cfg.custo_dia_util,
    'custo_dia_util', v_custo, 'retirada_prevista', v_cfg.retirada_prevista,
    'meta_calculada', v_calc, 'meta_digitada', v_cfg.meta_digitada, 'meta', v_meta,
    'meta_dia', v_meta_dia, 'meta_van', v_meta_van,
    'vans', v_vans_lst, 'dias', v_lista, 'acumulado', v_acum);
end $$;

revoke execute on function priv.dias_uteis(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.meta_mes_acompanhamento(date, date) from public, anon;
grant execute on function public.meta_mes_acompanhamento(date, date) to authenticated;

-- fase de testes: a meta digitada é lançamento e pode ser apagada
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('meta_mes', 'Meta do mês', 56, true, true,
  $d$to_char(t.mes, 'MM/YYYY') || coalesce(' · meta ' || priv.mt_reais(t.meta_digitada), '')$d$);
