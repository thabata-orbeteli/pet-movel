-- Semana sem trabalho no sábado conta no mês em que o Carlos pagou (Thábata 30/12)
-- Regra geral igual: a semana paga entra no mês do seu sábado. Exceção (rara, fim de ano): se ninguém está na escala
-- do sábado, cada pessoa entra no mês do dia em que foi marcada como paga. Ex.: semana de 28/12/2026 a 02/01/2027
-- sem escala em 02/01: quem foi pago até 31/12 entra em dezembro; quem for pago depois entra em janeiro.
-- - Vale na linha Prestadores do resultado (priv.ganho_van) e na Nota do mês (nf_do_mes), que andam juntas.
-- - Só da semana de 28/12/2026 em diante: as anteriores não mudam (antes de dezembro não havia escala no app).
-- - Férias usadas na nota seguem no mês do sábado (Thábata 30/12, 20261230150000).

create function priv.mes_da_semana_paga(p_empresa uuid, p_semana date, p_pago_em timestamptz) returns date
language sql stable set search_path = '' as $$
  select date_trunc('month',
    case when p_semana >= date '2026-12-28'
              and not exists (select 1 from public.escala e where e.empresa_id = p_empresa and e.data = p_semana + 5)
         then (p_pago_em at time zone 'America/Sao_Paulo')::date
         else p_semana + 5 end)::date
$$;
revoke execute on function priv.mes_da_semana_paga(uuid, date, timestamptz) from public, anon, authenticated;

-- Mesmo corpo da 20261204000092, com o mês pela função acima
create or replace function priv.ganho_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  sem as (
    select s.* from m, public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and priv.mes_da_semana_paga(p_empresa, s.semana, s.pago_em) = m.ini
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

-- Mesmo corpo da 20261230150000, com o mês pela função acima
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
        and priv.mes_da_semana_paga(v_empresa, sp.semana, sp.pago_em) = v_ini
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
    ferias as (   -- reserva usada: mês do sábado da semana (domingo a sábado) em que foi paga, como no extrato da semana
      select r.prestador_id, sum(m.valor) as valor
      from public.reserva_movimento m join public.reserva r on r.id = m.reserva_id and r.empresa_id = v_empresa
      where m.empresa_id = v_empresa and m.tipo = 'usado'
        and m.data + (6 - extract(dow from m.data)::int) >= v_ini and m.data + (6 - extract(dow from m.data)::int) < v_fim
      group by r.prestador_id
    ),
    trabalho as (
      select v.prestador_id, sum(v.semana_valor) as semana, sum(v.comissoes) as comissoes, sum(v.extra) as extra,
             sum(v.correcoes) as correcoes, sum(v.ajuste) as ajuste, array_agg(v.semana order by v.semana) as semanas
      from valores v group by v.prestador_id
    ),
    pessoas as (
      select p.id as prestador_id, p.nome, p.funcao, p.forma_pagamento,
             coalesce(t.semana, 0) as semana, coalesce(t.comissoes, 0) as comissoes, coalesce(t.extra, 0) as extra,
             coalesce(t.correcoes, 0) as correcoes, coalesce(t.ajuste, 0) as ajuste, coalesce(f.valor, 0) as ferias,
             coalesce(t.semanas, '{}'::date[]) as semanas
      from trabalho t full join ferias f on f.prestador_id = t.prestador_id
      join public.prestador p on p.id = coalesce(t.prestador_id, f.prestador_id) and p.empresa_id = v_empresa
    ),
    semanas as (   -- segundas-feiras cujo sábado cai no mês
      select s::date as semana,
             (select count(*) from public.semana_pagamento sp   -- paga em qualquer mês: não é semana em aberto
              where sp.empresa_id = v_empresa and sp.semana = s::date and sp.pago_em is not null) as pagas
      from generate_series(v_ini - 5, v_fim - 6, interval '1 day') s
      where extract(isodow from s) = 1
    )
    select jsonb_build_object(
      'mes', v_ini,
      'semanas', coalesce((select jsonb_agg(jsonb_build_object('semana', s.semana, 'pagas', s.pagas) order by s.semana) from semanas s), '[]'::jsonb),
      'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
          'prestador_id', x.prestador_id, 'nome', x.nome, 'funcao', x.funcao, 'forma_pagamento', x.forma_pagamento,
          'semana', x.semana, 'comissoes', x.comissoes, 'extra', x.extra, 'correcoes', x.correcoes, 'ajuste', x.ajuste,
          'ferias', x.ferias,
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste + x.ferias, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;
