-- U90 (resto da U82, Tata 21/12): o app aprende com os toques da van.
-- Os tempos já ficam gravados no atendimento (No local / Iniciado / Finalizado) e o turno no ponto; aqui só se lê.
--   * tempo de cada serviço por porte (atendimentos de um pet só; o serviço "principal" é o de maior peso);
--   * deslocamento real: Finalizado de uma parada → No local (ou Iniciado) da próxima, na mesma van e dia;
--   * por van e por dupla da escala: com 20 dias ou mais de dados (toques + ponto), o limite sugerido.
-- Limite sugerido de um dia = carga feita ÷ parte do turno usada (do primeiro No local ao último Finalizado, sobre
-- a primeira entrada à última saída do ponto da equipe). Sugestão = mediana dos dias, para baixo. Nunca muda sozinho:
-- o Carlos aceita por van em Cadastros (van.limite_pets; vazio = o limite da empresa).

alter table public.van add column limite_pets smallint check (limite_pets between 1 and 50);

create or replace function public.tempos_reais(p_dias int default 120) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ate     date := priv.hoje();
  v_de      date := priv.hoje() - greatest(coalesce(p_dias, 120), 1);
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  return (
    with atd as (
      select a.id, a.data, a.van_id, coalesce(a.hora_no_local, a.hora_iniciado) as chegou, a.hora_iniciado, a.hora_finalizado
      from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_de and a.data < v_ate
        and a.hora_iniciado is not null and a.hora_finalizado > a.hora_iniciado
    ),
    pet as (
      select i.atendimento_id, i.pet_id, max(p.porte::text) as porte,
             1 + coalesce(sum(s.peso_capacidade), 0) as carga,
             (array_agg(s.nome order by s.peso_capacidade desc, s.nome))[1] as principal
      from public.atendimento_item i
      join atd on atd.id = i.atendimento_id
      join public.servico s on s.id = i.servico_id
      join public.pet p on p.id = i.pet_id
      where i.feito is distinct from false
      group by i.atendimento_id, i.pet_id
    ),
    carga as (
      select atendimento_id, sum(carga) as carga, count(*) as pets, min(porte) as porte, min(principal) as principal
      from pet group by atendimento_id
    ),
    servico_porte as (
      select c.principal as servico, c.porte, count(*)::int as n,
             round(avg(extract(epoch from (a.hora_finalizado - a.hora_iniciado)) / 60))::int as minutos
      from atd a join carga c on c.atendimento_id = a.id
      where c.pets = 1
      group by c.principal, c.porte
    ),
    trechos as (
      select extract(epoch from (a.chegou - lag(a.hora_finalizado) over (partition by a.data, a.van_id order by a.hora_iniciado))) / 60 as minutos
      from atd a
    ),
    vandia as (
      select a.data, a.van_id, min(a.chegou) as ini, max(a.hora_finalizado) as fim, sum(c.carga) as carga
      from atd a join carga c on c.atendimento_id = a.id
      group by a.data, a.van_id
    ),
    equipe as (
      select e.data, e.van_id,
             string_agg(e.prestador_id::text, ',' order by e.prestador_id) as dupla,
             string_agg(pr.nome, ' + ' order by pr.nome) as nomes,
             min(po.entrada) as entrada, max(po.saida) as saida
      from public.escala e
      join public.prestador pr on pr.id = e.prestador_id
      left join public.ponto po on po.prestador_id = e.prestador_id and po.data = e.data
      where e.empresa_id = v_empresa and e.data >= v_de and e.data < v_ate
      group by e.data, e.van_id
    ),
    dias as (
      select v.data, v.van_id, v.carga, eq.dupla, eq.nomes,
             case when eq.saida > eq.entrada and v.fim > v.ini
                  then least(extract(epoch from (v.fim - v.ini)) / extract(epoch from (eq.saida - eq.entrada)), 1.5) end as uso
      from vandia v left join equipe eq on eq.data = v.data and eq.van_id = v.van_id
      where v.carga > 0
    ),
    validos as (
      select *, carga / greatest(uso, 0.2) as cabe from dias where uso is not null
    ),
    por_van as (
      select vn.id as van_id, vn.nome as van, vn.limite_pets,
             count(d.data)::int as dias,
             round(avg(d.carga), 1) as carga_media,
             round(avg(d.uso) * 100)::int as uso_medio,
             case when count(d.data) >= 20
                  then least(greatest(floor(percentile_cont(0.5) within group (order by d.cabe)), 1), 50)::int end as limite_sugerido
      from public.van vn left join validos d on d.van_id = vn.id
      where vn.empresa_id = v_empresa and vn.ativa
      group by vn.id, vn.nome, vn.limite_pets
    ),
    por_dupla as (
      select d.dupla, min(d.nomes) as nomes, count(*)::int as dias,
             round(avg(d.carga), 1) as carga_media,
             round(avg(d.uso) * 100)::int as uso_medio,
             case when count(*) >= 20
                  then least(greatest(floor(percentile_cont(0.5) within group (order by d.cabe)), 1), 50)::int end as limite_sugerido
      from validos d where d.dupla is not null
      group by d.dupla
    )
    select jsonb_build_object(
      'dias_minimo', 20,
      'servicos', coalesce((select jsonb_agg(to_jsonb(s) order by s.servico, s.porte) from servico_porte s), '[]'),
      'deslocamento', (select jsonb_build_object('n', count(*)::int, 'minutos', round(avg(minutos))::int)
                       from trechos where minutos > 0 and minutos < 180),
      'vans', coalesce((select jsonb_agg(to_jsonb(v) order by v.van) from por_van v), '[]'),
      'duplas', coalesce((select jsonb_agg(to_jsonb(d) order by d.dias desc, d.nomes) from por_dupla d), '[]')
    )
  );
end $$;
revoke execute on function public.tempos_reais(int) from public, anon;
grant execute on function public.tempos_reais(int) to authenticated;
