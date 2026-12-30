-- "Cancelar e alterar a quinzena" (Agenda): a posição nova começava na data cancelada, não na nova. A ficha mostrava o início
-- errado e, com a data nova 2 semanas ou mais à frente, a projeção seguinte recriava um banho antes dela.
-- Agora a posição começa na data nova, como na ficha (mudar_proximo_banho).
create or replace function public.mudar_quinzena(p_atendimento uuid, p_data date, p_van uuid default null, p_posicao int default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_at    public.atendimento;
  v_rec   public.recorrencia;
  v_desde date;
  v_nova  uuid;
  v_novo  uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_at.situacao <> 'agendado' then
    raise exception 'Só dá para mudar um atendimento que ainda não começou' using errcode = '22023';
  end if;
  select * into v_rec from public.recorrencia where id = v_at.recorrencia_id;
  if not found or v_rec.frequencia <> 'quinzenal' then
    raise exception 'Este atendimento não é quinzenal' using errcode = '22023';
  end if;
  if p_data is null or extract(isodow from p_data) = 7 then
    raise exception 'Escolha um dia de segunda a sábado' using errcode = '22023';
  end if;
  if p_data < priv.hoje() or p_data = v_at.data then
    raise exception 'Escolha um dia novo, de hoje em diante' using errcode = '22023';
  end if;
  if p_van is not null and not exists (select 1 from public.van where id = p_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;
  if exists (select 1 from public.atendimento where cliente_id = v_at.cliente_id and data = p_data
              and situacao <> 'cancelado' and recorrencia_id is distinct from v_rec.id) then
    raise exception 'O cliente já tem atendimento nesse dia' using errcode = '22023';
  end if;

  -- a data clicada e, dela (ou da nova, se vier antes) em diante, as já mexidas que não são da quinzena nova: saem.
  -- Sem data_projetada quando ela seria um dia da quinzena nova, para esse dia nascer
  update public.atendimento a
     set situacao = 'cancelado', motivo_cancelamento = 'Mudou a quinzena para ' || to_char(p_data, 'DD/MM'),
         data_projetada = case when a.data_projetada < p_data or (a.data_projetada - p_data) % 14 <> 0 then a.data_projetada end
   where a.id = v_at.id
      or (a.recorrencia_id = v_rec.id and a.data >= greatest(priv.hoje(), least(p_data, v_at.data))
          and a.origem = 'projetado' and a.situacao = 'agendado' and a.hora_no_local is null and a.hora_iniciado is null
          and (a.alterado_manualmente or exists (select 1 from public.atendimento_evento e where e.atendimento_id = a.id))
          and (a.data < p_data
               or ((a.data - p_data) % 14 <> 0
                   and (a.data_projetada is null or a.data_projetada < p_data or (a.data_projetada - p_data) % 14 <> 0))));
  -- reagendada para um dia que agora é da quinzena: passa a ser o dia dela
  update public.atendimento a set data_projetada = a.data
   where a.recorrencia_id = v_rec.id and a.data >= greatest(priv.hoje(), p_data) and (a.data - p_data) % 14 = 0
     and a.origem = 'projetado' and a.situacao = 'agendado' and a.data_projetada <> a.data
     and not exists (select 1 from public.atendimento b where b.recorrencia_id = v_rec.id and b.data_projetada = a.data);

  -- adiantar para antes do início da posição (ex.: mudou a quinzena e mudou de ideia): ela passa a começar na data nova
  update public.recorrencia set vigencia_inicio = p_data where id = v_rec.id and vigencia_inicio > p_data returning * into v_rec;
  if not found then
    select * into v_rec from public.recorrencia where id = v_at.recorrencia_id;
  end if;
  v_desde := greatest(least(p_data, v_at.data, coalesce(v_at.data_projetada, v_at.data)), v_rec.vigencia_inicio);
  v_nova := public.alterar_recorrencia(v_rec.id, v_desde, jsonb_build_object(
    'dia_semana', extract(isodow from p_data)::int, 'data_base', p_data - (extract(isodow from p_data)::int - 1)));
  delete from public.atendimento a
   where a.recorrencia_id = v_nova and a.data_projetada >= v_desde and a.data_projetada < p_data
     and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
     and a.hora_no_local is null and a.hora_iniciado is null;

  update public.recorrencia set vigencia_inicio = p_data where id = v_nova and vigencia_inicio < p_data and (vigencia_fim is null or vigencia_fim > p_data);

  if p_van is not null then
    -- não conta como "alterado": outra mudança de quinzena precisa poder refazer estes dias
    perform set_config('app.projetando', 'sim', true);
    update public.atendimento a set van_id = p_van
     where a.recorrencia_id = v_nova and a.data >= p_data and a.van_id <> p_van
       and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado';
    perform set_config('app.projetando', '', true);
  end if;
  -- mesma posição em todas as datas já montadas: a quinzena nova costuma ter os mesmos vizinhos
  if p_posicao is not null then
    update public.recorrencia set posicao = greatest(p_posicao, 1) where id = v_nova;
    for v_novo in
      select id from public.atendimento
       where recorrencia_id = v_nova and data >= p_data and origem = 'projetado' and not alterado_manualmente and situacao = 'agendado'
       order by data
    loop
      perform public.mover_atendimento(v_novo, (select van_id from public.atendimento where id = v_novo), p_posicao);
    end loop;
  end if;
  return v_nova;
end $$;
revoke execute on function public.mudar_quinzena(uuid, date, uuid, int) from public, anon;
grant execute on function public.mudar_quinzena(uuid, date, uuid, int) to authenticated;

notify pgrst, 'reload schema';
