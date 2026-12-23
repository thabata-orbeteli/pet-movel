-- Meio expediente (Vans e região › Feriados, "Dia da empresa"): almoço não marcado não desconta nada (Thábata 23/12).
-- Marcou só a saída ou só a volta: houve almoço, segue descontando 30 minutos. Marcou os dois: vale o marcado.
-- Só desde 20/12/2026, como os 30 minutos: as semanas pagas não mudam. Igual em web/src/lib/ponto.ts.
create function priv.meio_expediente(p_empresa uuid, p_dia date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.feriado f
                  where f.empresa_id = p_empresa and f.data = p_dia and f.abrangencia = 'empresa' and f.meio_expediente)
$$;
revoke execute on function priv.meio_expediente(uuid, date) from public, anon, authenticated;

drop function public.horas_do_ponto(timestamptz, timestamptz, timestamptz, timestamptz);
create function public.horas_do_ponto(p_entrada timestamptz, p_saida_almoco timestamptz, p_volta_almoco timestamptz,
                                      p_saida timestamptz, p_meio boolean default false)
returns table (minutos int, almoco_minutos int, pendente boolean)
language sql immutable set search_path = '' as $$
  select
    case when p_entrada is null or p_saida is null then null
         else greatest(0, (extract(epoch from p_saida - p_entrada) / 60)::int
                          - case when p_saida_almoco is not null and p_volta_almoco is not null
                                 then (extract(epoch from p_volta_almoco - p_saida_almoco) / 60)::int
                                 when p_entrada < '2026-12-20 00:00:00-03'::timestamptz then 60
                                 when p_meio and p_saida_almoco is null and p_volta_almoco is null then 0
                                 else 30 end)
    end,
    case when p_saida_almoco is not null and p_volta_almoco is not null
         then (extract(epoch from p_volta_almoco - p_saida_almoco) / 60)::int end,
    p_entrada is null or p_saida is null
$$;
revoke execute on function public.horas_do_ponto(timestamptz, timestamptz, timestamptz, timestamptz, boolean) from public, anon;
grant execute on function public.horas_do_ponto(timestamptz, timestamptz, timestamptz, timestamptz, boolean) to authenticated;

create or replace function public.ponto_de_hoje()
returns table (prestador_id uuid, entrada timestamptz, saida_almoco timestamptz, volta_almoco timestamptz,
               saida timestamptz, minutos int, almoco_minutos int, pendente boolean)
language sql stable security definer set search_path = '' as $$
  select p.prestador_id, p.entrada, p.saida_almoco, p.volta_almoco, p.saida, h.minutos, h.almoco_minutos, h.pendente
  from public.ponto p
  join public.prestador pr on pr.id = p.prestador_id and pr.ativo and pr.forma_pagamento = 'hora'
  cross join lateral public.horas_do_ponto(p.entrada, p.saida_almoco, p.volta_almoco, p.saida, priv.meio_expediente(p.empresa_id, p.data)) h
  where priv.van_id() is not null and p.empresa_id = priv.empresa_id() and p.data = priv.hoje()
$$;

-- Mesmo corpo da 20261218190000, com o meio expediente na conta das horas.
create or replace function priv.dias_semana(p_empresa uuid, p_semana date)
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
  ),
  h as (
    -- ponto de quem recebe por hora no dia
    select pt.prestador_id, pt.data, x.minutos,
           x.pendente and pt.corrigido_em is null and pt.data < priv.hoje()
             and extract(isodow from pt.data)::smallint = any (coalesce((select em.dias_trabalho from public.empresa em where em.id = p_empresa), '{1,2,3,4,5,6}'::smallint[])) as pendente,
           vp.valor as valor_hora
    from public.ponto pt, per,
         lateral public.horas_do_ponto(pt.entrada, pt.saida_almoco, pt.volta_almoco, pt.saida, priv.meio_expediente(p_empresa, pt.data)) x,
         lateral priv.valor_prestador(pt.prestador_id, pt.data) vp
    where pt.empresa_id = p_empresa and vp.forma = 'hora' and pt.data between per.ini and per.fim
    union all
    -- na escala, dia passado, sem ponto nenhum: pendente
    select e.prestador_id, e.data, null::int, true, vp.valor
    from public.escala e, per, lateral priv.valor_prestador(e.prestador_id, e.data) vp
    where e.empresa_id = p_empresa and vp.forma = 'hora' and e.data between per.ini and per.fim and e.data < priv.hoje()
      and not exists (select 1 from public.ponto pt where pt.prestador_id = e.prestador_id and pt.data = e.data)
      and extract(isodow from e.data)::smallint = any (coalesce((select em.dias_trabalho from public.empresa em where em.id = p_empresa), '{1,2,3,4,5,6}'::smallint[]))
  ),
  -- D-119: valor das horas pela semana (minutos da semana × valor da hora, um arredondamento por valor da hora);
  -- o valor de cada dia é a diferença dos acumulados, para a soma dos dias dar o valor da semana
  hv as (
    select h.*, round(sum(m) over w * coalesce(h.valor_hora, 0) / 60.0, 2)
                - round((sum(m) over w - m) * coalesce(h.valor_hora, 0) / 60.0, 2) as valor
    from (select h.*, case when h.pendente or h.minutos is null then 0 else h.minutos end as m from h) h
    window w as (partition by h.prestador_id, h.valor_hora order by h.data rows between unbounded preceding and current row)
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
         coalesce(h.valor, 0),
         coalesce(h.pendente, false),
         coalesce(c.valor, 0),
         coalesce(v.valor, 0),
         coalesce(g.valor, 0),
         coalesce(g.qtd, 0)
  from chaves k
  left join d on d.prestador_id = k.prestador_id and d.data = k.data
  left join hv h on h.prestador_id = k.prestador_id and h.data = k.data
  left join c on c.prestador_id = k.prestador_id and c.data = k.data
  left join v on v.prestador_id = k.prestador_id and v.data = k.data
  left join g on g.prestador_id = k.prestador_id and g.data = k.data
  where not exists (select 1 from public.prestador p where p.id = k.prestador_id and p.sem_custo)
$$;

notify pgrst, 'reload schema';
