-- 0070 · Resultado do mês por van (T71, etapa 5)
-- Requisito Financeiro: "Margem da van: faturamento − despesas da van − prestadores. Resultado da van: margem −
-- rateio das despesas divididas − DAS − reservas de férias"; "Despesas do caixa da van: entram sozinhas como
-- despesa daquela van"; "A receita avulsa entra no resultado da van (ou vans) escolhida".
-- - priv.visitas_van(empresa, mes): visitas (paradas com ao menos um atendimento finalizado; parada = a mesma regra
--   de priv.paradas: atendimentos seguidos não cancelados da van no dia, no mesmo condomínio; casa sozinha) e
--   atendimentos finalizados, por van. Base também dos relatórios (T74).
-- - public.resultado_mes(mes): só o Carlos. Por van e no total:
--   faturamento   = priv.faturamento_van (valores gravados dos finalizados com `data` no mês, pela van do atendimento);
--   despesas_van  = lançamentos de despesa "uma van" ou "valor por van" (sem o DAS) do mês de referência
--                   + gastos do caixa da van pelo dia do caixa (inclusive os lançados depois do fechamento do caixa);
--                   vale e recebimento do caixa não são despesa;
--   prestadores   = semanas pagas com sábado no mês: o que foi pago (repartição congelada, priv.prestadores_van)
--                   + os vales já descontados nessas semanas (o vale é parte do que a pessoa ganhou; sem somá-lo, o
--                   custo ficaria menor que o ganho), cada vale na van onde foi dado;
--   margem        = faturamento − despesas_van − prestadores;
--   rateio        = lançamentos de despesa divididos igualmente por 2 ou 3 vans (sem o DAS);
--   das           = lançamentos da categoria DAS (já repartidos pelo faturamento do mês anterior, T69);
--   reservas      = guardados das reservas de férias no mês (divisão por van congelada, T70);
--   receitas      = receitas avulsas do mês, na van (ou vans) escolhida;
--   resultado     = margem + receitas − rateio − das − reservas.
--   Antes de somar, guarda as reservas do mês se faltarem (o mesmo que a tela de reservas e o fechamento fazem;
--   mês futuro e mês fechado não mudam).
--   O total soma as vans. Aparecem as vans ativas e as inativas com algum número no mês.
--   O mês é calculado na hora: mês fechado não muda por despesa, fatura ou reserva (travados), mas ainda muda se
--   o Carlos pagar ou desmarcar uma semana com sábado nele ou se a van lançar um gasto num caixa daquele mês.
-- PROVISÓRIA (D-099): ver docs/decisoes-pendentes.md.

create function priv.visitas_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, visitas int, atendimentos int)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  lista as (
    select a.id, a.data, a.van_id, a.ordem, a.situacao, c.condominio_id,
           lag(c.condominio_id) over (partition by a.data, a.van_id order by a.ordem, a.id) as anterior,
           row_number() over (partition by a.data, a.van_id order by a.ordem, a.id) as pos
    from m, public.atendimento a join public.cliente c on c.id = a.cliente_id
    where a.empresa_id = p_empresa and a.situacao <> 'cancelado' and a.data >= m.ini and a.data < m.fim
  ),
  par as (
    select l.*, sum(case when l.condominio_id is null or l.pos = 1 or l.anterior is null
                              or l.condominio_id <> l.anterior then 1 else 0 end)
                  over (partition by l.data, l.van_id order by l.ordem, l.id) as parada
    from lista l
  )
  select p.van_id,
         count(distinct (p.data, p.parada)) filter (where p.situacao = 'finalizado')::int,
         count(*) filter (where p.situacao = 'finalizado')::int
  from par p
  group by p.van_id
$$;

-- Vales descontados nas semanas pagas com sábado no mês, por van onde o vale foi dado (a mesma repartição do
-- pagamento: van do caixa, van escolhida pelo Carlos ou van do dia). Arredonda por pessoa e semana; o centavo
-- fica na primeira van em ordem de nome, para a soma bater com os vales da semana.
create function priv.vales_pagos_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  sem as (
    select s.prestador_id, s.semana,
           (select coalesce(jsonb_agg(jsonb_build_object('data', d ->> 'data', 'vales', d -> 'vales')), '[]'::jsonb)
            from jsonb_array_elements(coalesce(s.congelado -> 'dias', '[]'::jsonb)) d
            where coalesce((d ->> 'vales')::numeric, 0) <> 0) as dias,
           (select coalesce(sum((d ->> 'vales')::numeric), 0)
            from jsonb_array_elements(coalesce(s.congelado -> 'dias', '[]'::jsonb)) d) as total
    from m, public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null
      and s.semana + 5 >= m.ini and s.semana + 5 < m.fim
  ),
  partes as (
    select x.prestador_id, x.semana, x.total, p.van_id, round(sum(-p.valor), 2) as valor
    from sem x, lateral priv.partes_dias(p_empresa, x.prestador_id, x.semana, x.dias) p
    where x.total <> 0 and p.van_id is not null
    group by x.prestador_id, x.semana, x.total, p.van_id
  ),
  ord as (
    select p.*, row_number() over (partition by p.prestador_id, p.semana order by vn.nome, vn.id) as ordem,
           sum(p.valor) over (partition by p.prestador_id, p.semana) as soma
    from partes p join public.van vn on vn.id = p.van_id
  )
  select o.van_id, sum(case when o.ordem = 1 then o.valor + o.total - o.soma else o.valor end)
  from ord o group by o.van_id
$$;

create function public.resultado_mes(p_mes date) returns jsonb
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
  pago as (select p.van_id, p.valor from priv.prestadores_van(v_empresa, v_ini) p),
  vale as (select p.van_id, p.valor from priv.vales_pagos_van(v_empresa, v_ini) p),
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
           coalesce(pago.valor, 0) as prestadores_pago, coalesce(vale.valor, 0) as vales,
           coalesce(lanc.rateio, 0) as rateio, coalesce(lanc.das, 0) as das,
           coalesce(res.valor, 0) as reservas, coalesce(lanc.receitas, 0) as receitas
    from public.van vn
    left join fat on fat.van_id = vn.id left join vis on vis.van_id = vn.id
    left join pago on pago.van_id = vn.id left join vale on vale.van_id = vn.id
    left join lanc on lanc.van_id = vn.id left join gasto on gasto.van_id = vn.id
    left join res on res.van_id = vn.id
    where vn.empresa_id = v_empresa
  ),
  calc as (
    select l.*, l.lancamentos_van + l.gastos_caixa as despesas_van, l.prestadores_pago + l.vales as prestadores,
           l.faturamento - (l.lancamentos_van + l.gastos_caixa) - (l.prestadores_pago + l.vales) as margem
    from linhas l
    where l.ativa or l.visitas <> 0 or l.faturamento <> 0 or l.lancamentos_van <> 0 or l.gastos_caixa <> 0
       or l.prestadores_pago <> 0 or l.vales <> 0 or l.rateio <> 0 or l.das <> 0 or l.reservas <> 0 or l.receitas <> 0
  ),
  fim as (select c.*, c.margem + c.receitas - c.rateio - c.das - c.reservas as resultado from calc c)
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'van_id', f.van_id, 'nome', f.nome, 'ativa', f.ativa, 'visitas', f.visitas, 'atendimentos', f.atendimentos,
      'faturamento', f.faturamento, 'despesas_van', f.despesas_van, 'lancamentos_van', f.lancamentos_van,
      'gastos_caixa', f.gastos_caixa, 'prestadores', f.prestadores, 'prestadores_pago', f.prestadores_pago,
      'vales', f.vales, 'margem', f.margem, 'rateio', f.rateio, 'das', f.das, 'reservas', f.reservas,
      'receitas', f.receitas, 'resultado', f.resultado) order by f.nome, f.van_id), '[]'::jsonb),
    jsonb_build_object(
      'visitas', coalesce(sum(f.visitas), 0), 'atendimentos', coalesce(sum(f.atendimentos), 0),
      'faturamento', coalesce(sum(f.faturamento), 0), 'despesas_van', coalesce(sum(f.despesas_van), 0),
      'lancamentos_van', coalesce(sum(f.lancamentos_van), 0), 'gastos_caixa', coalesce(sum(f.gastos_caixa), 0),
      'prestadores', coalesce(sum(f.prestadores), 0), 'prestadores_pago', coalesce(sum(f.prestadores_pago), 0),
      'vales', coalesce(sum(f.vales), 0), 'margem', coalesce(sum(f.margem), 0), 'rateio', coalesce(sum(f.rateio), 0),
      'das', coalesce(sum(f.das), 0), 'reservas', coalesce(sum(f.reservas), 0),
      'receitas', coalesce(sum(f.receitas), 0), 'resultado', coalesce(sum(f.resultado), 0))
  into v_vans, v_total
  from fim f;

  return jsonb_build_object('mes', v_ini, 'fechado', priv.mes_fechado(v_empresa, v_ini), 'vans', v_vans, 'total', v_total);
end $$;

revoke execute on function priv.visitas_van(uuid, date), priv.vales_pagos_van(uuid, date) from public, anon, authenticated;
revoke execute on function public.resultado_mes(date) from public, anon;
grant execute on function public.resultado_mes(date) to authenticated;
