-- 0072 · Comissão G paga uma vez por mês (R65; Thábata, 04/12)
-- "O G não entra na semana em que foi feito; acumula por mês do G = mês do sábado da semana do atendimento
-- (semana de 29/11 a 05/12 → dezembro; 27/12 a 02/01 → janeiro) e é pago na semana do último sábado desse mês,
-- numa linha própria 'G de {mês}: N × R$ X'. As outras comissões continuam semanais."
-- - G = comissão de tipo marcado pela equipe ao finalizar (tipo_comissao.marcada_pela_equipe).
-- - priv.pagamento_g(dia): o último sábado do mês do sábado da semana de pagamento do dia.
-- - priv.dias_semana: `comissoes` passa a ser só as semanais (pela data do atendimento); o G sai do dia do
--   atendimento e entra no sábado de pagamento do G, nas colunas novas `comissoes_g` e `qtd_g` (G com valor).
-- - priv.pessoa_semana: `comissoes` = semanais; `comissoes_g` e `g` = {mes, quantidade, valor} (nulo sem G);
--   base e total somam os dois. Cada dia ganha `comissoes_g` e `qtd_g`.
-- - Regime de caixa: o G entra no resultado do mês da semana paga (a do último sábado), como o resto do pago.
-- - Correção de G depois do pago: a base da semana do último sábado muda e a diferença vira ajuste (regra de
--   sempre, priv.ajustes_empresa). Repartição por van: o G vai para a van de cada atendimento (D-089).
-- - resumo_semana: G pendente conta também na semana do último sábado (o Carlos decide antes de pagar o G).
-- PROVISÓRIA (D-103): ver docs/decisoes-pendentes.md.

create function priv.ultimo_sabado(p_dia date) returns date
language sql immutable set search_path = '' as $$
  with u as (select (date_trunc('month', p_dia) + interval '1 month' - interval '1 day')::date as d)
  select u.d - ((extract(isodow from u.d)::int + 1) % 7) from u
$$;

-- Sábado em que o G de um atendimento é pago
create function priv.pagamento_g(p_dia date) returns date
language sql immutable set search_path = '' as $$
  select priv.ultimo_sabado(priv.semana_de(p_dia) + 5)
$$;

drop function priv.dias_semana(uuid, date);
create function priv.dias_semana(p_empresa uuid, p_semana date)
returns table (prestador_id uuid, data date, diaria numeric, sem_valor boolean, tem_diaria boolean, van_avisou boolean,
               minutos int, valor_horas numeric, ponto_pendente boolean, comissoes numeric, vales numeric,
               comissoes_g numeric, qtd_g int)
language sql stable set search_path = '' as $$
  with per as (select priv.semana_de(p_semana) - 1 as ini, priv.semana_de(p_semana) + 5 as fim),
  d as (
    select e.prestador_id, e.data, vp.valor as diaria,
           exists (select 1 from public.aviso av where av.empresa_id = p_empresa and av.tipo = 'escala_diferente'
                   and av.van_id = e.van_id and av.data = e.data and av.resolvido_em is null) as van_avisou
    from public.escala e, per, lateral priv.valor_prestador(e.prestador_id, e.data) vp
    where e.empresa_id = p_empresa and vp.forma = 'diaria' and e.data between per.ini and per.fim
      and e.data <= priv.hoje()
  ),
  h as (
    -- ponto de quem recebe por hora no dia
    select pt.prestador_id, pt.data, x.minutos,
           x.pendente and pt.corrigido_em is null and pt.data < priv.hoje() as pendente,
           vp.valor as valor_hora
    from public.ponto pt, per,
         lateral public.horas_do_ponto(pt.entrada, pt.saida_almoco, pt.volta_almoco, pt.saida) x,
         lateral priv.valor_prestador(pt.prestador_id, pt.data) vp
    where pt.empresa_id = p_empresa and vp.forma = 'hora' and pt.data between per.ini and per.fim
    union all
    -- na escala, dia passado, sem ponto nenhum: pendente
    select e.prestador_id, e.data, null::int, true, vp.valor
    from public.escala e, per, lateral priv.valor_prestador(e.prestador_id, e.data) vp
    where e.empresa_id = p_empresa and vp.forma = 'hora' and e.data between per.ini and per.fim and e.data < priv.hoje()
      and not exists (select 1 from public.ponto pt where pt.prestador_id = e.prestador_id and pt.data = e.data)
  ),
  c as (  -- comissões semanais: pela data do atendimento
    select cm.prestador_id, a.data, sum(cm.valor) as valor
    from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
    join public.tipo_comissao t on t.id = cm.tipo_comissao_id, per
    where cm.empresa_id = p_empresa and not cm.pendente and a.situacao = 'finalizado' and a.data between per.ini and per.fim
      and not t.marcada_pela_equipe
    group by cm.prestador_id, a.data
  ),
  g as (  -- G: no último sábado do mês do G (atendimentos até ~6 semanas antes)
    select cm.prestador_id, priv.pagamento_g(a.data) as data, sum(cm.valor) as valor,
           count(*) filter (where cm.valor > 0)::int as qtd
    from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
    join public.tipo_comissao t on t.id = cm.tipo_comissao_id, per
    where cm.empresa_id = p_empresa and not cm.pendente and a.situacao = 'finalizado' and t.marcada_pela_equipe
      and a.data between per.fim - 42 and per.fim and priv.pagamento_g(a.data) between per.ini and per.fim
    group by cm.prestador_id, priv.pagamento_g(a.data)
  ),
  v as (
    select vl.prestador_id, vl.data, sum(vl.valor) as valor
    from public.vale vl, per
    where vl.empresa_id = p_empresa and vl.apagado_em is null and vl.data between per.ini and per.fim
    group by vl.prestador_id, vl.data
  ),
  chaves as (
    select prestador_id, data from d union select prestador_id, data from h
    union select prestador_id, data from c union select prestador_id, data from v
    union select prestador_id, data from g
  )
  select k.prestador_id, k.data,
         case when d.prestador_id is not null then coalesce(d.diaria, 0) else 0 end,
         d.prestador_id is not null and d.diaria is null or h.prestador_id is not null and h.valor_hora is null,
         d.prestador_id is not null,
         coalesce(d.van_avisou, false),
         coalesce(h.minutos, 0),
         case when h.pendente or h.minutos is null then 0 else round(h.minutos * coalesce(h.valor_hora, 0) / 60.0, 2) end,
         coalesce(h.pendente, false),
         coalesce(c.valor, 0),
         coalesce(v.valor, 0),
         coalesce(g.valor, 0),
         coalesce(g.qtd, 0)
  from chaves k
  left join d on d.prestador_id = k.prestador_id and d.data = k.data
  left join h on h.prestador_id = k.prestador_id and h.data = k.data
  left join c on c.prestador_id = k.prestador_id and c.data = k.data
  left join v on v.prestador_id = k.prestador_id and v.data = k.data
  left join g on g.prestador_id = k.prestador_id and g.data = k.data
$$;

-- Repartição por van dos dias: o G (comissoes_g, no sábado de pagamento) vai para a van de cada atendimento
create or replace function priv.partes_dias(p_empresa uuid, p_prestador uuid, p_semana date, p_dias jsonb)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with d as (
    select (x ->> 'data')::date as data,
           coalesce((x ->> 'diaria')::numeric, 0) + coalesce((x ->> 'valor_horas')::numeric, 0) as fixo,
           coalesce((x ->> 'comissoes')::numeric, 0) as comissoes,
           coalesce((x ->> 'vales')::numeric, 0) as vales,
           coalesce((x ->> 'comissoes_g')::numeric, 0) as comissoes_g
    from jsonb_array_elements(coalesce(p_dias, '[]'::jsonb)) x
  ),
  dv as (
    select d.*, coalesce(priv.van_do_dia(p_empresa, p_prestador, d.data), priv.van_da_semana(p_empresa, p_prestador, p_semana)) as van
    from d
  ),
  -- comissões semanais atuais do dia por van do atendimento
  cm as (
    select a.data, a.van_id, sum(c.valor) as valor
    from public.comissao c join public.atendimento a on a.id = c.atendimento_id
    join public.tipo_comissao t on t.id = c.tipo_comissao_id
    where c.empresa_id = p_empresa and c.prestador_id = p_prestador and not c.pendente and a.situacao = 'finalizado'
      and a.data in (select data from d) and not t.marcada_pela_equipe
    group by a.data, a.van_id
  ),
  -- G atual por sábado de pagamento e van do atendimento
  cg as (
    select priv.pagamento_g(a.data) as data, a.van_id, sum(c.valor) as valor
    from public.comissao c join public.atendimento a on a.id = c.atendimento_id
    join public.tipo_comissao t on t.id = c.tipo_comissao_id
    where c.empresa_id = p_empresa and c.prestador_id = p_prestador and not c.pendente and a.situacao = 'finalizado'
      and t.marcada_pela_equipe and exists (select 1 from d where d.comissoes_g <> 0)
      and a.data between (select min(data) from d) - 42 and (select max(data) from d)
      and priv.pagamento_g(a.data) in (select data from d)
    group by priv.pagamento_g(a.data), a.van_id
  ),
  -- vales atuais do dia por van: caixa → van do caixa; Carlos → van escolhida (vazia: fica para a van do dia)
  vl as (
    select v.data, coalesce(cx.van_id, v.van_id) as van_id, sum(v.valor) as valor
    from public.vale v
    left join public.movimento_caixa m on m.id = v.movimento_caixa_id
    left join public.caixa_van cx on cx.id = m.caixa_van_id
    where v.empresa_id = p_empresa and v.prestador_id = p_prestador and v.apagado_em is null
      and v.data in (select data from d)
    group by v.data, coalesce(cx.van_id, v.van_id)
  )
  select van, fixo from dv where fixo <> 0
  union all
  -- comissões: proporção das atuais; sem nenhuma atual, van do dia
  select coalesce(c.van_id, dv.van),
         case when c.van_id is null then dv.comissoes
              else dv.comissoes * c.valor / sum(c.valor) over (partition by dv.data) end
  from dv left join cm c on c.data = dv.data and c.valor > 0
  where dv.comissoes <> 0
  union all
  -- G: proporção do G atual de cada van; sem nenhum, van do dia
  select coalesce(c.van_id, dv.van),
         case when c.van_id is null then dv.comissoes_g
              else dv.comissoes_g * c.valor / sum(c.valor) over (partition by dv.data) end
  from dv left join cg c on c.data = dv.data and c.valor > 0
  where dv.comissoes_g <> 0
  union all
  -- vales (descontam): proporção dos atuais; sem van ou sem atual, van do dia
  select coalesce(v.van_id, dv.van),
         case when v.data is null then -dv.vales
              else -dv.vales * v.valor / sum(v.valor) over (partition by dv.data) end
  from dv left join vl v on v.data = dv.data and v.valor > 0
  where dv.vales <> 0
$$;

create or replace function priv.pessoa_semana(p_empresa uuid, p_prestador uuid, p_semana date, p_ajustes jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_p     public.prestador;
  v_sp    public.semana_pagamento;
  v_aj    jsonb := '[]'::jsonb;
  v_auto  numeric := 0;
  v_out   jsonb;
begin
  select * into v_p from public.prestador where id = p_prestador and empresa_id = p_empresa;
  select * into v_sp from public.semana_pagamento where empresa_id = p_empresa and prestador_id = p_prestador and semana = p_semana;
  if p_semana = priv.semana_alvo(p_empresa, p_prestador) then
    v_aj := coalesce(p_ajustes, (select a.lista from priv.ajustes_empresa(p_empresa) a where a.prestador_id = p_prestador), '[]'::jsonb);
    v_auto := coalesce((select sum((e ->> 'valor')::numeric) from jsonb_array_elements(v_aj) e), 0);
  end if;
  with dias as (select * from priv.dias_semana(p_empresa, p_semana) d where d.prestador_id = p_prestador),
  t as (
    select (select count(*) from dias where tem_diaria)::int as diarias,
           coalesce((select sum(diaria) from dias), 0) as valor_diarias,
           coalesce((select sum(minutos) from dias where not ponto_pendente), 0)::int as minutos,
           coalesce((select sum(valor_horas) from dias), 0) as valor_horas,
           coalesce((select sum(comissoes) from dias), 0) as comissoes,
           coalesce((select sum(comissoes_g) from dias), 0) as comissoes_g,
           coalesce((select sum(qtd_g) from dias), 0)::int as qtd_g,
           coalesce((select sum(vales) from dias), 0) as vales,
           coalesce((select jsonb_agg(jsonb_build_object(
               'data', data, 'diaria', diaria, 'minutos', minutos, 'valor_horas', valor_horas,
               'ponto_pendente', ponto_pendente, 'comissoes', comissoes, 'comissoes_g', comissoes_g, 'qtd_g', qtd_g,
               'vales', vales, 'sem_valor', sem_valor, 'van_avisou_diferenca', van_avisou) order by data) from dias), '[]'::jsonb) as dias,
           exists (select 1 from dias where ponto_pendente) as pendente,
           exists (select 1 from dias where sem_valor) as sem_valor,
           exists (select 1 from dias where van_avisou) as van_avisou,
           exists (select 1 from public.ponto pt where pt.empresa_id = p_empresa and pt.prestador_id = p_prestador
                   and pt.data = priv.hoje() and pt.data between p_semana - 1 and p_semana + 5
                   and pt.entrada is not null and pt.saida is null) as trabalhando
  )
  select jsonb_build_object(
    'prestador_id', v_p.id, 'nome', v_p.nome, 'funcao', v_p.funcao, 'forma_pagamento', v_p.forma_pagamento,
    'diarias', t.diarias, 'valor_diarias', t.valor_diarias, 'minutos', t.minutos, 'valor_horas', t.valor_horas,
    'comissoes', t.comissoes, 'comissoes_g', t.comissoes_g,
    'g', case when t.comissoes_g <> 0 or t.qtd_g > 0 then jsonb_build_object(
           'mes', date_trunc('month', p_semana + 5)::date, 'quantidade', t.qtd_g, 'valor', t.comissoes_g) end,
    'vales', t.vales,
    'base', t.valor_diarias + t.valor_horas + t.comissoes + t.comissoes_g - t.vales,
    'extra', coalesce(v_sp.extra, 0), 'motivo_extra', v_sp.motivo_extra,
    'ajuste', coalesce(v_sp.ajuste, 0), 'motivo_ajuste', v_sp.motivo_ajuste,
    'ajuste_auto', v_auto, 'ajuste_semanas', v_aj,
    'total', t.valor_diarias + t.valor_horas + t.comissoes + t.comissoes_g - t.vales
             + coalesce(v_sp.extra, 0) + coalesce(v_sp.ajuste, 0) + v_auto,
    'pago_em', null, 'congelado', false, 'sem_valor', t.sem_valor,
    'ponto_pendente', t.pendente, 'van_avisou_diferenca', t.van_avisou, 'trabalhando_hoje', t.trabalhando, 'dias', t.dias)
  into v_out from t;
  return v_out;
end $$;

-- base das semanas pagas refeita com o G (correção de G depois do pago vira ajuste)
create or replace function priv.ajustes_empresa(p_empresa uuid) returns table (prestador_id uuid, lista jsonb)
language sql stable set search_path = '' as $$
  with pagas as (
    select s.prestador_id, s.semana, s.congelado from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana >= priv.semana_de(priv.hoje()) - 182
  ),
  semanas as (select distinct semana from pagas),
  bases as (
    select w.semana, d.prestador_id, sum(d.diaria + d.valor_horas + d.comissoes + d.comissoes_g - d.vales) as base
    from semanas w, lateral priv.dias_semana(p_empresa, w.semana) d
    group by w.semana, d.prestador_id
  ),
  absorvido as (
    select x.prestador_id, (e ->> 'semana')::date as semana, sum((e ->> 'valor')::numeric) as valor
    from public.semana_pagamento x, jsonb_array_elements(coalesce(x.congelado -> 'ajuste_semanas', '[]'::jsonb)) e
    where x.empresa_id = p_empresa and x.pago_em is not null
    group by x.prestador_id, (e ->> 'semana')::date
  ),
  dif as (
    select p.prestador_id, p.semana,
           coalesce(b.base, 0) - (p.congelado ->> 'base')::numeric - coalesce(a.valor, 0)
             + coalesce((p.congelado ->> 'saldo_seguinte')::numeric, 0) as valor,
           -- saldo negativo ainda não levado (rótulo "saldo da semana" na tela e no extrato)
           case when a.valor is null then (p.congelado ->> 'saldo_seguinte')::numeric end as saldo
    from pagas p
    left join bases b on b.semana = p.semana and b.prestador_id = p.prestador_id
    left join absorvido a on a.semana = p.semana and a.prestador_id = p.prestador_id
  )
  select prestador_id, jsonb_agg(jsonb_build_object('semana', semana, 'valor', valor)
                                || case when saldo < 0 then jsonb_build_object('saldo', saldo) else '{}'::jsonb end
                                order by semana)
  from dif where valor <> 0 group by prestador_id
$$;

create or replace function priv.repartir_semana(p_empresa uuid, p_prestador uuid, p_semana date, p_linha jsonb, p_van uuid)
returns table (van_id uuid, valor numeric, base numeric)
language sql stable set search_path = '' as $$
  with l as (select p_linha as c, priv.van_da_semana(p_empresa, p_prestador, p_semana) as vs),
  dias as (select p.van_id, p.valor from l, lateral priv.partes_dias(p_empresa, p_prestador, p_semana, l.c -> 'dias') p),
  aj as (
    select (e ->> 'semana')::date as semana, (e ->> 'valor')::numeric as valor,
           coalesce((e ->> 'saldo')::numeric, 0) as saldo,   -- parte que é saldo negativo levado (R58)
           (select (o.congelado ->> 'van_saldo')::uuid from public.semana_pagamento o
            where o.empresa_id = p_empresa and o.prestador_id = p_prestador and o.semana = (e ->> 'semana')::date
              and o.pago_em is not null) as van_saldo
    from l, jsonb_array_elements(coalesce(l.c -> 'ajuste_semanas', '[]'::jsonb)) e
  ),
  dif as (  -- por van: refeito agora − base congelada da semana de origem
    select aj.semana, aj.valor - aj.saldo as aj_valor, x.van_id, sum(x.valor) as v
    from aj, lateral (
      select p.van_id, p.valor from priv.partes_dias(p_empresa, p_prestador, aj.semana,
        (select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'diaria', d.diaria, 'valor_horas', d.valor_horas,
                                                      'comissoes', d.comissoes, 'comissoes_g', d.comissoes_g,
                                                      'vales', d.vales)), '[]'::jsonb)
         from priv.dias_semana(p_empresa, aj.semana) d where d.prestador_id = p_prestador)) p
      union all
      select (b.key)::uuid, -(b.value #>> '{}')::numeric
      from public.semana_pagamento o, jsonb_each(o.congelado -> 'vans_base') b
      where o.empresa_id = p_empresa and o.prestador_id = p_prestador and o.semana = aj.semana and o.pago_em is not null
      union all   -- semana de origem paga antes da 0060 (sem base congelada): base pelos dias de lá
      select p.van_id, -p.valor from public.semana_pagamento o,
        lateral priv.partes_dias(p_empresa, p_prestador, aj.semana, o.congelado -> 'dias') p
      where o.empresa_id = p_empresa and o.prestador_id = p_prestador and o.semana = aj.semana and o.pago_em is not null
        and not (o.congelado ? 'vans_base')
    ) x
    group by aj.semana, aj.valor - aj.saldo, x.van_id
  ),
  mesmo as (select * from dif where aj_valor <> 0 and sign(v) = sign(aj_valor)),
  peso as (select semana, sum(abs(v)) as s from mesmo group by semana),
  todas as (
    select d.van_id, d.valor from dias d
    union all
    select coalesce(p_van, l.vs), coalesce((l.c ->> 'extra')::numeric, 0) + coalesce((l.c ->> 'ajuste')::numeric, 0) from l
    union all   -- semana negativa paga com R$ 0: o saldo levado volta na van da semana (sai de lá na semana seguinte)
    select coalesce((l.c ->> 'van_saldo')::uuid, l.vs), -(l.c ->> 'saldo_seguinte')::numeric from l where l.c ? 'saldo_seguinte'
    union all
    select m.van_id, m.aj_valor * abs(m.v) / w.s from mesmo m join peso w on w.semana = m.semana
    union all
    select priv.van_da_semana(p_empresa, p_prestador, aj.semana), aj.valor - aj.saldo
    from aj where not exists (select 1 from peso w where w.semana = aj.semana) and aj.valor <> aj.saldo
    union all   -- saldo negativo levado: sai da van onde a semana negativa o deixou (congelada no "Pago")
    select coalesce(aj.van_saldo, priv.van_da_semana(p_empresa, p_prestador, aj.semana)), aj.saldo
    from aj where aj.saldo <> 0
  ),
  s as (select t.van_id, round(sum(t.valor), 2) as valor from todas t where t.van_id is not null group by t.van_id),
  tot as (select coalesce(round((l.c ->> 'total')::numeric, 2), (select sum(valor) from s), 0) as total, l.vs from l),
  o as (select s.*, row_number() over (order by vn.nome, vn.id) as ordem from s join public.van vn on vn.id = s.van_id),
  final as (
    select o.van_id, case when o.ordem = 1 then o.valor + tot.total - (select sum(valor) from s) else o.valor end as valor
    from o, tot
    union all
    select tot.vs, tot.total from tot where not exists (select 1 from s) and tot.vs is not null
  )
  select f.van_id, f.valor, (select sum(d.valor) from dias d where d.van_id = f.van_id)
  from final f
  union all   -- van só com base (parte zerada no final) também guarda a base
  select d.van_id, 0, sum(d.valor) from dias d
  where d.van_id is not null and not exists (select 1 from final f where f.van_id = d.van_id)
  group by d.van_id
$$;

create or replace function public.resumo_semana(p_semana date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null then
    raise exception 'Diga a semana' using errcode = '22023';
  end if;
  v_semana := priv.semana_de(p_semana);
  return (
    with pessoas as (
      select prestador_id from priv.dias_semana(v_empresa, v_semana)
      union select sp.prestador_id from public.semana_pagamento sp where sp.empresa_id = v_empresa and sp.semana = v_semana
      -- quem tem semana paga recente: pode ter ajuste a receber nesta semana
      union select sp.prestador_id from public.semana_pagamento sp
            where sp.empresa_id = v_empresa and sp.pago_em is not null and v_semana >= priv.semana_de(priv.hoje())
              and sp.semana >= priv.semana_de(priv.hoje()) - 182
    ),
    aj as (select * from priv.ajustes_empresa(v_empresa) where v_semana >= priv.semana_de(priv.hoje())),
    linhas as (
      select p.nome, case when sp.pago_em is not null
                          then sp.congelado || jsonb_build_object('pago_em', sp.pago_em, 'congelado', true)
                          else priv.pessoa_semana(v_empresa, p.id, v_semana,
                                                  coalesce((select aj.lista from aj where aj.prestador_id = p.id), '[]'::jsonb)) end as linha
      from pessoas pe join public.prestador p on p.id = pe.prestador_id and p.empresa_id = v_empresa
      left join public.semana_pagamento sp on sp.empresa_id = v_empresa and sp.prestador_id = p.id and sp.semana = v_semana
    )
    select jsonb_build_object(
      'semana', v_semana, 'de', v_semana - 1, 'ate', v_semana + 5,
      -- pendentes da semana do atendimento e, na semana do último sábado, também os G do mês (R65)
      'comissoes_pendentes', (select count(*) from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
                              join public.tipo_comissao t on t.id = cm.tipo_comissao_id
                              where cm.empresa_id = v_empresa and cm.pendente and a.situacao = 'finalizado'
                                and (a.data between v_semana - 1 and v_semana + 5
                                     or t.marcada_pela_equipe and a.data between v_semana - 43 and v_semana + 5
                                        and priv.pagamento_g(a.data) between v_semana - 1 and v_semana + 5)),
      'pessoas', coalesce((select jsonb_agg(l.linha order by l.nome) from linhas l
                           -- sem nada na semana e sem ajuste: fica de fora
                           where (l.linha ->> 'congelado')::boolean or jsonb_array_length(l.linha -> 'dias') > 0
                              or (l.linha ->> 'total')::numeric <> 0 or (l.linha ->> 'extra')::numeric <> 0
                              or jsonb_array_length(coalesce(l.linha -> 'ajuste_semanas', '[]'::jsonb)) > 0), '[]'::jsonb)
    )
  );
end $$;

revoke execute on function priv.ultimo_sabado(date), priv.pagamento_g(date), priv.dias_semana(uuid, date)
  from public, anon, authenticated;
