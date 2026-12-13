-- U51 · Meio expediente e folga da empresa (Thábata 13/12).
-- - feriado.abrangencia = 'empresa' é um dia da empresa: sem expediente (conta 0 dia útil, ex.: 31/12) ou
--   meio expediente (meio_expediente = true, conta 0,5, ex.: véspera de Natal). Nacional/estadual = 0;
--   municipal não tira o dia (como antes). Dois cadastros no mesmo dia: vale o menor.
-- - priv.fracao_util(empresa, dia) dá a fração; priv.dias_uteis passa a somar frações (numeric).
-- - meta_mes_acompanhamento: meta do dia e da van × fração (meio expediente = metade), acumulados e projeção por
--   fração, retorno novo 'meio_expediente' por dia. Indicadores (dias perdidos): dia com fração > 0 conta.

alter table public.feriado add column meio_expediente boolean not null default false;
alter table public.feriado add constraint feriado_meio_expediente_so_empresa
  check (not meio_expediente or abrangencia = 'empresa');

-- Fração útil do dia: domingo 0; senão o menor entre os cadastros do dia (sem cadastro = 1)
create function priv.fracao_util(p_empresa uuid, p_dia date) returns numeric
language sql stable set search_path = '' as $$
  select case when extract(isodow from p_dia) = 7 then 0
              else coalesce((select min(case when f.abrangencia = 'municipal' then 1
                                             when f.abrangencia = 'empresa' and f.meio_expediente then 0.5
                                             else 0 end)
                             from public.feriado f where f.empresa_id = p_empresa and f.data = p_dia), 1) end
$$;

drop function priv.dias_uteis(uuid, date, date);
-- Dias úteis em [p_ini, p_fim), com fração (meio expediente = 0,5)
create function priv.dias_uteis(p_empresa uuid, p_ini date, p_fim date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(priv.fracao_util(p_empresa, d::date)), 0)
  from generate_series(p_ini, p_fim - 1, interval '1 day') d
$$;
revoke execute on function priv.dias_uteis(uuid, date, date), priv.fracao_util(uuid, date) from public, anon, authenticated;

create or replace function priv.ind_mes(p_empresa uuid, p_ini date, p_hoje date, p_res jsonb) returns jsonb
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
    where priv.fracao_util(p_empresa, d::date) > 0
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


create or replace function public.meta_mes_acompanhamento(p_mes date, p_hoje date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa   uuid := priv.empresa_id();
  v_ini       date := date_trunc('month', p_mes)::date;
  v_fim       date;
  v_hoje      date := coalesce(p_hoje, priv.hoje());
  v_dias      numeric;
  v_vans      int;
  v_cfg       public.meta_mes;
  v_custo_tot numeric := 0;
  v_dias_tot  numeric := 0;
  v_meses     int := 0;
  v_r         jsonb;
  m           record;
  v_sugerido  numeric;
  v_anterior  numeric;
  v_ret_soc   numeric;
  v_retirada  numeric;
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

  -- U50: sem mês fechado, o último custo digitado num mês anterior
  select mm.custo_dia_util into v_anterior from public.meta_mes mm
  where mm.empresa_id = v_empresa and mm.mes < v_ini and mm.custo_dia_util is not null
  order by mm.mes desc limit 1;
  -- U50: retirada vazia = soma da retirada padrão dos sócios ativos
  select sum(s.retirada_padrao) into v_ret_soc from public.socio s where s.empresa_id = v_empresa and s.ativo;
  v_retirada := coalesce(v_cfg.retirada_prevista, v_ret_soc);

  v_custo := coalesce(v_cfg.custo_dia_util, v_sugerido, v_anterior);
  if v_custo is not null then
    v_calc := round(v_custo * v_dias + coalesce(v_retirada, 0), 2);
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
  dias0 as (
    select d::date as data, priv.fracao_util(v_empresa, d::date) as fr,
           (select string_agg(f.nome, ', ' order by f.nome) from public.feriado f
             where f.empresa_id = v_empresa and f.data = d::date and f.abrangencia <> 'municipal') as feriado
    from generate_series(v_ini, v_fim - 1, interval '1 day') d
  ),
  dias as (select dd.*, dd.fr > 0 as util from dias0 dd),
  cel as (
    select dd.data, dd.util, dd.fr, dd.feriado, vs.id as van_id, vs.nome, coalesce(fat.valor, 0) as faturado,
           case when dd.util and v_meta_van is not null then round(v_meta / v_dias / v_vans * dd.fr, 2) end as meta
    from dias dd cross join vans vs
    left join fat on fat.data = dd.data and fat.van_id = vs.id
  ),
  por_dia as (
    select c.data, c.util, c.fr, c.feriado, sum(c.faturado) as faturado,
           case when c.util and v_meta_dia is not null then round(v_meta / v_dias * c.fr, 2) end as meta,
           jsonb_agg(jsonb_build_object('van_id', c.van_id, 'faturado', c.faturado, 'meta', c.meta,
                                        'diferenca', c.faturado - coalesce(c.meta, 0)) order by c.nome, c.van_id) as vans
    from cel c group by c.data, c.util, c.fr, c.feriado
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'data', p.data, 'util', p.util, 'meio_expediente', p.fr = 0.5, 'feriado', p.feriado, 'faturado', p.faturado, 'meta', p.meta,
           'diferenca', p.faturado - coalesce(p.meta, 0), 'vans', p.vans) order by p.data), '[]'::jsonb),
         (select coalesce(jsonb_agg(jsonb_build_object('van_id', vs.id, 'nome', vs.nome) order by vs.nome, vs.id), '[]'::jsonb) from vans vs),
         jsonb_build_object(
           'faturado', coalesce(sum(p.faturado) filter (where p.data <= v_hoje), 0),
           'dias_uteis_ate_hoje', coalesce(sum(p.fr) filter (where p.data <= v_hoje), 0),
           'meta_ate_hoje', case when v_meta is not null and v_dias > 0
                              then round(v_meta / v_dias * coalesce(sum(p.fr) filter (where p.data <= v_hoje), 0), 2) end,
           'dias_uteis_passados', coalesce(sum(p.fr) filter (where p.data < v_hoje), 0),
           'projecao', case when coalesce(sum(p.fr) filter (where p.data < v_hoje), 0) > 0
                         then round(coalesce(sum(p.faturado) filter (where p.data < v_hoje), 0)
                                    / sum(p.fr) filter (where p.data < v_hoje) * v_dias, 2) end)
  into v_lista, v_vans_lst, v_acum
  from por_dia p;

  v_acum := v_acum || jsonb_build_object('diferenca',
    case when v_acum ->> 'meta_ate_hoje' is not null
         then (v_acum ->> 'faturado')::numeric - (v_acum ->> 'meta_ate_hoje')::numeric end);

  return jsonb_build_object(
    'mes', v_ini, 'dias_uteis', v_dias, 'vans_ativas', v_vans,
    'custo_sugerido', v_sugerido, 'meses_base', v_meses, 'custo_digitado', v_cfg.custo_dia_util,
    'custo_dia_util', v_custo, 'retirada_prevista', v_cfg.retirada_prevista,
    'custo_anterior', v_anterior,
    'custo_origem', case when v_cfg.custo_dia_util is not null then 'digitado' when v_sugerido is not null then 'media'
                         when v_anterior is not null then 'mes_anterior' end,
    'retirada_sugerida', v_ret_soc, 'retirada_usada', v_retirada,
    'retirada_origem', case when v_cfg.retirada_prevista is not null then 'digitada' when v_ret_soc is not null then 'socios' end,
    'meta_calculada', v_calc, 'meta_digitada', v_cfg.meta_digitada, 'meta', v_meta,
    'meta_dia', v_meta_dia, 'meta_van', v_meta_van,
    'vans', v_vans_lst, 'dias', v_lista, 'acumulado', v_acum);
end $$;
