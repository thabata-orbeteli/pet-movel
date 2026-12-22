-- U98 (Tata 22/12) · Motivo ao inativar o pet
-- Ao desmarcar "Pet ativo", o app pede o motivo ("Faleceu", "Não atende mais", "Outro" com texto curto opcional) e
-- grava sozinho a data. Reativar limpa os dois. Pet inativo sai da agenda fixa e dos atendimentos ainda não
-- iniciados a partir de hoje; atendimento que fica sem pet é cancelado. Passado (histórico, faturas) não muda.
-- Pets já inativos ficam sem motivo (sem migração de dados).

alter table public.pet
  add column inativo_motivo text check (inativo_motivo is null or inativo_motivo in ('Faleceu', 'Não atende mais', 'Outro')
                                        or (inativo_motivo like 'Outro: %' and length(inativo_motivo) <= 128)),
  add column inativo_em date;

create or replace function priv.pet_inativo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ativo then
    new.inativo_motivo := null;
    new.inativo_em := null;
  elsif tg_op = 'INSERT' or old.ativo then
    new.inativo_em := coalesce(new.inativo_em, priv.hoje());
  end if;
  return new;
end $$;
revoke all on function priv.pet_inativo() from public;
create trigger trg_pet_inativo before insert or update of ativo, inativo_motivo, inativo_em on public.pet
  for each row execute function priv.pet_inativo();

-- Prévia (p_confirmar = false) e inativação. Devolve quantos agendamentos o pet deixa e quantos são cancelados.
create or replace function public.inativar_pet(p_pet uuid, p_motivo text, p_confirmar boolean default false)
returns table (agendamentos int, cancelados int, agenda_fixa int)
language plpgsql security invoker set search_path = '' as $$
declare
  v_hoje date := priv.hoje();
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_cancelar uuid[];
  v_tirar uuid[];
  v_fixas uuid[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pet where id = p_pet) then
    raise exception 'Pet não encontrado' using errcode = 'P0002';
  end if;

  -- atendimentos ainda não iniciados, de hoje em diante, com o pet (só ele = cancela; com outros = tira o pet)
  select coalesce(array_agg(a.id) filter (where x.so_ele), '{}'), coalesce(array_agg(a.id) filter (where not x.so_ele), '{}')
    into v_cancelar, v_tirar
    from public.atendimento a
   cross join lateral (select not exists (select 1 from public.atendimento_item i2
                                           where i2.atendimento_id = a.id and i2.pet_id <> p_pet) as so_ele) x
   where a.data >= v_hoje and a.situacao = 'agendado'
     and exists (select 1 from public.atendimento_item i where i.atendimento_id = a.id and i.pet_id = p_pet);
  select coalesce(array_agg(distinct ri.recorrencia_id), '{}') into v_fixas
    from public.recorrencia_item ri join public.recorrencia r on r.id = ri.recorrencia_id
   where ri.pet_id = p_pet and (r.vigencia_fim is null or r.vigencia_fim > v_hoje);

  agendamentos := cardinality(v_cancelar) + cardinality(v_tirar);
  cancelados := cardinality(v_cancelar);
  agenda_fixa := cardinality(v_fixas);

  if p_confirmar then
    if v_motivo is null then
      raise exception 'Escolha o motivo' using errcode = '22023';
    end if;
    update public.pet set ativo = false, inativo_motivo = v_motivo where id = p_pet;
    -- atendimento só com ele: cancela (o item fica no histórico do cancelado); com outros pets: tira o pet
    update public.atendimento set situacao = 'cancelado', motivo_cancelamento = 'Pet inativo' where id = any (v_cancelar);
    delete from public.atendimento_item where atendimento_id = any (v_tirar) and pet_id = p_pet;
    -- agenda fixa: tira o pet; posição que fica sem pet termina hoje
    delete from public.recorrencia_item where recorrencia_id = any (v_fixas) and pet_id = p_pet;
    update public.recorrencia r set vigencia_fim = greatest(r.vigencia_inicio, v_hoje)
     where r.id = any (v_fixas)
       and not exists (select 1 from public.recorrencia_item ri where ri.recorrencia_id = r.id);
  end if;
  return next;
end $$;
revoke execute on function public.inativar_pet(uuid, text, boolean) from public, anon;
grant execute on function public.inativar_pet(uuid, text, boolean) to authenticated;
