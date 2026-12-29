-- Vale descontado na semana seguinte (Thábata 29/12): o Carlos escolhe em cada vale.
-- vale.descontar_em: vazio = desconta na semana do dia do vale; preenchido = segunda-feira da semana seguinte.
-- O dia do vale (caixa, fluxo de caixa, contador) não muda: só a semana do pagamento em que ele desconta.
-- O que passa do direito da semana continua indo sozinho para a seguinte (semana negativa, 0063).
alter table public.vale add column descontar_em date;
alter table public.vale add constraint vale_descontar_na_seguinte
  check (descontar_em is null or descontar_em = priv.semana_de(data) + 7);

-- Mesmo corpo da 20261223200000, com o vale na semana em que desconta.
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
    -- vale passado para a semana seguinte: conta na segunda dela (descontar_em), não no dia em que saiu
    select vl.prestador_id, coalesce(vl.descontar_em, vl.data) as data, sum(vl.valor) as valor
    from public.vale vl, per
    where vl.empresa_id = p_empresa and vl.apagado_em is null
      and coalesce(vl.descontar_em, vl.data) between per.ini and per.fim
    group by vl.prestador_id, coalesce(vl.descontar_em, vl.data)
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


create function public.adiar_vale(p_vale uuid, p_adiar boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_vale    public.vale;
  v_semana  date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_adiar is null then
    raise exception 'Diga em qual semana o vale desconta' using errcode = '22023';
  end if;
  perform priv.travar_semanas();
  select * into v_vale from public.vale
  where id = p_vale and empresa_id = v_empresa and apagado_em is null
  for update;
  if not found then
    raise exception 'Vale não encontrado ou já apagado' using errcode = 'P0002';
  end if;
  v_semana := priv.semana_de(v_vale.data);
  if exists (select 1 from public.semana_pagamento where empresa_id = v_empresa and prestador_id = v_vale.prestador_id
             and semana in (v_semana, v_semana + 7) and pago_em is not null) then
    raise exception 'Semana já paga: desmarque o pago para mudar a semana do vale' using errcode = '22023';
  end if;
  update public.vale set descontar_em = case when p_adiar then v_semana + 7 end where id = p_vale;
end $$;
revoke execute on function public.adiar_vale(uuid, boolean) from public, anon;
grant execute on function public.adiar_vale(uuid, boolean) to authenticated;

drop function public.lancar_vale(uuid, date, numeric, text, uuid);
create function public.lancar_vale(p_prestador uuid, p_data date, p_valor numeric, p_obs text default null,
                                   p_van uuid default null,
                                   p_proxima_semana boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or round(p_valor, 2) <> p_valor or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_data is null or p_data > priv.hoje() then
    raise exception 'A data do vale não pode ser no futuro' using errcode = '22023';
  end if;
  if p_data < priv.hoje() - 60 then
    raise exception 'Data do vale antiga demais (mais de 60 dias): confira o ano' using errcode = '22023';
  end if;
  if length(btrim(p_obs)) > 300 then
    raise exception 'Observação longa demais (até 300 letras)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  if p_van is not null and not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = 'P0002';
  end if;
  insert into public.vale (empresa_id, prestador_id, data, valor, origem, obs, lancado_por, van_id)
  values (v_empresa, p_prestador, p_data, p_valor, 'carlos', nullif(btrim(p_obs), ''), auth.uid(), p_van)
  returning id into v_id;
  if p_proxima_semana then
    perform public.adiar_vale(v_id, true);
  end if;
  return v_id;
end $$;
revoke execute on function public.lancar_vale(uuid, date, numeric, text, uuid, boolean) from public, anon;
grant execute on function public.lancar_vale(uuid, date, numeric, text, uuid, boolean) to authenticated;

-- Giro (0130): o vale adiado para depois do fim do mês já saiu do dinheiro, então abate o que está em aberto.
create or replace function priv.giro_prestadores(p_empresa uuid, p_fim date) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  v_semana date;
  v_total  numeric := 0;
  v_ult    date := priv.semana_de(p_fim - 1);
begin
  for v_semana in select generate_series(v_ult - 63, v_ult, interval '7 days')::date loop
    select v_total + coalesce(sum(greatest(
             case when v_semana + 5 < p_fim then (l.linha ->> 'total')::numeric
                  else coalesce((select sum(coalesce((d ->> 'diaria')::numeric, 0) + coalesce((d ->> 'valor_horas')::numeric, 0)
                                            + coalesce((d ->> 'comissoes')::numeric, 0) + coalesce((d ->> 'comissoes_g')::numeric, 0)
                                            - coalesce((d ->> 'vales')::numeric, 0))
                                 from jsonb_array_elements(coalesce(l.linha -> 'dias', '[]'::jsonb)) d
                                 where (d ->> 'data')::date < p_fim), 0) end
             - l.adiado, 0)), 0)
    into v_total
    from (
      select case when sp.pago_em is not null then sp.congelado
                  else priv.pessoa_semana(p_empresa, pe.prestador_id, v_semana) end as linha,
             -- vale já entregue que só desconta depois do fim do mês: esse dinheiro já saiu
             coalesce((select sum(v.valor) from public.vale v
                       where v.empresa_id = p_empresa and v.prestador_id = pe.prestador_id and v.apagado_em is null
                         and v.data < p_fim and v.descontar_em >= p_fim and priv.semana_de(v.data) = v_semana), 0) as adiado
      from (select prestador_id from priv.dias_semana(p_empresa, v_semana)
            union select s.prestador_id from public.semana_pagamento s where s.empresa_id = p_empresa and s.semana = v_semana) pe
      join public.prestador p on p.id = pe.prestador_id and p.empresa_id = p_empresa
      left join public.semana_pagamento sp on sp.empresa_id = p_empresa and sp.prestador_id = pe.prestador_id and sp.semana = v_semana
      where sp.pago_em is null or (sp.pago_em at time zone 'America/Sao_Paulo')::date >= p_fim
    ) l;
  end loop;
  return v_total;
end $$;


-- Quanto cada prestador fez no mês (20261219160000): os vales continuam no dia em que saíram.
create or replace function public.relatorio_prestadores_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_hoje    date := priv.hoje();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (
    with semanas as (
      select s::date as semana from generate_series(priv.semana_de(v_ini), priv.semana_de(v_fim), interval '7 days') s
    ),
    dias as (
      select s.semana, d.*
      from semanas s, lateral priv.dias_semana(v_empresa, s.semana) d
      where d.data between v_ini and v_fim
    ),
    extras as (
      select sp.prestador_id, sp.semana, sp.extra, sp.motivo_extra
      from public.semana_pagamento sp
      where sp.empresa_id = v_empresa and sp.extra <> 0 and (sp.semana + 5) between v_ini and v_fim
        and not exists (select 1 from public.prestador p where p.id = sp.prestador_id and p.sem_custo)
    ),
    por_semana as (
      select coalesce(d.prestador_id, x.prestador_id) as prestador_id, coalesce(d.semana, x.semana) as semana,
             coalesce(d.diarias, 0) as diarias, coalesce(d.previstas, 0) as previstas,
             coalesce(d.valor_diarias, 0) as valor_diarias, coalesce(d.minutos, 0) as minutos,
             coalesce(d.valor_horas, 0) as valor_horas, coalesce(d.comissoes, 0) as comissoes,
             coalesce(d.qtd_g, 0) as qtd_g, coalesce(d.valor_g, 0) as valor_g, coalesce(d.vales, 0) as vales,
             coalesce(x.extra, 0) as extra, x.motivo_extra
      from (
        select prestador_id, semana,
               count(*) filter (where tem_diaria)::int as diarias,
               count(*) filter (where tem_diaria and data > v_hoje)::int as previstas,
               sum(diaria) as valor_diarias, sum(minutos)::int as minutos, sum(valor_horas) as valor_horas,
               sum(comissoes) as comissoes, sum(qtd_g)::int as qtd_g, sum(comissoes_g) as valor_g, sum(vales) as vales
        from (
          select prestador_id, semana, data, tem_diaria, diaria, minutos, valor_horas, comissoes, qtd_g, comissoes_g, 0::numeric as vales
          from dias
          union all   -- vale pelo dia em que saiu, mesmo que desconte na semana seguinte
          select v.prestador_id, priv.semana_de(v.data), v.data, false, 0, 0, 0, 0, 0, 0, v.valor
          from public.vale v join public.prestador p on p.id = v.prestador_id and not p.sem_custo
          where v.empresa_id = v_empresa and v.apagado_em is null and v.data between v_ini and v_fim
        ) dv group by prestador_id, semana
      ) d
      full join extras x on x.prestador_id = d.prestador_id and x.semana = d.semana
    ),
    linhas as (
      select ps.*, ps.valor_diarias + ps.valor_horas + ps.comissoes + ps.valor_g + ps.extra as total
      from por_semana ps
      where ps.diarias > 0 or ps.minutos > 0 or ps.comissoes <> 0 or ps.valor_g <> 0 or ps.extra <> 0 or ps.vales <> 0
    )
    select jsonb_build_object(
      'mes', v_ini, 'de', v_ini, 'ate', v_fim,
      'pessoas', coalesce(jsonb_agg(pessoa order by pessoa ->> 'nome', pessoa ->> 'prestador_id'), '[]'::jsonb))
    from (
      select jsonb_build_object(
        'prestador_id', p.id, 'nome', p.nome, 'funcao', p.funcao,
        'diarias', sum(l.diarias), 'previstas', sum(l.previstas), 'valor_diarias', sum(l.valor_diarias),
        'minutos', sum(l.minutos), 'valor_horas', sum(l.valor_horas), 'comissoes', sum(l.comissoes),
        'qtd_g', sum(l.qtd_g), 'valor_g', sum(l.valor_g), 'extra', sum(l.extra), 'vales', sum(l.vales),
        'total', sum(l.total),
        'semanas', jsonb_agg(jsonb_build_object(
          'semana', l.semana, 'de', greatest(l.semana - 1, v_ini), 'ate', least(l.semana + 5, v_fim),
          'diarias', l.diarias, 'previstas', l.previstas, 'valor_diarias', l.valor_diarias,
          'minutos', l.minutos, 'valor_horas', l.valor_horas, 'comissoes', l.comissoes,
          'qtd_g', l.qtd_g, 'valor_g', l.valor_g, 'extra', l.extra, 'motivo_extra', l.motivo_extra,
          'vales', l.vales, 'total', l.total) order by l.semana)) as pessoa
      from linhas l join public.prestador p on p.id = l.prestador_id and p.empresa_id = v_empresa
      group by p.id, p.nome, p.funcao
    ) t
  );
end $$;


notify pgrst, 'reload schema';
