-- 0017 · Planejamento do dia (T13)
-- mover_atendimento: arrastar um card para uma posição de uma van (no mesmo dia), renumerando
-- as listas de origem e de destino numa transação só (ordem 1..n). Reordenar não marca o dia
-- como alterado; trocar de van marca (gatilho da 0016).
-- security invoker: só o admin consegue (RLS).

create function public.mover_atendimento(p_atendimento uuid, p_van uuid, p_posicao int)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_at   public.atendimento;
  v_ids  uuid[];
begin
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.van where id = p_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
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

revoke execute on function public.mover_atendimento(uuid, uuid, int) from public, anon;
grant execute on function public.mover_atendimento(uuid, uuid, int) to authenticated;
