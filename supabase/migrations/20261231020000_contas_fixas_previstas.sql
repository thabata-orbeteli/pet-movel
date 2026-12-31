-- Contas fixas previstas nos meses que ainda não têm a conta criada, e de onde vem a meta da Previsão
-- (Tata 31/12: "já tem que entrar todas as despesas que já são conhecidas"; "por que as contas fixas não aparecem em
-- nenhum outro mês?"). As contas passam a nascer 6 meses antes; depois disso, a conta aparece como prevista, só para consulta.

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

-- ---------------------------------------------------------------- contas fixas já criadas nos 6 meses à frente
-- Tata 31/12: "Eu já deixaria criado as contas fixas pro Carlos ir mexendo e tendo uma ideia". Antes: atual e seguinte.
CREATE OR REPLACE FUNCTION priv.gerar_contas_fixas(p_empresa uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_mes   date;
  v_ult   int;
  r       public.conta_fixa;
  v_venc  date;
  v_vans  uuid[];
  v_id    uuid;
  v_n     integer := 0;
begin
  for v_mes in select generate_series(v_atual, v_atual + interval '6 months', interval '1 month')::date loop
    v_ult := extract(day from (v_mes + interval '1 month - 1 day'))::int;
    for r in
      select cf.* from public.conta_fixa cf
      join public.categoria_gasto c on c.id = cf.categoria_id
      where cf.ativa and (p_empresa is null or cf.empresa_id = p_empresa)
        -- categoria que virou só da van ou DAS: não gera (o erro derrubaria a rodada de todas as contas)
        and c.uso <> 'van' and c.codigo is distinct from 'das'
        -- van escolhida desativada: não gera (o Carlos ajusta a conta fixa)
        and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
        and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.conta_fixa_mes = v_mes)
        -- U55: "começa em" escolhido no cadastro; antes dele não gera
        and (cf.comeca_em is null or cf.comeca_em <= v_mes)
        and not exists (select 1 from public.mes_financeiro m
                        where m.empresa_id = cf.empresa_id and m.mes = v_mes and m.situacao = 'fechado')
        -- já lançada à mão neste mês (sem ser pela conta fixa): não duplica
        and not exists (
          select 1 from public.lancamento_financeiro l
          where l.empresa_id = cf.empresa_id and l.tipo = 'despesa' and l.apagado_em is null
            and l.conta_fixa_id is null and l.fatura_cartao_id is null
            and coalesce(l.vencimento, l.data) >= v_mes and coalesce(l.vencimento, l.data) < v_mes + interval '1 month'
            and case when cf.fornecedor_id is not null then l.fornecedor_id = cf.fornecedor_id
                     else l.categoria_id = cf.categoria_id
                          and lower(btrim(coalesce(l.descricao, ''))) = lower(btrim(cf.descricao)) end)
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
                                                vencimento, fornecedor_id, conta_fixa_id, conta_fixa_mes,
                                                acerto, acerto_socio_id)
      values (r.empresa_id, v_venc, v_mes, r.categoria_id, r.descricao, r.valor, r.divisao, 'despesa',
              v_venc, r.fornecedor_id, r.id, v_mes, r.acerto, r.acerto_socio_id)
      on conflict do nothing
      returning id into v_id;
      continue when v_id is null;
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      select r.empresa_id, v_id, d.van_id, d.valor from priv.dividir_igual(r.valor, v_vans) d;
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $function$;
revoke execute on function priv.gerar_contas_fixas(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION priv.conta_fixa_atualiza_proximas()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  l       public.lancamento_financeiro;
  v_ult   int;
  v_venc  date;
  v_velho date;
  v_valor numeric;
  v_vans  uuid[];
begin
  for l in
    select * from public.lancamento_financeiro x
    where x.conta_fixa_id = new.id and x.conta_fixa_mes > v_atual and x.pago_em is null and x.apagado_em is null
      and not priv.mes_fechado(x.empresa_id, x.mes)
    for update
  loop
    if not new.ativa or (new.comeca_em is not null and new.comeca_em > l.conta_fixa_mes) then
      -- desativada (ou "começa em" mais para frente): a conta que ainda não chegou sai de Contas a pagar.
      -- Solta da conta fixa para, se for reativada, a geração poder criar de novo.
      continue when auth.uid() is null;
      update public.lancamento_financeiro
      set apagado_em = now(), apagado_por = auth.uid(), conta_fixa_id = null,
          motivo_apagado = case when new.ativa then 'Conta fixa começa depois' else 'Conta fixa desativada' end
      where id = l.id;
      continue;
    end if;
    v_ult  := extract(day from (l.conta_fixa_mes + interval '1 month - 1 day'))::int;
    v_venc := l.conta_fixa_mes + (least(new.dia_vencimento, v_ult) - 1);
    -- o que o Carlos já ajustou naquele mês (valor ou vencimento) fica como ele deixou
    v_velho := l.conta_fixa_mes + (least(old.dia_vencimento, v_ult) - 1);
    v_venc  := case when l.vencimento = v_velho then v_venc else l.vencimento end;
    v_valor := case when l.valor = old.valor then new.valor else l.valor end;
    update public.lancamento_financeiro
    set descricao = new.descricao, categoria_id = new.categoria_id, fornecedor_id = new.fornecedor_id,
        valor = v_valor, divisao = new.divisao, vencimento = v_venc, data = v_venc,
        acerto = new.acerto, acerto_socio_id = new.acerto_socio_id
    where id = l.id;
    if v_valor <> l.valor or new.divisao <> old.divisao or new.van1_id is distinct from old.van1_id
       or new.van2_id is distinct from old.van2_id then
      v_vans := case new.divisao
        when 'todas' then (select array_agg(vn.id) from public.van vn where vn.empresa_id = new.empresa_id and vn.ativa)
        when 'uma' then array[new.van1_id]
        else array[new.van1_id, new.van2_id] end;
      if v_vans is not null then
        delete from public.lancamento_rateio where lancamento_id = l.id;
        insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
        select new.empresa_id, l.id, d.van_id, d.valor from priv.dividir_igual(v_valor, v_vans) d;
      end if;
    end if;
  end loop;
  return new;
end $function$;
revoke execute on function priv.conta_fixa_atualiza_proximas() from public, anon, authenticated;

-- Giro: as contas fixas criadas para mais de um mês à frente não viram dívida (continua contando só a do mês seguinte)
create or replace function priv.giro_meses_seguintes(p_empresa uuid, p_mes date) returns jsonb
language sql stable set search_path = '' as $$
  with d as (
    select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim,
           (date_trunc('month', p_mes) + interval '2 months')::date as fim2
  ), base as (
    select distinct on (fc.cartao_id) fc.* from public.fatura_cartao fc, d
    where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.vencimento < d.fim2
    order by fc.cartao_id, fc.mes desc
  ), compra as (
    select b.vencimento, l.valor,
           regexp_match(l.descricao, '(?<!\d)(\d{1,2})\s*(?:/|DE)\s*(\d{1,2})(?!\d)(?!\s*/)', 'i')::int[] as p
    from base b join public.lancamento_financeiro l on l.fatura_cartao_id = b.id
    where l.apagado_em is null and l.valor > 0
  ), tudo as (
    select l.mes, l.valor as boleto, 0::numeric as cartao
    from public.lancamento_financeiro l, d
    where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
      and l.mes > d.ini and (l.pago_em is null or l.pago_em >= d.fim) and l.acerto is distinct from 'do_socio'
      and (l.data < d.fim or (l.created_at at time zone 'America/Sao_Paulo')::date < d.fim)
      -- conta fixa: só a do mês seguinte. As dos outros meses são gasto que ainda vai acontecer, não dívida de hoje
      and (l.conta_fixa_id is null or l.conta_fixa_mes < d.fim2)
      and not exists (select 1 from public.retirada_parte rp where rp.lancamento_id = l.id and rp.data < d.fim)
    union all
    select date_trunc('month', fc.vencimento)::date, 0, fc.total from public.fatura_cartao fc, d
    where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.vencimento >= d.fim and fc.vencimento < d.fim2
      and (fc.pago_em is null or fc.pago_em >= d.fim)
    union all
    select date_trunc('month', c.vencimento + make_interval(months => k))::date, 0, c.valor
    from compra c, d, generate_series(1, c.p[2] - c.p[1]) k
    where c.p[1] >= 1 and c.p[2] between 2 and 36 and c.vencimento + make_interval(months => k) >= d.fim
  )
  select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'boleto', m.boleto, 'cartao', m.cartao) order by m.mes), '[]'::jsonb)
  from (select mes, sum(boleto) as boleto, sum(cartao) as cartao from tudo group by mes) m;
$$;
revoke execute on function priv.giro_meses_seguintes(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------- o que a sobra ainda precisa descontar
-- Despesas certas que não são conta a pagar (Tata 31/12: "no sobra tem que descontar tudo"; imposto é despesa; só o
-- sócio fica de fora). Estimadas pelas 4 últimas semanas completas ÷ dias úteis delas × dias úteis do mês:
-- - prestadores: diárias, horas, comissões, extra e ajuste, sem descontar vale (o vale é parte do ganho);
-- - gastos do caixa das vans.
-- Reserva de férias: o valor mensal cadastrado. DAS: a proporção do último DAS lançado sobre o faturamento do mês
-- anterior a ele, aplicada ao faturamento do mês anterior ao previsto; se o DAS do mês já foi lançado, não estima.
-- valor nulo = não há base para estimar (a tela avisa).
create function priv.previsao_estimativas(p_empresa uuid, p_mes date, p_hoje date, p_faturamento numeric) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_ini   date := date_trunc('month', p_mes)::date;
  v_fim   date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_ant   date := (date_trunc('month', p_mes) - interval '1 month')::date;
  v_atual date := date_trunc('month', p_hoje)::date;
  v_uteis numeric := priv.dias_uteis(p_empresa, v_ini, v_fim);
  v_dias  numeric := 0;
  v_dias_caixa numeric := 0;
  v_prest numeric := 0;
  v_caixa numeric := 0;
  v_s     date;
  v_g     numeric;
  v_n     int;
  v_res   numeric;
  v_perc  numeric;
  v_base  numeric;
  v_out   jsonb;
begin
  for v_s in select generate_series(priv.semana_de(p_hoje) - 28, priv.semana_de(p_hoje) - 7, interval '7 days')::date loop
    select count(*), coalesce(sum(coalesce((x.l ->> 'valor_diarias')::numeric, 0) + coalesce((x.l ->> 'valor_horas')::numeric, 0)
             + coalesce((x.l ->> 'comissoes')::numeric, 0) + coalesce((x.l ->> 'comissoes_g')::numeric, 0)
             + coalesce((x.l ->> 'extra')::numeric, 0) + coalesce((x.l ->> 'ajuste')::numeric, 0)), 0)
    into v_n, v_g
    from (select case when sp.pago_em is not null then sp.congelado else priv.pessoa_semana(p_empresa, pe.prestador_id, v_s) end as l
          from (select prestador_id from priv.dias_semana(p_empresa, v_s)
                union select s.prestador_id from public.semana_pagamento s where s.empresa_id = p_empresa and s.semana = v_s) pe
          left join public.semana_pagamento sp on sp.empresa_id = p_empresa and sp.prestador_id = pe.prestador_id and sp.semana = v_s) x;
    if v_n > 0 and v_g > 0 then
      v_prest := v_prest + v_g;
      v_dias  := v_dias + priv.dias_uteis(p_empresa, v_s, v_s + 7);
    end if;
    if exists (select 1 from public.caixa_van c where c.empresa_id = p_empresa and c.data >= v_s and c.data < v_s + 7) then
      select v_caixa + coalesce(sum(mv.valor), 0) into v_caixa
      from public.movimento_caixa mv join public.caixa_van c on c.id = mv.caixa_van_id
      where mv.empresa_id = p_empresa and mv.tipo = 'gasto' and c.data >= v_s and c.data < v_s + 7;
      v_dias_caixa := v_dias_caixa + priv.dias_uteis(p_empresa, v_s, v_s + 7);
    end if;
  end loop;
  v_out := jsonb_build_array(jsonb_build_object('tipo', 'prestadores',
             'valor', case when v_dias > 0 then round(v_prest / v_dias * v_uteis, 2) end));

  if not exists (select 1 from public.lancamento_financeiro l join public.categoria_gasto c on c.id = l.categoria_id
                 where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and c.codigo = 'das' and l.mes = v_ini) then
    select u.total / b.base into v_perc
    from (select l.mes, sum(l.valor) as total from public.lancamento_financeiro l join public.categoria_gasto c on c.id = l.categoria_id
          where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and c.codigo = 'das' and l.mes < v_ini
          group by l.mes) u
    cross join lateral (select sum(w.peso) as base from priv.pesos_das(p_empresa, u.mes) w) b
    where b.base > 0 order by u.mes desc limit 1;
    if v_ant > v_atual then
      v_base := p_faturamento;
    elsif v_ant = v_atual then
      -- mês em andamento: a projeção do fim do mês (o faturado, se não tem mais expediente)
      v_base := (select coalesce(a ->> 'projecao', a ->> 'faturado')::numeric
                 from (select public.meta_mes_acompanhamento(v_ant) -> 'acumulado' as a) x);
    else
      v_base := (select sum(f.valor) from priv.faturamento_van(p_empresa, v_ant) f);
    end if;
    -- mês anterior sem faturamento no sistema: usa o do mês previsto
    v_base := coalesce(nullif(v_base, 0), p_faturamento);
    v_out := v_out || jsonb_build_object('tipo', 'das', 'valor', round(v_perc * nullif(v_base, 0), 2), 'percentual', round(v_perc * 100, 2));
  end if;

  select sum(r.valor_mensal) into v_res from public.reserva r where r.empresa_id = p_empresa and r.ativa and r.mes_inicio <= v_ini;
  if v_res > 0 then
    v_out := v_out || jsonb_build_object('tipo', 'reservas', 'valor', v_res);
  end if;
  if v_caixa > 0 then
    v_out := v_out || jsonb_build_object('tipo', 'caixa_vans', 'valor', round(v_caixa / nullif(v_dias_caixa, 0) * v_uteis, 2));
  end if;
  return v_out;
end $$;
revoke execute on function priv.previsao_estimativas(uuid, date, date, numeric) from public, anon, authenticated;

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
  v_estim   jsonb;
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
    select case when l.conta_fixa_id is null then 'despesa' else 'conta_fixa' end as origem, coalesce(l.vencimento, l.pago_em, l.data) as vencimento, l.descricao, cg.rotulo as categoria, f.nome as fornecedor, l.valor,
           false as previsto, l.pago_em is not null as pago
    from public.lancamento_financeiro l
    join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fornecedor f on f.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.acerto is distinct from 'do_socio'
      and l.fatura_cartao_id is null
      -- a já paga também sai do faturamento do mês em que conta
      and case when l.pago_em is null then l.vencimento >= v_ini and l.vencimento < v_fim else l.mes = v_ini end
    union all
    select 'fatura', fc.vencimento, 'Fatura do cartão ' || to_char(fc.mes, 'MM/YYYY'), 'Cartão', null, fc.total, false, fc.pago_em is not null
    from public.fatura_cartao fc
    where fc.empresa_id = v_empresa and fc.apagado_em is null
      and fc.vencimento >= v_ini and fc.vencimento < v_fim
    union all
    select 'conta_fixa', cf.vencimento, cf.descricao, cg.rotulo, f.nome, cf.valor, true, false
    from priv.contas_fixas_previstas(v_empresa, v_ini) cf
    join public.categoria_gasto cg on cg.id = cf.categoria_id
    left join public.fornecedor f on f.id = cf.fornecedor_id
    where cf.acerto is distinct from 'do_socio'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'origem', origem, 'vencimento', vencimento, 'descricao', descricao, 'categoria', categoria,
           'fornecedor', fornecedor, 'valor', valor, 'previsto', previsto, 'pago', pago) order by vencimento, descricao), '[]'::jsonb),
         coalesce(sum(valor), 0)
  into v_contas, v_total
  from contas;

  v_estim := priv.previsao_estimativas(v_empresa, v_ini, v_hoje, (v_fat ->> 'total')::numeric);

  return jsonb_build_object(
    'mes', v_ini,
    'estimativas', v_estim,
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
    'saldo', (v_fat ->> 'total')::numeric - v_total
             - (select coalesce(sum((e ->> 'valor')::numeric), 0) from jsonb_array_elements(v_estim) e));
end $function$;
