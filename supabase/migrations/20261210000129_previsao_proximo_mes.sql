-- 0129 · Previsão do próximo mês (U29; Relatórios → aba "Previsão"; Thábata 09/12)
-- previsao_proximo_mes(mes, hoje): só o administrador; mês padrão = o seguinte ao de hoje.
-- - Faturamento esperado = cada pet × serviço da agenda do mês × preco_vigente na data do dia:
--   . atendimentos já na agenda (não cancelados; item marcado "não feito" fica fora);
--   . dias que a projeção diária (56 dias) ainda não criou: as posições da agenda fixa de clientes ativos que caem no
--     dia (de hoje em diante), um atendimento por cliente e dia, como projetar_agenda; dia em que o cliente já tem
--     atendimento, ou um que saiu daquele dia (movido ou cancelado pelo Carlos), não conta de novo.
--   Item sem preço cadastrado entra como 0 e é contado à parte ("sem preço").
-- - Meta = a do mês em meta_mes_acompanhamento (digitada ou calculada).
-- - Contas a pagar já conhecidas, com vencimento no mês e não pagas: despesas (lançadas ou geradas por conta fixa),
--   faturas do cartão (a compra da fatura não conta sozinha) e contas fixas ativas que ainda não geraram a conta do mês
--   (valor previsto; a mesma regra de priv.gerar_contas_fixas). Saldo previsto = faturamento esperado − contas.
-- PROVISÓRIA (D-152): ver docs/decisoes-pendentes.md.

create function public.previsao_proximo_mes(p_mes date default null, p_hoje date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_ini     date := coalesce(date_trunc('month', p_mes)::date, (date_trunc('month', v_hoje) + interval '1 month')::date);
  v_fim     date := (v_ini + interval '1 month')::date;
  v_ult     int  := extract(day from (v_fim - 1))::int;
  v_meta    jsonb;
  v_fat     jsonb;
  v_contas  jsonb;
  v_total   numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  v_meta := public.meta_mes_acompanhamento(v_ini, v_hoje);

  with
  agenda as (
    select a.data, a.van_id, a.cliente_id, i.pet_id, i.servico_id
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao <> 'cancelado'
  ),
  proj as (
    select r.id as rec, r.cliente_id, d::date as dia, r.van_id, r.posicao
    from public.recorrencia r
    join public.cliente c on c.id = r.cliente_id and c.ativo
    cross join generate_series(greatest(v_ini, v_hoje), v_fim - 1, interval '1 day') d
    where r.empresa_id = v_empresa and public.recorrencia_cai_em(r, d::date)
      and not exists (select 1 from public.atendimento a
                      where a.cliente_id = r.cliente_id
                        and (a.data_projetada = d::date or (a.data = d::date and a.situacao <> 'cancelado')))
  ),
  criador as (
    select distinct on (cliente_id, dia) cliente_id, dia, van_id from proj order by cliente_id, dia, posicao, rec
  ),
  projetado as (
    select distinct cr.dia as data, cr.van_id, cr.cliente_id, ri.pet_id, ri.servico_id
    from criador cr
    join proj p on p.cliente_id = cr.cliente_id and p.dia = cr.dia
    join public.recorrencia_item ri on ri.recorrencia_id = p.rec
  ),
  itens as (
    select t.*, public.preco_vigente(t.pet_id, t.servico_id, t.data) as preco
    from (select *, false as projecao from agenda union all select *, true from projetado) t
  ),
  vans as (
    select vn.id, vn.nome from public.van vn
    where vn.empresa_id = v_empresa and (vn.ativa or exists (select 1 from itens where itens.van_id = vn.id))
  )
  select jsonb_build_object(
    'total', coalesce((select sum(preco) from itens), 0),
    'atendimentos', (select count(distinct (cliente_id, data)) from itens),
    'atendimentos_projetados', (select count(distinct (cliente_id, data)) from itens where projecao),
    'itens', (select count(*) from itens),
    'sem_preco', (select count(*) from itens where preco is null),
    'vans', (select coalesce(jsonb_agg(jsonb_build_object(
               'van_id', vs.id, 'nome', vs.nome,
               'faturamento', coalesce((select sum(preco) from itens where itens.van_id = vs.id), 0),
               'atendimentos', (select count(distinct (cliente_id, data)) from itens where itens.van_id = vs.id))
             order by vs.nome, vs.id), '[]'::jsonb) from vans vs))
  into v_fat;

  with contas as (
    select 'despesa' as origem, l.vencimento, l.descricao, cg.nome as categoria, f.nome as fornecedor, l.valor,
           false as previsto
    from public.lancamento_financeiro l
    join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fornecedor f on f.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.pago_em is null
      and l.fatura_cartao_id is null and l.vencimento >= v_ini and l.vencimento < v_fim
    union all
    select 'fatura', fc.vencimento, 'Fatura do cartão ' || to_char(fc.mes, 'MM/YYYY'), 'Cartão', null, fc.total, false
    from public.fatura_cartao fc
    where fc.empresa_id = v_empresa and fc.apagado_em is null and fc.pago_em is null
      and fc.vencimento >= v_ini and fc.vencimento < v_fim
    union all
    select 'conta_fixa', v_ini + (least(cf.dia_vencimento, v_ult) - 1), cf.descricao, cg.nome, f.nome, cf.valor, true
    from public.conta_fixa cf
    join public.categoria_gasto cg on cg.id = cf.categoria_id
    left join public.fornecedor f on f.id = cf.fornecedor_id
    where cf.empresa_id = v_empresa and cf.ativa and cg.uso <> 'van' and cg.codigo is distinct from 'das'
      and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
      and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.mes = v_ini)
      and (cf.created_at at time zone 'America/Sao_Paulo')::date <= v_ini + (least(cf.dia_vencimento, v_ult) - 1)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'origem', origem, 'vencimento', vencimento, 'descricao', descricao, 'categoria', categoria,
           'fornecedor', fornecedor, 'valor', valor, 'previsto', previsto) order by vencimento, descricao), '[]'::jsonb),
         coalesce(sum(valor), 0)
  into v_contas, v_total
  from contas;

  return jsonb_build_object(
    'mes', v_ini,
    'dias_uteis', v_meta -> 'dias_uteis',
    'meta', v_meta -> 'meta',
    'meta_digitada', v_meta -> 'meta_digitada',
    'faturamento', v_fat,
    'diferenca_meta', case when v_meta ->> 'meta' is not null
                           then (v_fat ->> 'total')::numeric - (v_meta ->> 'meta')::numeric end,
    'contas', v_contas,
    'contas_total', v_total,
    'saldo', (v_fat ->> 'total')::numeric - v_total);
end $$;

revoke execute on function public.previsao_proximo_mes(date, date) from public, anon;
grant execute on function public.previsao_proximo_mes(date, date) to authenticated;
