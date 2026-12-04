-- 0076 · Relatórios: prestadores (T76, etapa 5)
-- Requisito Relatórios: "Prestadores: dias, pets, pets por dia, intervalo médio entre finalizações, esperas médias
-- e tempo médio de serviço (do 'Iniciado' ao 'Finalizado', só nos atendimentos com os toques, mostrando em quantos
-- havia dado), tosas e recados de problema."
-- relatorio_prestadores(mes), só o Carlos. Sem valor de diária, hora nem comissão na resposta.
-- Pela escala do dia: cada pessoa fica com os atendimentos finalizados da van e dia em que estava na escala
-- (dias até a referência: último dia do mês, ou hoje se o mês não terminou).
-- - dias: dias na escala; pets: pets atendidos (um por pet e atendimento); pets_por_dia = pets ÷ dias.
-- - intervalo_min: média dos minutos entre finalizações seguidas da mesma van e dia.
-- - espera_entregar_min ("No local" → "Iniciado") e espera_buscar_min ("Finalizado" → "Entregue"): médias nos
--   atendimentos com os dois toques.
-- - tempo_servico_min ("Iniciado" → "Finalizado"): só nos atendimentos com "Iniciado"; tempo_servico_n = em
--   quantos havia, de `atendimentos`. Motorista não tem tempo de serviço (nulo).
-- - tosas: serviços de tosa feitos (Tosa da raça, Trimming, Stripping); recados: atendimentos com recado da
--   equipe; problemas: recados marcados como problema.
-- PROVISÓRIA (D-109): ver docs/decisoes-pendentes.md.

create function public.relatorio_prestadores(p_mes date) returns jsonb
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
      select distinct e.prestador_id, e.data, e.van_id, (e.funcao = 'motorista') as motorista
      from public.escala e
      where e.empresa_id = v_empresa and e.data >= v_ini and e.data <= v_ref
    ),
    fin as (
      select a.* from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data <= v_ref
    ),
    intervalo as (   -- minutos desde a finalização anterior da mesma van e dia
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
    linhas as (
      select distinct es.prestador_id, f.id, f.hora_no_local, f.hora_iniciado, f.hora_finalizado, f.hora_entregue,
             f.recado_equipe, f.recado_problema, p.n as pets, p.tosas, iv.min as intervalo
      from esc es
      join fin f on f.van_id = es.van_id and f.data = es.data
      left join pets p on p.atendimento_id = f.id
      left join intervalo iv on iv.id = f.id
    ),
    dias as (select prestador_id, count(distinct data)::int as dias, bool_and(motorista) as motorista from esc group by prestador_id),
    soma as (
      select l.prestador_id,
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
             count(*) filter (where l.recado_problema)::int as problemas
      from linhas l group by l.prestador_id
    )
    select jsonb_agg(jsonb_build_object(
             'prestador_id', pr.id, 'nome', pr.nome, 'funcao', pr.funcao,
             'dias', d.dias, 'atendimentos', coalesce(s.atendimentos, 0), 'pets', coalesce(s.pets, 0),
             'pets_por_dia', case when d.dias > 0 then round(coalesce(s.pets, 0)::numeric / d.dias, 1) end,
             'intervalo_min', round(s.intervalo, 0),
             'espera_entregar_min', round(s.entregar, 0), 'espera_buscar_min', round(s.buscar, 0),
             'tempo_servico_min', case when not d.motorista then round(s.servico, 0) end,
             'tempo_servico_n', case when not d.motorista then coalesce(s.servico_n, 0) end,
             'tosas', coalesce(s.tosas, 0), 'recados', coalesce(s.recados, 0), 'problemas', coalesce(s.problemas, 0))
           order by pr.nome, pr.id)
    from dias d join public.prestador pr on pr.id = d.prestador_id
    left join soma s on s.prestador_id = d.prestador_id
  ), '[]'::jsonb);
end $$;

revoke execute on function public.relatorio_prestadores(date) from public, anon;
grant execute on function public.relatorio_prestadores(date) to authenticated;
