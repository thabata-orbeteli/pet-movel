-- 0097 · Relatórios: duplas (Thábata 04/12)
-- A dupla é quem estava na escala da mesma van no mesmo dia (motorista + profissional). Mesmas medidas do
-- relatório de prestadores (0076), contadas por dupla, mais "Avisar o Carlos" e faturamento.
-- relatorio_duplas(mes), só o Carlos. Dias até a referência: último dia do mês, ou hoje se o mês não terminou.
-- - dias: dias juntos na escala; atendimentos e pets: finalizados da van e dia; pets_por_dia = pets ÷ dias.
-- - intervalo_min, espera_entregar_min, espera_buscar_min, tempo_servico_min (+ tempo_servico_n): como em 0076.
-- - tosas, recados, problemas: como em 0076.
-- - avisos: "Avisar o Carlos" aplicados nos atendimentos da van e dia (finalizados ou não).
-- - faturamento: serviços feitos dos finalizados (mesma conta de priv.faturamento_van); faturamento_por_dia.

create function public.relatorio_duplas(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_ref     date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_ref := least(v_fim - 1, priv.hoje());

  return coalesce((
    with esc as (
      select e.data, e.van_id,
             (array_agg(e.prestador_id order by e.prestador_id) filter (where e.funcao = 'motorista'))[1] as motorista_id,
             array_agg(distinct e.prestador_id) filter (where e.funcao <> 'motorista') as profissionais
      from public.escala e
      where e.empresa_id = v_empresa and e.data >= v_ini and e.data <= v_ref
      group by e.data, e.van_id
    ),
    dia as (   -- a dupla de cada van e dia, com uma chave estável
      select es.data, es.van_id, es.motorista_id,
             coalesce((select array_agg(x order by x) from unnest(es.profissionais) x), '{}') as profissionais
      from esc es
    ),
    fin as (
      select a.* from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data <= v_ref
    ),
    intervalo as (
      select f.id, extract(epoch from f.hora_finalizado
                     - lag(f.hora_finalizado) over (partition by f.van_id, f.data order by f.hora_finalizado, f.id)) / 60 as min
      from fin f
    ),
    pets as (
      select i.atendimento_id, count(distinct i.pet_id) as n,
             count(*) filter (where s.nome in ('Tosa da raça', 'Trimming', 'Stripping')) as tosas
      from fin f join public.atendimento_item i on i.atendimento_id = f.id and i.feito is distinct from false
      join public.servico s on s.id = i.servico_id
      group by i.atendimento_id
    ),
    valor as (
      select i.atendimento_id, sum(v.valor) as v
      from fin f join public.atendimento_item i on i.atendimento_id = f.id and i.feito is distinct from false
      join public.atendimento_item_valor v on v.atendimento_item_id = i.id
      group by i.atendimento_id
    ),
    avisos as (
      select a.data, a.van_id, count(*)::int as n
      from public.atendimento a
      join public.atendimento_evento ev on ev.atendimento_id = a.id and ev.tipo = 'avisar_carlos' and ev.resultado = 'aplicado'
      where a.empresa_id = v_empresa and a.data >= v_ini and a.data <= v_ref
      group by a.data, a.van_id
    ),
    linhas as (
      select d.motorista_id, d.profissionais, f.id, f.hora_no_local, f.hora_iniciado, f.hora_finalizado, f.hora_entregue,
             f.recado_equipe, f.recado_problema, p.n as pets, p.tosas, iv.min as intervalo, vl.v as valor
      from dia d
      join fin f on f.van_id = d.van_id and f.data = d.data
      left join pets p on p.atendimento_id = f.id
      left join intervalo iv on iv.id = f.id
      left join valor vl on vl.atendimento_id = f.id
    ),
    dias as (
      select d.motorista_id, d.profissionais, count(*)::int as dias, coalesce(sum(av.n), 0)::int as avisos
      from dia d left join avisos av on av.data = d.data and av.van_id = d.van_id
      group by d.motorista_id, d.profissionais
    ),
    soma as (
      select l.motorista_id, l.profissionais,
             count(*)::int as atendimentos,
             coalesce(sum(l.pets), 0)::int as pets,
             avg(l.intervalo) as intervalo,
             avg(extract(epoch from l.hora_iniciado - l.hora_no_local) / 60)
               filter (where l.hora_no_local is not null and l.hora_iniciado is not null) as entregar,
             avg(extract(epoch from l.hora_entregue - l.hora_finalizado) / 60) filter (where l.hora_entregue is not null) as buscar,
             avg(extract(epoch from l.hora_finalizado - l.hora_iniciado) / 60) filter (where l.hora_iniciado is not null) as servico,
             count(*) filter (where l.hora_iniciado is not null)::int as servico_n,
             coalesce(sum(l.tosas), 0)::int as tosas,
             count(*) filter (where nullif(btrim(coalesce(l.recado_equipe, '')), '') is not null)::int as recados,
             count(*) filter (where l.recado_problema)::int as problemas,
             coalesce(sum(l.valor), 0) as faturamento
      from linhas l group by l.motorista_id, l.profissionais
    ),
    nomes as (
      select d.motorista_id, d.profissionais,
             (select pr.nome from public.prestador pr where pr.id = d.motorista_id) as motorista,
             (select string_agg(pr.nome, ' e ' order by pr.nome) from public.prestador pr where pr.id = any (d.profissionais)) as profissional
      from dias d
    )
    select jsonb_agg(jsonb_build_object(
             'motorista_id', d.motorista_id, 'motorista', n.motorista,
             'profissionais', to_jsonb(d.profissionais), 'profissional', n.profissional,
             'dias', d.dias, 'atendimentos', coalesce(s.atendimentos, 0), 'pets', coalesce(s.pets, 0),
             'pets_por_dia', case when d.dias > 0 then round(coalesce(s.pets, 0)::numeric / d.dias, 1) end,
             'intervalo_min', round(s.intervalo, 0),
             'espera_entregar_min', round(s.entregar, 0), 'espera_buscar_min', round(s.buscar, 0),
             'tempo_servico_min', round(s.servico, 0), 'tempo_servico_n', coalesce(s.servico_n, 0),
             'tosas', coalesce(s.tosas, 0), 'recados', coalesce(s.recados, 0), 'problemas', coalesce(s.problemas, 0),
             'avisos', d.avisos,
             'faturamento', coalesce(s.faturamento, 0),
             'faturamento_por_dia', case when d.dias > 0 then round(coalesce(s.faturamento, 0) / d.dias, 2) end)
           order by n.profissional nulls last, n.motorista nulls last)
    from dias d
    join nomes n on n.motorista_id is not distinct from d.motorista_id and n.profissionais = d.profissionais
    left join soma s on s.motorista_id is not distinct from d.motorista_id and s.profissionais = d.profissionais
  ), '[]'::jsonb);
end $$;

revoke execute on function public.relatorio_duplas(date) from public, anon;
grant execute on function public.relatorio_duplas(date) to authenticated;
