-- U55 · Conta fixa com "começa em" (mês/ano, guarda sempre o dia 1).
-- Sem comeca_em: regra de antes (cria a do mês atual se o vencimento ainda não passou, senão a partir do seguinte).
-- Com comeca_em: não gera nem prevê conta de mês anterior a ele.

alter table public.conta_fixa add column comeca_em date
  check (comeca_em is null or comeca_em = date_trunc('month', comeca_em)::date);
comment on column public.conta_fixa.comeca_em is 'Primeiro mês em que a conta é gerada (sempre dia 1); null = regra padrão';

create or replace function priv.gerar_contas_fixas(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_mes  date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_ult  int  := extract(day from (date_trunc('month', (now() at time zone 'America/Sao_Paulo')) + interval '1 month - 1 day'))::int;
  r      public.conta_fixa;
  v_venc date;
  v_vans uuid[];
  v_id   uuid;
  v_n    integer := 0;
begin
  for r in
    select cf.* from public.conta_fixa cf
    join public.categoria_gasto c on c.id = cf.categoria_id
    where cf.ativa and (p_empresa is null or cf.empresa_id = p_empresa)
      -- categoria que virou só da van ou DAS: não gera (o erro derrubaria a rodada de todas as contas)
      and c.uso <> 'van' and c.codigo is distinct from 'das'
      -- van escolhida desativada: não gera (o Carlos ajusta a conta fixa)
      and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
      and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.mes = v_mes)
      -- U55: "começa em" escolhido no cadastro; antes dele não gera
      and (cf.comeca_em is null or cf.comeca_em <= v_mes)
      and not exists (select 1 from public.mes_financeiro m
                      where m.empresa_id = cf.empresa_id and m.mes = v_mes and m.situacao = 'fechado')
  loop
    v_venc := v_mes + (least(r.dia_vencimento, v_ult) - 1);
    -- cadastrada depois do vencimento deste mês: começa no mês seguinte
    continue when (r.created_at at time zone 'America/Sao_Paulo')::date > v_venc;
    v_vans := case r.divisao
      when 'todas' then (select array_agg(vn.id) from public.van vn where vn.empresa_id = r.empresa_id and vn.ativa)
      when 'uma' then array[r.van1_id]
      else array[r.van1_id, r.van2_id] end;
    continue when v_vans is null;
    v_id := null;
    insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo,
                                              vencimento, fornecedor_id, conta_fixa_id)
    values (r.empresa_id, v_venc, v_mes, r.categoria_id, r.descricao, r.valor, r.divisao, 'despesa',
            v_venc, r.fornecedor_id, r.id)
    on conflict do nothing
    returning id into v_id;
    continue when v_id is null;
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select r.empresa_id, v_id, d.van_id, d.valor from priv.dividir_igual(r.valor, v_vans) d;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function public.previsao_proximo_mes(p_mes date default null, p_hoje date default null) returns jsonb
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
    select 'despesa' as origem, l.vencimento, l.descricao, cg.rotulo as categoria, f.nome as fornecedor, l.valor,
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
    select 'conta_fixa', v_ini + (least(cf.dia_vencimento, v_ult) - 1), cf.descricao, cg.rotulo, f.nome, cf.valor, true
    from public.conta_fixa cf
    join public.categoria_gasto cg on cg.id = cf.categoria_id
    left join public.fornecedor f on f.id = cf.fornecedor_id
    where cf.empresa_id = v_empresa and cf.ativa and cg.uso <> 'van' and cg.codigo is distinct from 'das'
      and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
      and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.mes = v_ini)
      and (cf.created_at at time zone 'America/Sao_Paulo')::date <= v_ini + (least(cf.dia_vencimento, v_ult) - 1)
      and (cf.comeca_em is null or cf.comeca_em <= v_ini)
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
