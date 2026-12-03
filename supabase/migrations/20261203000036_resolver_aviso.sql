-- 0036 · Resolver aviso (R38): a etiqueta "conferir" do atendimento (conflito_conferir, ligada em 0025/0027/0029)
-- agora sai.
-- - resolver_aviso(aviso): o admin marca o aviso como visto; se não sobrar aviso aberto do mesmo
--   atendimento, desliga conflito_conferir. O sino usa esta função.
-- - conferir_atendimento(atendimento): botão "Conferido" do card; marca vistos todos os avisos abertos
--   do atendimento e desliga a etiqueta.

create function public.resolver_aviso(p_aviso uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_at uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where id = p_aviso and resolvido_em is null
  returning atendimento_id into v_at;
  if not found then
    select atendimento_id into v_at from public.aviso where id = p_aviso;
    if not found then
      raise exception 'Aviso não encontrado' using errcode = 'P0002';
    end if;
  end if;
  if v_at is not null then
    perform 1 from public.atendimento where id = v_at for update;   -- junto com um conflito que chega agora
    if not exists (select 1 from public.aviso where atendimento_id = v_at and resolvido_em is null) then
      update public.atendimento set conflito_conferir = false where id = v_at and conflito_conferir;
    end if;
  end if;
end $$;

create function public.conferir_atendimento(p_atendimento uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform 1 from public.atendimento where id = p_atendimento for update;
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where atendimento_id = p_atendimento and resolvido_em is null;
  update public.atendimento set conflito_conferir = false where id = p_atendimento and conflito_conferir;
end $$;

revoke execute on function public.resolver_aviso(uuid), public.conferir_atendimento(uuid) from public, anon;
grant execute on function public.resolver_aviso(uuid), public.conferir_atendimento(uuid) to authenticated;
