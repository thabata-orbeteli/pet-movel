-- Nota Fiscal do prestador = o que ele recebeu no mês, com o vale (Tata 31/12)
-- Vale pago num mês e descontado na semana de outro: soma na nota do mês em que saiu (vale_adiantado) e desconta na do mês
-- da semana, quando ela é paga (vale_anterior). Vale do mesmo mês da semana já está no ganho dela: nada muda.
-- Mesmo corpo da 20261230270000, com os vales.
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
    -- vale que saiu num mês e desconta na semana de outro: conta na nota do mês em que a pessoa recebeu
    vales as (
      select x.prestador_id,
             coalesce(sum(x.valor) filter (where x.mes_vale = v_ini), 0) as adiantado,
             coalesce(sum(x.valor) filter (where x.mes_semana = v_ini and x.paga), 0) as anterior
      from (
        select v.prestador_id, v.valor, date_trunc('month', v.data)::date as mes_vale, sp.pago_em is not null as paga,
               case when sp.pago_em is not null then priv.mes_da_semana_paga(v_empresa, w.semana, sp.pago_em)
                    else date_trunc('month', w.semana + 5)::date end as mes_semana
        from public.vale v
        cross join lateral (select priv.semana_de(coalesce(v.descontar_em, v.data)) as semana) w
        left join public.semana_pagamento sp on sp.empresa_id = v_empresa and sp.prestador_id = v.prestador_id and sp.semana = w.semana
        where v.empresa_id = v_empresa and v.apagado_em is null
      ) x
      where x.mes_vale <> x.mes_semana and (x.mes_vale = v_ini or (x.mes_semana = v_ini and x.paga))
      group by x.prestador_id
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
             coalesce(vl.adiantado, 0) as vale_adiantado, coalesce(vl.anterior, 0) as vale_anterior,
             coalesce(t.semanas, '{}'::date[]) as semanas
      from trabalho t full join ferias f on f.prestador_id = t.prestador_id
      full join vales vl on vl.prestador_id = coalesce(t.prestador_id, f.prestador_id)
      join public.prestador p on p.id = coalesce(t.prestador_id, f.prestador_id, vl.prestador_id) and p.empresa_id = v_empresa and p.emite_nf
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
          'ferias', x.ferias, 'vale_adiantado', x.vale_adiantado, 'vale_anterior', x.vale_anterior,
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste + x.ferias + x.vale_adiantado - x.vale_anterior, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;

notify pgrst, 'reload schema';
