-- "Último atendimento: dd/mm" no card da Agenda (Thábata 19/12/2026, item 2 das dúvidas): para cada cliente do
-- dia, a data do último atendimento finalizado antes do dia. Só admin (a van e o cliente não veem).
create function public.ultimos_atendimentos(p_dia date)
returns table (cliente_id uuid, data date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
    select a.cliente_id, max(a.data)
    from public.atendimento a
    where a.empresa_id = priv.empresa_id() and a.situacao = 'finalizado' and a.data < p_dia
      and a.cliente_id in (select d.cliente_id from public.atendimento d
                           where d.empresa_id = priv.empresa_id() and d.data = p_dia)
    group by a.cliente_id;
end $$;

revoke execute on function public.ultimos_atendimentos(date) from public, anon, authenticated;
grant execute on function public.ultimos_atendimentos(date) to authenticated;
