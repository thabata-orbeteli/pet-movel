-- 0028 · Cancelar, reativar e mover pelo banco (T24)
-- - cancelar_atendimento: só agendado (já começou ou finalizado não cancela); cancelado de novo não faz nada;
-- - reativar_atendimento: cancelado volta a agendado; agendado não faz nada;
-- - mover_atendimento: recusa cancelado e finalizado; depois de iniciado só reordena na mesma van.
-- security invoker + checagem de admin: a van não usa nenhuma das três.

create function public.cancelar_atendimento(p_atendimento uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_sit public.situacao_atendimento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select situacao into v_sit from public.atendimento where id = p_atendimento for update;
  if v_sit is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_sit = 'cancelado' then
    return;
  end if;
  if v_sit <> 'agendado' then
    raise exception 'Só dá para cancelar um atendimento que ainda não começou' using errcode = '22023';
  end if;
  update public.atendimento set situacao = 'cancelado' where id = p_atendimento;
end $$;

create function public.reativar_atendimento(p_atendimento uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_sit public.situacao_atendimento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select situacao into v_sit from public.atendimento where id = p_atendimento for update;
  if v_sit is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_sit = 'agendado' then
    return;
  end if;
  if v_sit <> 'cancelado' then
    raise exception 'Só dá para reativar um atendimento cancelado' using errcode = '22023';
  end if;
  update public.atendimento set situacao = 'agendado' where id = p_atendimento;
end $$;

create or replace function public.mover_atendimento(p_atendimento uuid, p_van uuid, p_posicao int)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_at   public.atendimento;
  v_ids  uuid[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.van where id = p_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;
  if v_at.situacao in ('cancelado', 'finalizado') then
    raise exception 'Atendimento cancelado ou finalizado não muda de lugar' using errcode = '22023';
  end if;
  if v_at.van_id <> p_van and (v_at.situacao <> 'agendado' or v_at.hora_no_local is not null
                               or v_at.hora_iniciado is not null) then
    raise exception 'Já começou: não dá para trocar de van' using errcode = '22023';
  end if;

  if v_at.van_id <> p_van then
    update public.atendimento set van_id = p_van where id = p_atendimento;
    -- renumera a lista que ele deixou
    update public.atendimento a set ordem = x.n
    from (select id, row_number() over (order by ordem, id) as n from public.atendimento
           where data = v_at.data and van_id = v_at.van_id) x
    where a.id = x.id and a.ordem is distinct from x.n;
  end if;

  -- lista de destino sem ele, e ele inserido na posição pedida (1 = primeiro)
  select array_agg(id order by ordem, id) into v_ids from public.atendimento
  where data = v_at.data and van_id = p_van and id <> p_atendimento;
  v_ids := coalesce(v_ids, '{}');
  p_posicao := greatest(1, least(coalesce(p_posicao, 1), cardinality(v_ids) + 1));
  v_ids := v_ids[1:p_posicao - 1] || p_atendimento || v_ids[p_posicao:];

  update public.atendimento a set ordem = x.n
  from unnest(v_ids) with ordinality as x(id, n)
  where a.id = x.id and a.ordem is distinct from x.n;
end $$;

revoke execute on function public.cancelar_atendimento(uuid), public.reativar_atendimento(uuid) from public, anon;
grant execute on function public.cancelar_atendimento(uuid), public.reativar_atendimento(uuid) to authenticated;
