-- 0082 · Correção de semana paga separada em ganho e vale; resultado e NF pelo ganho (S03; D-121, D-099.1, D-100)
-- Thábata 04/12:
-- - D-121: a correção de uma semana paga entra na semana seguinte (como já é) e conta na NF do mês em que essa
--   semana é paga, só a parte de ganho (horas, diárias, comissões, G); correção de vale fica fora, como os vales.
-- - D-099.1: prestadores no resultado da van = valor total da semana da pessoa (ganho bruto: diárias/horas +
--   comissões + G + extra) das semanas pagas com sábado no mês, repartido pela van onde o trabalho aconteceu;
--   os vales não entram no resultado.
-- - D-100: simplificar: só a repartição do ganho por van fica congelada no "Pago"; vale apagado ou atrasado não
--   mexe no resultado.
-- O que muda:
-- 1. priv.ajustes_empresa: cada correção de semana paga traz `ganho` (quando não é zero): ganho de agora da semana
--    de origem − ganho congelado (base + vales) − ganho já levado por outras semanas. O `valor` continua o mesmo.
-- 2. No "Pago", congelado.vans_ganho = o ganho da semana por van: diárias/horas, comissões e G pela van do dia e
--    do atendimento (priv.partes_dias sem os vales), extra na van escolhida (ou a da semana) e a parte de ganho de
--    cada correção na van da semana de origem; centavo do arredondamento na primeira van em ordem de nome.
--    Os vales deixam de ser congelados por van (gatilho congelar_vans_vales removido).
-- 3. resultado_mes: prestadores = soma de vans_ganho das semanas pagas com sábado no mês. Saem prestadores_pago,
--    vales e vales_sem_pagamento.
-- 4. nf_do_mes: total = semana + comissões + extra + correções (parte de ganho). O ajuste à mão do Carlos fica
--    ao lado, fora do total (como no resultado, que também não o soma).
-- PROVISÓRIA (D-123): ajuste à mão fora do resultado e da NF; correção na van da semana de origem.

create or replace function priv.ajustes_empresa(p_empresa uuid) returns table (prestador_id uuid, lista jsonb)
language sql stable set search_path = '' as $$
  with pagas as (
    -- correções: semanas pagas dos últimos 6 meses
    select s.prestador_id, s.semana, s.congelado from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana >= priv.semana_de(priv.hoje()) - 182
  ),
  antigas as (
    -- D-093.6: dívida da semana negativa sem prazo: semana paga há mais de 6 meses com saldo ainda não levado
    select s.prestador_id, s.semana, (s.congelado ->> 'saldo_seguinte')::numeric as saldo
    from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana < priv.semana_de(priv.hoje()) - 182
      and (s.congelado ->> 'saldo_seguinte')::numeric < 0
      and not exists (select 1 from public.semana_pagamento x, jsonb_array_elements(coalesce(x.congelado -> 'ajuste_semanas', '[]'::jsonb)) e
                      where x.empresa_id = p_empresa and x.prestador_id = s.prestador_id and x.pago_em is not null
                        and (e ->> 'semana')::date = s.semana)
  ),
  semanas as (select distinct semana from pagas),
  bases as (
    select w.semana, d.prestador_id, sum(d.diaria + d.valor_horas + d.comissoes + d.comissoes_g - d.vales) as base,
           sum(d.diaria + d.valor_horas + d.comissoes + d.comissoes_g) as ganho
    from semanas w, lateral priv.dias_semana(p_empresa, w.semana) d
    group by w.semana, d.prestador_id
  ),
  absorvido as (
    select x.prestador_id, (e ->> 'semana')::date as semana, sum((e ->> 'valor')::numeric) as valor,
           sum(coalesce((e ->> 'ganho')::numeric, 0)) as ganho
    from public.semana_pagamento x, jsonb_array_elements(coalesce(x.congelado -> 'ajuste_semanas', '[]'::jsonb)) e
    where x.empresa_id = p_empresa and x.pago_em is not null
    group by x.prestador_id, (e ->> 'semana')::date
  ),
  dif as (
    select p.prestador_id, p.semana,
           coalesce(b.base, 0) - (p.congelado ->> 'base')::numeric - coalesce(a.valor, 0)
             + coalesce((p.congelado ->> 'saldo_seguinte')::numeric, 0) as valor,
           -- saldo negativo ainda não levado (rótulo "saldo da semana" na tela e no extrato)
           case when a.valor is null then (p.congelado ->> 'saldo_seguinte')::numeric end as saldo,
           -- parte de ganho da correção (diárias, horas, comissões, G): ganho de agora − ganho congelado − já levado
           coalesce(b.ganho, 0) - ((p.congelado ->> 'base')::numeric + coalesce((p.congelado ->> 'vales')::numeric, 0))
             - coalesce(a.ganho, 0) as ganho
    from pagas p
    left join bases b on b.semana = p.semana and b.prestador_id = p.prestador_id
    left join absorvido a on a.semana = p.semana and a.prestador_id = p.prestador_id
    union all
    select an.prestador_id, an.semana, an.saldo, an.saldo, 0 from antigas an
  )
  select prestador_id, jsonb_agg(jsonb_build_object('semana', semana, 'valor', valor)
                                || case when saldo < 0 then jsonb_build_object('saldo', saldo) else '{}'::jsonb end
                                || case when ganho <> 0 then jsonb_build_object('ganho', ganho) else '{}'::jsonb end
                                order by semana)
  from dif where valor <> 0 or ganho <> 0 group by prestador_id
$$;

-- Ganho de uma semana paga por van (ver 2. acima). p_c = congelado; p_van_extra = van escolhida para o extra.
create function priv.partes_ganho(p_empresa uuid, p_prestador uuid, p_semana date, p_c jsonb, p_van_extra uuid)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with vs as (select priv.van_da_semana(p_empresa, p_prestador, p_semana) as van),
  partes as (
    select pd.van_id, pd.valor
    from priv.partes_dias(p_empresa, p_prestador, p_semana,
           (select coalesce(jsonb_agg(x - 'vales'), '[]'::jsonb) from jsonb_array_elements(coalesce(p_c -> 'dias', '[]'::jsonb)) x)) pd
    union all
    select coalesce(p_van_extra, vs.van), coalesce((p_c ->> 'extra')::numeric, 0) from vs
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

create function priv.congelar_ganho() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pago_em is not null and new.congelado is not null and not (new.congelado ? 'vans_ganho') then
    new.congelado := new.congelado || jsonb_build_object(
      'vans_ganho', coalesce((select jsonb_object_agg(p.van_id, p.valor)
                              from priv.partes_ganho(new.empresa_id, new.prestador_id, new.semana, new.congelado, new.van_id) p
                              where p.van_id is not null and p.valor <> 0), '{}'::jsonb));
  end if;
  return new;
end $$;
create trigger congelar_ganho before insert or update of pago_em, congelado on public.semana_pagamento
  for each row execute function priv.congelar_ganho();
drop trigger congelar_vans_vales on public.semana_pagamento;

-- Ganho das semanas pagas com sábado no mês, por van (semana paga sem vans_ganho: refeito agora)
create function priv.ganho_van(p_empresa uuid, p_mes date)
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
    select p.van_id, p.valor from sem x, lateral priv.partes_ganho(p_empresa, x.prestador_id, x.semana, x.congelado, x.van_id) p
    where not (x.congelado ? 'vans_ganho')
  )
  select p.van_id, sum(p.valor) from partes p where p.van_id is not null group by p.van_id
$$;

revoke execute on function priv.partes_ganho(uuid, uuid, date, jsonb, uuid), priv.congelar_ganho(), priv.ganho_van(uuid, date)
  from public, anon, authenticated;

-- resultado_mes: prestadores = ganho das semanas pagas com sábado no mês (sem vales)
create or replace function public.resultado_mes(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_vans    jsonb;
  v_total   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  if v_ini <= date_trunc('month', priv.hoje())::date and exists (select 1 from public.reserva where empresa_id = v_empresa and ativa) then
    perform public.garantir_reservas(v_ini);
  end if;

  with
  fat as (select f.van_id, f.valor from priv.faturamento_van(v_empresa, v_ini) f),
  vis as (select v.van_id, v.visitas, v.atendimentos from priv.visitas_van(v_empresa, v_ini) v),
  ganho as (select p.van_id, p.valor from priv.ganho_van(v_empresa, v_ini) p),
  lanc as (
    select r.van_id,
           sum(r.valor) filter (where l.tipo = 'despesa' and not coalesce(cg.codigo = 'das', false) and l.divisao in ('uma', 'por_van')) as desp_van,
           sum(r.valor) filter (where l.tipo = 'despesa' and not coalesce(cg.codigo = 'das', false) and l.divisao in ('todas', 'duas')) as rateio,
           sum(r.valor) filter (where l.tipo = 'despesa' and cg.codigo = 'das') as das,
           sum(r.valor) filter (where l.tipo = 'receita') as receitas
    from public.lancamento_financeiro l
    join public.lancamento_rateio r on r.lancamento_id = l.id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.mes = v_ini
    group by r.van_id
  ),
  gasto as (
    select c.van_id, sum(mv.valor) as valor
    from public.movimento_caixa mv join public.caixa_van c on c.id = mv.caixa_van_id
    where mv.empresa_id = v_empresa and mv.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
    group by c.van_id
  ),
  res as (
    select (v.key)::uuid as van_id, sum((v.value #>> '{}')::numeric) as valor
    from public.reserva_movimento rm, jsonb_each(rm.vans) v
    where rm.empresa_id = v_empresa and rm.tipo = 'guardado' and rm.mes = v_ini
    group by (v.key)::uuid
  ),
  linhas as (
    select vn.id as van_id, vn.nome, vn.ativa,
           coalesce(vis.visitas, 0) as visitas, coalesce(vis.atendimentos, 0) as atendimentos,
           coalesce(fat.valor, 0) as faturamento,
           coalesce(lanc.desp_van, 0) as lancamentos_van, coalesce(gasto.valor, 0) as gastos_caixa,
           coalesce(ganho.valor, 0) as prestadores,
           coalesce(lanc.rateio, 0) as rateio, coalesce(lanc.das, 0) as das,
           coalesce(res.valor, 0) as reservas, coalesce(lanc.receitas, 0) as receitas
    from public.van vn
    left join fat on fat.van_id = vn.id left join vis on vis.van_id = vn.id
    left join ganho on ganho.van_id = vn.id
    left join lanc on lanc.van_id = vn.id left join gasto on gasto.van_id = vn.id
    left join res on res.van_id = vn.id
    where vn.empresa_id = v_empresa
  ),
  calc as (
    select l.*, l.lancamentos_van + l.gastos_caixa as despesas_van,
           l.faturamento - (l.lancamentos_van + l.gastos_caixa) - l.prestadores as margem
    from linhas l
    where l.ativa or l.visitas <> 0 or l.faturamento <> 0 or l.lancamentos_van <> 0 or l.gastos_caixa <> 0
       or l.prestadores <> 0 or l.rateio <> 0 or l.das <> 0 or l.reservas <> 0 or l.receitas <> 0
  ),
  fim as (select c.*, c.margem + c.receitas - c.rateio - c.das - c.reservas as resultado from calc c)
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'van_id', f.van_id, 'nome', f.nome, 'ativa', f.ativa, 'visitas', f.visitas, 'atendimentos', f.atendimentos,
      'faturamento', f.faturamento, 'despesas_van', f.despesas_van, 'lancamentos_van', f.lancamentos_van,
      'gastos_caixa', f.gastos_caixa, 'prestadores', f.prestadores, 'margem', f.margem, 'rateio', f.rateio, 'das', f.das, 'reservas', f.reservas,
      'receitas', f.receitas, 'resultado', f.resultado) order by f.nome, f.van_id), '[]'::jsonb),
    jsonb_build_object(
      'visitas', coalesce(sum(f.visitas), 0), 'atendimentos', coalesce(sum(f.atendimentos), 0),
      'faturamento', coalesce(sum(f.faturamento), 0), 'despesas_van', coalesce(sum(f.despesas_van), 0),
      'lancamentos_van', coalesce(sum(f.lancamentos_van), 0), 'gastos_caixa', coalesce(sum(f.gastos_caixa), 0),
      'prestadores', coalesce(sum(f.prestadores), 0), 'margem', coalesce(sum(f.margem), 0), 'rateio', coalesce(sum(f.rateio), 0),
      'das', coalesce(sum(f.das), 0), 'reservas', coalesce(sum(f.reservas), 0),
      'receitas', coalesce(sum(f.receitas), 0), 'resultado', coalesce(sum(f.resultado), 0))
  into v_vans, v_total
  from fim f;

  return jsonb_build_object('mes', v_ini, 'fechado', priv.mes_fechado(v_empresa, v_ini), 'vans', v_vans, 'total', v_total);
end $$;

-- nf_do_mes: correções (parte de ganho) dentro do total; ajuste à mão do Carlos ao lado, fora do total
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
          'total', x.semana + x.comissoes + x.extra + x.correcoes, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;
