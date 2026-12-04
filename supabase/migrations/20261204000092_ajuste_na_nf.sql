-- 0092 · Ajuste à mão do Carlos entra na NF do mês e no resultado, como o extra (U01; Thábata 04/12, D-123 item 2)
-- - priv.partes_ganho: o ajuste ("ajuste", com sinal) vai junto com o extra, na van escolhida para o extra ou na
--   van da semana. Semanas pagas daqui em diante congelam vans_ganho já com ele (marca ganho_com_ajuste).
-- - priv.ganho_van: semana paga antes (vans_ganho sem o ajuste) soma o ajuste na mesma van, na leitura; nada gravado
--   muda.
-- - nf_do_mes: total = semana + comissões + extra + correções (ganho) + ajuste. O campo "ajuste" continua na resposta.

create or replace function priv.partes_ganho(p_empresa uuid, p_prestador uuid, p_semana date, p_c jsonb, p_van_extra uuid)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with vs as (select priv.van_da_semana(p_empresa, p_prestador, p_semana) as van),
  partes as (
    select pd.van_id, pd.valor
    from priv.partes_dias(p_empresa, p_prestador, p_semana,
           (select coalesce(jsonb_agg(x - 'vales'), '[]'::jsonb) from jsonb_array_elements(coalesce(p_c -> 'dias', '[]'::jsonb)) x)) pd
    union all
    select coalesce(p_van_extra, vs.van), coalesce((p_c ->> 'extra')::numeric, 0) + coalesce((p_c ->> 'ajuste')::numeric, 0) from vs
    union all
    select priv.van_da_semana(p_empresa, p_prestador, (e ->> 'semana')::date), (e ->> 'ganho')::numeric
    from jsonb_array_elements(coalesce(p_c -> 'ajuste_semanas', '[]'::jsonb)) e where e ? 'ganho'
  ),
  -- total = soma exata das partes (o arredondamento por van não pode mudar o total)
  total as (select round(coalesce(sum(p.valor), 0), 2) as v from partes p),
  s as (select p.van_id, round(sum(p.valor), 2) as valor from partes p where p.van_id is not null group by p.van_id),
  o as (select s.*, row_number() over (order by vn.nome, vn.id) as ordem from s join public.van vn on vn.id = s.van_id)
  select o.van_id, case when o.ordem = 1 then o.valor + t.v - (select sum(valor) from s) else o.valor end
  from o, total t
$$;

create or replace function priv.congelar_ganho() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pago_em is not null and new.congelado is not null and not (new.congelado ? 'vans_ganho') then
    new.congelado := new.congelado || jsonb_build_object(
      'vans_ganho', coalesce((select jsonb_object_agg(p.van_id, p.valor)
                              from priv.partes_ganho(new.empresa_id, new.prestador_id, new.semana, new.congelado, new.van_id) p
                              where p.van_id is not null and p.valor <> 0), '{}'::jsonb),
      'ganho_com_ajuste', true);
  end if;
  return new;
end $$;

create or replace function priv.ganho_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  sem as (
    select s.* from m, public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana + 5 >= m.ini and s.semana + 5 < m.fim
  ),
  partes as (
    select (v.key)::uuid as van_id, (v.value #>> '{}')::numeric as valor
    from sem x, jsonb_each(x.congelado -> 'vans_ganho') v
    union all
    -- semana congelada antes da 0092 (vans_ganho sem o ajuste à mão): o ajuste na van do extra, como agora
    select coalesce(x.van_id, priv.van_da_semana(p_empresa, x.prestador_id, x.semana)), (x.congelado ->> 'ajuste')::numeric
    from sem x
    where x.congelado ? 'vans_ganho' and not (x.congelado ? 'ganho_com_ajuste') and coalesce((x.congelado ->> 'ajuste')::numeric, 0) <> 0
    union all
    select p.van_id, p.valor from sem x, lateral priv.partes_ganho(p_empresa, x.prestador_id, x.semana, x.congelado, x.van_id) p
    where not (x.congelado ? 'vans_ganho')
  )
  select p.van_id, sum(p.valor) from partes p where p.van_id is not null group by p.van_id
$$;

create or replace function public.nf_do_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  return (
    with pagas as (
      select sp.prestador_id, sp.semana, sp.congelado c
      from public.semana_pagamento sp
      where sp.empresa_id = v_empresa and sp.pago_em is not null
        and sp.semana + 5 >= v_ini and sp.semana + 5 < v_fim
    ),
    valores as (
      select g.prestador_id, g.semana,
             coalesce((c ->> 'valor_diarias')::numeric, 0) + coalesce((c ->> 'valor_horas')::numeric, 0) as semana_valor,
             coalesce((c ->> 'comissoes')::numeric, 0) + coalesce((c ->> 'comissoes_g')::numeric, 0) as comissoes,
             coalesce((c ->> 'extra')::numeric, 0) as extra,
             -- correções de semanas pagas: só a parte de ganho (D-121)
             coalesce((select sum((e ->> 'ganho')::numeric)
                       from jsonb_array_elements(coalesce(c -> 'ajuste_semanas', '[]'::jsonb)) e where e ? 'ganho'), 0) as correcoes,
             coalesce((c ->> 'ajuste')::numeric, 0) as ajuste
      from pagas g
    ),
    pessoas as (
      select v.prestador_id, p.nome, p.funcao, p.forma_pagamento,
             sum(v.semana_valor) as semana, sum(v.comissoes) as comissoes, sum(v.extra) as extra,
             sum(v.correcoes) as correcoes, sum(v.ajuste) as ajuste, array_agg(v.semana order by v.semana) as semanas
      from valores v join public.prestador p on p.id = v.prestador_id and p.empresa_id = v_empresa
      group by v.prestador_id, p.nome, p.funcao, p.forma_pagamento
    ),
    semanas as (   -- segundas-feiras cujo sábado cai no mês
      select s::date as semana,
             (select count(*) from pagas g where g.semana = s::date) as pagas
      from generate_series(v_ini - 5, v_fim - 6, interval '1 day') s
      where extract(isodow from s) = 1
    )
    select jsonb_build_object(
      'mes', v_ini,
      'semanas', coalesce((select jsonb_agg(jsonb_build_object('semana', s.semana, 'pagas', s.pagas) order by s.semana) from semanas s), '[]'::jsonb),
      'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
          'prestador_id', x.prestador_id, 'nome', x.nome, 'funcao', x.funcao, 'forma_pagamento', x.forma_pagamento,
          'semana', x.semana, 'comissoes', x.comissoes, 'extra', x.extra, 'correcoes', x.correcoes, 'ajuste', x.ajuste,
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;
