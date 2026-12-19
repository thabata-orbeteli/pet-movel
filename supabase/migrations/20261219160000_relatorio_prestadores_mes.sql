-- Relatório "Quanto cada prestador fez no mês" (Thábata 19/12/2026): por pessoa, semana a semana, diárias, horas,
-- comissões e G feitos DENTRO do mês do calendário, pagos ou não. Mesma conta do pagamento semanal
-- (priv.dias_semana), mas cortada pelos dias do mês: a semana que atravessa a virada entra em parte em cada mês.
-- Extras são da semana (não têm dia): entram no mês do sábado da semana, como na NF do mês.
-- Vales vêm só para informação (adiantamento, não diminuem o que foi feito). Correções e ajustes à mão ficam fora.
-- Diária de dia que ainda não chegou (escala futura) conta e vem marcada como prevista. Só admin.
create function public.relatorio_prestadores_mes(p_mes date) returns jsonb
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
        from dias group by prestador_id, semana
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

revoke execute on function public.relatorio_prestadores_mes(date) from public, anon, authenticated;
grant execute on function public.relatorio_prestadores_mes(date) to authenticated;
