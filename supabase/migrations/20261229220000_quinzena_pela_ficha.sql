-- Tata 29/12: mudar a quinzena pela ficha (Agenda fixa › Mudar) deixava na Agenda o dia já trocado de van, e o cliente
-- ficava nos dois dias. Agora vale a mesma regra do "Cancelar e alterar a quinzena" da Agenda: de hoje em diante, o dia que
-- não é da quinzena nova sai mesmo já mexido (cancelado, com o motivo). O mexido que já cai na quinzena nova fica como está.
-- Só para quinzenal. Dias que já passaram e atendimento em que a van já está no local não mudam.
-- p_mudancas e p_itens: "Outra coisa" muda a quinzena junto com horário, pets etc., numa transação só.
drop function public.mudar_proximo_banho(uuid, date);
create function public.mudar_proximo_banho(p_recorrencia uuid, p_data date, p_mudancas jsonb default '{}', p_itens jsonb default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_velha public.recorrencia;
  v_desde date;
  v_id    uuid;
begin
  select * into v_velha from public.recorrencia where id = p_recorrencia;
  if not found then
    raise exception 'Recorrência não encontrada' using errcode = 'P0002';
  end if;
  if v_velha.frequencia = 'mensal' then
    raise exception 'No mensal, mude a semana do mês e o dia' using errcode = '22023';
  end if;
  if p_data is null or extract(isodow from p_data) = 7 then
    raise exception 'Escolha um dia de segunda a sábado' using errcode = '22023';
  end if;
  v_desde := greatest(priv.agenda_fixa_desde(), v_velha.vigencia_inicio);
  if p_data < v_desde or (v_velha.vigencia_fim is not null and p_data >= v_velha.vigencia_fim) then
    raise exception 'A data está fora do período desta posição' using errcode = '22023';
  end if;

  if v_velha.frequencia = 'quinzenal' then
    -- mexido fora da quinzena nova: sai. Sem data_projetada quando ela seria um dia da quinzena nova, para esse dia nascer
    update public.atendimento a
       set situacao = 'cancelado', motivo_cancelamento = 'Mudou a quinzena para ' || to_char(p_data, 'DD/MM'),
           data_projetada = case when a.data_projetada < p_data or (a.data_projetada - p_data) % 14 <> 0 then a.data_projetada end
     where a.recorrencia_id = p_recorrencia and a.data >= priv.hoje() and a.origem = 'projetado' and a.situacao = 'agendado'
       and a.hora_no_local is null and a.hora_iniciado is null
       and (a.alterado_manualmente or exists (select 1 from public.atendimento_evento e where e.atendimento_id = a.id))
       and (a.data < p_data
            or ((a.data - p_data) % 14 <> 0
                and (a.data_projetada is null or a.data_projetada < p_data or (a.data_projetada - p_data) % 14 <> 0)));
    -- reagendado para um dia que agora é da quinzena: passa a ser o dia dela (senão ficaria preso à posição antiga)
    update public.atendimento a set data_projetada = a.data
     where a.recorrencia_id = p_recorrencia and a.data >= greatest(priv.hoje(), p_data) and (a.data - p_data) % 14 = 0
       and a.origem = 'projetado' and a.situacao = 'agendado' and a.data_projetada <> a.data
       and not exists (select 1 from public.atendimento b where b.recorrencia_id = p_recorrencia and b.data_projetada = a.data);
  end if;

  v_id := public.alterar_recorrencia(p_recorrencia, v_desde,
            coalesce(p_mudancas, '{}') || jsonb_build_object(
              'dia_semana', extract(isodow from p_data)::int, 'data_base', p_data - (extract(isodow from p_data)::int - 1)),
            p_itens);
  -- antes da data nova: nenhum banho que ninguém mexeu
  delete from public.atendimento a
   where a.recorrencia_id = v_id and a.data_projetada >= v_desde and a.data_projetada < p_data
     and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
     and a.hora_no_local is null and a.hora_iniciado is null;
  update public.recorrencia set vigencia_inicio = p_data where id = v_id and vigencia_inicio < p_data;
  return v_id;
end $$;
revoke execute on function public.mudar_proximo_banho(uuid, date, jsonb, jsonb) from public, anon;
grant execute on function public.mudar_proximo_banho(uuid, date, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
