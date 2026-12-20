-- Tata 20/12: a regra do semanal adiantado vale também para o quinzenal (laranja: semanal ou quinzenal adiantado).
-- Igual a 20261220170000, com frequência semanal ou quinzenal (a coluna adiantou_semanal vale para os dois).
create or replace function priv.adiantar_semanal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_at   public.atendimento;
  v_fixo record;
begin
  select * into v_at from public.atendimento where id = new.atendimento_id;
  if v_at.id is null or v_at.origem = 'projetado' or v_at.situacao = 'cancelado' then
    return new;
  end if;
  for v_fixo in
    select a.id from public.atendimento a
    join public.recorrencia r on r.id = a.recorrencia_id
    where a.empresa_id = v_at.empresa_id and a.cliente_id = v_at.cliente_id and a.id <> v_at.id
      and a.origem = 'projetado' and r.frequencia in ('semanal', 'quinzenal') and a.situacao = 'agendado'
      and a.hora_no_local is null and a.hora_iniciado is null
      and a.data > v_at.data
      and a.data < (date_trunc('week', v_at.data)::date + 6)   -- até o sábado da mesma semana
      and exists (select 1 from public.atendimento_item i where i.atendimento_id = a.id and i.pet_id = new.pet_id)
  loop
    delete from public.atendimento_item i
    where i.atendimento_id = v_fixo.id and i.pet_id = new.pet_id
      and not exists (select 1 from public.atendimento_item_valor v where v.atendimento_item_id = i.id);
    update public.atendimento set adiantou_semanal = true where id = v_at.id and not adiantou_semanal;
    if not exists (select 1 from public.atendimento_item i where i.atendimento_id = v_fixo.id) then
      update public.atendimento
      set situacao = 'cancelado', alterado_manualmente = true,
          motivo_cancelamento = 'Adiantado para ' || to_char(v_at.data, 'DD/MM')
      where id = v_fixo.id;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function priv.adiantar_semanal() from public, anon, authenticated;
