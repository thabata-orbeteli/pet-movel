-- U117 (Thábata 23/12): Painel em 3 visões.
-- 1) O limite de referência por van por dia volta a ser 10 procedimentos (tosa conta 2); continua editável em
--    Configurações › Empresa e nunca bloqueia nada. Quem já tinha escolhido outro número fica como está.
-- 2) painel_mes: os números da visão "Mês" que nenhuma tela tinha. Mês contra mês anterior ATÉ O MESMO DIA (comparar
--    23 dias com o mês inteiro enganaria), pelo dinheiro que entrou e saiu de verdade (data do pagamento).
--    Saídas = contas pagas + gastos do caixa das vans + semanas pagas + vales; a retirada dos sócios fica fora.

alter table public.empresa alter column limite_pets_van set default 10;
update public.empresa set limite_pets_van = 10 where limite_pets_van = 15;

-- Movimento do mês `p_ini` até antes de `p_ate` (exclusivo).
create function priv.movimento_ate(p_empresa uuid, p_ini date, p_ate date)
returns table (tipo text, categoria text, valor numeric)
language sql stable set search_path = '' as $$
  with base as (
    select 'entrada' as tipo, 'Clientes' as categoria, p.valor
    from public.pagamento p
    where p.empresa_id = p_empresa and p.estornado_em is null and p.data >= p_ini and p.data < p_ate
    union all
    select 'entrada', 'Outras receitas', l.valor
    from public.lancamento_financeiro l
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = p_ini and l.data < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), l.valor
    from public.lancamento_financeiro l
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.pago_em >= p_ini and l.pago_em < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), m.valor
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = p_empresa and m.tipo = 'gasto' and c.data >= p_ini and c.data < p_ate
    union all
    select 'saida', 'Prestadores', round((s.congelado ->> 'total')::numeric, 2)
    from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= p_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < p_ate
    union all
    select 'saida', 'Prestadores', v.valor
    from public.vale v
    where v.empresa_id = p_empresa and v.apagado_em is null and v.data >= p_ini and v.data < p_ate
  )
  select b.tipo, b.categoria, sum(b.valor) from base b group by b.tipo, b.categoria
$$;
revoke all on function priv.movimento_ate(uuid, date, date) from public, anon, authenticated;

create function public.painel_mes(p_hoje date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_ini     date := date_trunc('month', coalesce(p_hoje, priv.hoje()))::date;
  v_dia     int  := extract(day from coalesce(p_hoje, priv.hoje()))::int;
  v_mov     jsonb;
  v_cli     jsonb;
  v_receber jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  with meses as (
    -- mês atual (0) e os 3 anteriores, cada um até o mesmo dia (mês mais curto: até o último dia dele)
    select n, i.ini, least(i.ini + v_dia, (i.ini + interval '1 month')::date) as ate
    from generate_series(0, 3) n
    cross join lateral (select (v_ini - make_interval(months => n))::date as ini) i
  ),
  mov as (select m.n, x.* from meses m cross join lateral priv.movimento_ate(v_empresa, m.ini, m.ate) x),
  base as (select count(distinct n)::int as meses from mov where tipo = 'saida' and n > 0),
  cat as (
    select mov.categoria, coalesce(sum(mov.valor) filter (where n = 0), 0) as valor,
           round(sum(mov.valor) filter (where n > 0) / nullif((select meses from base), 0), 2) as media
    from mov where tipo = 'saida' group by mov.categoria
  )
  select jsonb_build_object(
    'entradas', (select coalesce(sum(valor), 0) from mov where tipo = 'entrada' and n = 0),
    'entradas_anterior', (select sum(valor) from mov where tipo = 'entrada' and n = 1),
    'saidas', (select coalesce(sum(valor), 0) from mov where tipo = 'saida' and n = 0),
    'saidas_anterior', (select sum(valor) from mov where tipo = 'saida' and n = 1),
    'meses_media', (select meses from base),
    'acima_da_media', coalesce((select jsonb_agg(jsonb_build_object('categoria', c.categoria, 'valor', c.valor, 'media', c.media)
                                                 order by c.valor - c.media desc, c.categoria)
                                from cat c where c.media > 0 and c.valor > c.media * 1.1), '[]'::jsonb))
  into v_mov;

  with fin as (
    select a.cliente_id, date_trunc('month', a.data)::date as mes, a.data
    from public.atendimento a
    where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data <= v_hoje
  ),
  por_mes as (
    select mes, count(distinct cliente_id)::int as n from fin
    where mes >= (v_ini - interval '3 months')::date and mes < v_ini group by mes
  )
  select jsonb_build_object(
    'atendidos', (select count(distinct cliente_id)::int from fin where mes = v_ini),
    -- sem nenhum atendimento antes deste mês não dá para saber quem é novo
    'novos', case when exists (select 1 from fin where mes < v_ini)
                  then (select count(*)::int from (select cliente_id from fin group by cliente_id having min(data) >= v_ini) x) end,
    'media', (select round(avg(n))::int from por_mes),
    'meses_media', (select count(*)::int from por_mes))
  into v_cli;

  with ult as (
    select distinct on (f.cliente_id) f.cliente_id, f.id from public.fatura f
    where f.empresa_id = v_empresa and f.mes <= v_ini order by f.cliente_id, f.mes desc
  ),
  passada as (
    select distinct on (f.cliente_id) f.cliente_id, f.id from public.fatura f
    where f.empresa_id = v_empresa and f.mes < v_ini order by f.cliente_id, f.mes desc
  )
  select jsonb_build_object(
    'total', (select sum(greatest(priv.em_aberto_fatura(u.id), 0)) from ult u),
    'atrasados', (select count(*)::int from passada p where priv.em_aberto_fatura(p.id) > 0))
  into v_receber;

  return jsonb_build_object('mes', v_ini, 'dia', v_dia, 'clientes', v_cli, 'a_receber', v_receber) || v_mov;
end $$;
revoke execute on function public.painel_mes(date) from public, anon;
grant execute on function public.painel_mes(date) to authenticated;

notify pgrst, 'reload schema';
