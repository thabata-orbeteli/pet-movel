-- 0033 · "Não atendido" (R31): o admin cancela um atendimento que já começou e não aconteceu
-- (ex.: a van tocou "No local" na parada e o cliente não trouxe o pet). Horas e eventos ficam;
-- o motivo fica no atendimento e na auditoria. Finalizado continua sem cancelar. Também serve para
-- agendado (cancelar com motivo). Reativar um "não atendido" volta para "em andamento".

alter table public.atendimento add column motivo_cancelamento text check (length(motivo_cancelamento) <= 300);

create function public.marcar_nao_atendido(p_atendimento uuid, p_motivo text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_sit public.situacao_atendimento;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  select situacao into v_sit from public.atendimento where id = p_atendimento for update;
  if v_sit is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_sit = 'cancelado' then
    update public.atendimento set motivo_cancelamento = left(v_motivo, 300)
    where id = p_atendimento and motivo_cancelamento is null;
    return;
  end if;
  if v_sit = 'finalizado' then
    raise exception 'Atendimento finalizado não pode ser cancelado' using errcode = '22023';
  end if;
  update public.atendimento set situacao = 'cancelado', motivo_cancelamento = left(v_motivo, 300)
  where id = p_atendimento;
end $$;

-- Reativar: volta para "em andamento" se a van já tinha tocado algo (senão "agendado"); o motivo sai.
create or replace function public.reativar_atendimento(p_atendimento uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_at public.atendimento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if v_at.id is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_at.situacao in ('agendado', 'em_andamento') then
    return;
  end if;
  if v_at.situacao <> 'cancelado' then
    raise exception 'Só dá para reativar um atendimento cancelado' using errcode = '22023';
  end if;
  update public.atendimento set
    situacao = case when coalesce(v_at.hora_no_local, v_at.hora_iniciado, v_at.hora_entregue) is not null
                    then 'em_andamento' else 'agendado' end::public.situacao_atendimento,
    motivo_cancelamento = null
  where id = p_atendimento;
end $$;

revoke execute on function public.marcar_nao_atendido(uuid, text) from public, anon;
grant execute on function public.marcar_nao_atendido(uuid, text) to authenticated;
