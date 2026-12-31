-- Nota Fiscal do prestador = o que ele recebeu no mês, com o vale (Tata 31/12)
-- total = o que foi pago nas semanas do mês (congelado.total, já sem os vales) + vales pelo dia em que saíram + férias usadas.
-- Vale do mesmo mês da semana: igual a antes (o ganho inteiro). Vale ou saldo negativo que atravessa o mês: soma na nota do mês
-- em que a pessoa recebeu (vale_adiantado) e desconta na do outro (vale_anterior). Semana antiga sem "total" congelado: o ganho.
-- Mesmo corpo da 20261230270000, com os vales. O mês da semana paga não muda (priv.mes_da_semana_paga).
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
             coalesce((c ->> 'ajuste')::numeric, 0) as ajuste,
             round((c ->> 'total')::numeric, 2) as recebido   -- já sem os vales e o saldo que veio de outra semana
      from pagas g
    ),
    ferias as (   -- reserva usada: mês do sábado da semana (domingo a sábado) em que foi paga, como no extrato da semana
      select r.prestador_id, sum(m.valor) as valor
      from public.reserva_movimento m join public.reserva r on r.id = m.reserva_id and r.empresa_id = v_empresa
      where m.empresa_id = v_empresa and m.tipo = 'usado'
        and m.data + (6 - extract(dow from m.data)::int) >= v_ini and m.data + (6 - extract(dow from m.data)::int) < v_fim
      group by r.prestador_id
    ),
    vales as (   -- pelo dia em que a pessoa recebeu, desconte em que semana descontar
      select v.prestador_id, sum(v.valor) as valor from public.vale v
      where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
      group by v.prestador_id
    ),
    trabalho as (
      select v.prestador_id, sum(v.semana_valor) as semana, sum(v.comissoes) as comissoes, sum(v.extra) as extra,
             sum(v.correcoes) as correcoes, sum(v.ajuste) as ajuste,
             sum(coalesce(v.recebido, v.semana_valor + v.comissoes + v.extra + v.correcoes + v.ajuste)) as recebido, array_agg(v.semana order by v.semana) as semanas
      from valores v group by v.prestador_id
    ),
    pessoas as (
      select p.id as prestador_id, p.nome, p.funcao, p.forma_pagamento,
             coalesce(t.semana, 0) as semana, coalesce(t.comissoes, 0) as comissoes, coalesce(t.extra, 0) as extra,
             coalesce(t.correcoes, 0) as correcoes, coalesce(t.ajuste, 0) as ajuste, coalesce(f.valor, 0) as ferias,
             -- recebido nas semanas + vales do mês − o trabalho: vale (ou saldo negativo) que vai para outro mês ou veio de outro
             round(coalesce(t.recebido, 0) + coalesce(vl.valor, 0)
                   - coalesce(t.semana + t.comissoes + t.extra + t.correcoes + t.ajuste, 0), 2) as dif,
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
          'ferias', x.ferias, 'vale_adiantado', greatest(x.dif, 0), 'vale_anterior', greatest(-x.dif, 0),
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste + x.ferias + x.dif, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;

notify pgrst, 'reload schema';
