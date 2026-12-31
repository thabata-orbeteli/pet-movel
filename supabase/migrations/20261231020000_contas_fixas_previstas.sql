-- Contas fixas previstas nos meses que ainda não têm a conta criada, e de onde vem a meta da Previsão
-- (Tata 31/12: "já tem que entrar todas as despesas que já são conhecidas"; "por que as contas fixas não aparecem em
-- nenhum outro mês?"). A geração (priv.gerar_contas_fixas) segue criando só o mês atual e o seguinte; do outro em diante
-- a conta aparece como prevista, só para consulta: nada é gravado.

-- Contas fixas que ainda vão gerar a conta de p_mes, pelas mesmas regras da geração (inclusive não repetir a que já foi
-- lançada à mão no mês, que a previsão antes somava duas vezes).
create function priv.contas_fixas_previstas(p_empresa uuid, p_mes date)
returns table (id uuid, vencimento date, descricao text, categoria_id uuid, fornecedor_id uuid, valor numeric,
               acerto text, acerto_socio_id uuid)
language sql stable set search_path = '' as $$
  select cf.id, v.venc, cf.descricao, cf.categoria_id, cf.fornecedor_id, cf.valor, cf.acerto, cf.acerto_socio_id
  from (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim) m
  join public.conta_fixa cf on cf.empresa_id = p_empresa and cf.ativa
  join public.categoria_gasto cg on cg.id = cf.categoria_id
  cross join lateral (select m.ini + (least(cf.dia_vencimento, extract(day from (m.fim - 1))::int) - 1) as venc) v
  where cg.uso <> 'van' and cg.codigo is distinct from 'das'
    and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
    and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.conta_fixa_mes = m.ini)
    and (cf.created_at at time zone 'America/Sao_Paulo')::date <= v.venc
    and (cf.comeca_em is null or cf.comeca_em <= m.ini)
    and not priv.mes_fechado(p_empresa, m.ini)
    and not exists (
      select 1 from public.lancamento_financeiro l
      where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null
        and l.conta_fixa_id is null and l.fatura_cartao_id is null
        and coalesce(l.vencimento, l.data) >= m.ini and coalesce(l.vencimento, l.data) < m.fim
        and case when cf.fornecedor_id is not null then l.fornecedor_id = cf.fornecedor_id
                 else l.categoria_id = cf.categoria_id
                      and lower(btrim(coalesce(l.descricao, ''))) = lower(btrim(cf.descricao)) end)
$$;
revoke execute on function priv.contas_fixas_previstas(uuid, date) from public, anon, authenticated;

-- Para Contas a pagar › Por mês (só administrador)
create function public.contas_fixas_previstas(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(c) order by c.vencimento, c.descricao), '[]'::jsonb)
          from priv.contas_fixas_previstas(priv.empresa_id(), p_mes) c);
end $$;
revoke execute on function public.contas_fixas_previstas(date) from public, anon;
grant execute on function public.contas_fixas_previstas(date) to authenticated;

CREATE OR REPLACE FUNCTION public.previsao_proximo_mes(p_mes date DEFAULT NULL::date, p_hoje date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_ini     date := coalesce(date_trunc('month', p_mes)::date, (date_trunc('month', v_hoje) + interval '1 month')::date);
  v_fim     date := (v_ini + interval '1 month')::date;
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
    select a.data, a.van_id, a.cliente_id, i.pet_id, i.servico_id, a.recorrencia_id is not null as fixa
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
    select distinct cr.dia as data, cr.van_id, cr.cliente_id, ri.pet_id, ri.servico_id, true as fixa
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
    'atendimentos_fixos', (select count(distinct (cliente_id, data)) from itens where fixa),
    'itens', (select count(*) from itens),
    'sem_preco', (select count(*) from itens where preco is null),
    'vans', (select coalesce(jsonb_agg(jsonb_build_object(
               'van_id', vs.id, 'nome', vs.nome,
               'faturamento', coalesce((select sum(preco) from itens where itens.van_id = vs.id), 0),
               'atendimentos', (select count(distinct (cliente_id, data)) from itens where itens.van_id = vs.id))
             order by vs.nome, vs.id), '[]'::jsonb) from vans vs))
  into v_fat;

  with contas as (
    select 'despesa' as origem, l.vencimento, l.descricao, cg.rotulo as categoria, f.nome as fornecedor, l.valor,
           false as previsto
    from public.lancamento_financeiro l
    join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fornecedor f on f.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.acerto is distinct from 'do_socio' and l.pago_em is null
      and l.fatura_cartao_id is null and l.vencimento >= v_ini and l.vencimento < v_fim
    union all
    select 'fatura', fc.vencimento, 'Fatura do cartão ' || to_char(fc.mes, 'MM/YYYY'), 'Cartão', null, fc.total, false
    from public.fatura_cartao fc
    where fc.empresa_id = v_empresa and fc.apagado_em is null and fc.pago_em is null
      and fc.vencimento >= v_ini and fc.vencimento < v_fim
    union all
    select 'conta_fixa', cf.vencimento, cf.descricao, cg.rotulo, f.nome, cf.valor, true
    from priv.contas_fixas_previstas(v_empresa, v_ini) cf
    join public.categoria_gasto cg on cg.id = cf.categoria_id
    left join public.fornecedor f on f.id = cf.fornecedor_id
    where cf.acerto is distinct from 'do_socio'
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
    'meta_calculada', v_meta -> 'meta_calculada',
    'custo_dia_util', v_meta -> 'custo_dia_util',
    'custo_origem', v_meta -> 'custo_origem',
    'retirada_usada', v_meta -> 'retirada_usada',
    'faturamento', v_fat,
    'diferenca_meta', case when v_meta ->> 'meta' is not null
                           then (v_fat ->> 'total')::numeric - (v_meta ->> 'meta')::numeric end,
    'contas', v_contas,
    'contas_total', v_total,
    'saldo', (v_fat ->> 'total')::numeric - v_total);
end $function$;
