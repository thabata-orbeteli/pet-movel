-- Cancelar atendimento finalizado (Thábata 18/12/2026): o Carlos finalizou por engano, ou o banho não
-- aconteceu, e não havia como desfazer (o "Cancelar" só vale para agendado e o "Não atendido" para em
-- andamento). cancelar_finalizado(atendimento, motivo): só admin, motivo obrigatório.
-- - situação vira cancelado com o motivo; os toques da van ficam (como no "Não atendido"); a hora do
--   Finalizado sai (o banco exige: só finalizado tem essa hora) e fica no histórico de alterações;
-- - a fatura do cliente se recalcula sozinha (gatilhos da 0044: sai do total; enviada fica para reenviar);
-- - as comissões do atendimento saem (automáticas e as definidas à mão); "Reativar" volta para em
--   andamento e, ao finalizar de novo, as comissões são refeitas pela escala;
-- - mês fechado recusa (gatilho atendimento_mes_fechado);
-- - semana de pagamento já paga com comissão deste atendimento: cancela assim mesmo e devolve o aviso
--   (o pago fica congelado; o Carlos desconta no ajuste da próxima semana).

create function public.cancelar_finalizado(p_atendimento uuid, p_motivo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_at      public.atendimento;
  v_pagos   text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo do cancelamento' using errcode = '22023';
  end if;

  -- mesma ordem de travas da finalização e da correção: van e dia, escala, depois o atendimento
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('toque:' || v_at.van_id::text || ':' || v_at.data::text, 0));
  perform priv.travar_escala(v_at.van_id, v_at.data);
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa for update;
  if v_at.situacao = 'cancelado' then
    return null;
  end if;
  if v_at.situacao <> 'finalizado' then
    raise exception 'Só dá para usar em atendimento finalizado (antes disso: "Cancelar" ou "Não atendido")'
      using errcode = '22023';
  end if;

  -- comissão de semana já paga: avisa (o valor pago está congelado e não muda sozinho)
  select string_agg(distinct p.nome, ', ') into v_pagos
  from public.comissao c
  join public.prestador p on p.id = c.prestador_id
  join public.semana_pagamento s on s.prestador_id = c.prestador_id and s.semana = priv.semana_de(v_at.data)
                                 and s.pago_em is not null
  where c.atendimento_id = v_at.id and c.valor > 0;

  delete from public.comissao where atendimento_id = v_at.id;
  update public.atendimento
  set situacao = 'cancelado', hora_finalizado = null, motivo_cancelamento = left(v_motivo, 300),
      comissoes_gravadas_em = null
  where id = v_at.id;

  if v_pagos is not null then
    return format('A semana de %s já foi paga com a comissão deste atendimento (%s). Desconte no ajuste da próxima semana.',
                  to_char(priv.semana_de(v_at.data), 'DD/MM'), v_pagos);
  end if;
  return null;
end $$;

revoke execute on function public.cancelar_finalizado(uuid, text) from public, anon;
grant execute on function public.cancelar_finalizado(uuid, text) to authenticated;
