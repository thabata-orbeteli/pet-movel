-- Reserva de férias usada entra na nota do mês do prestador (Thábata 30/12): ele recebeu o valor e precisa dar nota.
-- - nf_do_mes: campo novo "ferias" (soma das reservas usadas), dentro do total. Mês = o do sábado da semana em que a
--   reserva foi usada, a mesma regra das semanas. Quem só recebeu férias no mês aparece, sem semana paga.
-- - Resultado e "Pago" da semana não mudam: a reserva já contou quando foi guardada.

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
          'ferias', x.ferias,
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste + x.ferias, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;
