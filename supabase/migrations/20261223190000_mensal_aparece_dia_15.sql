-- Tata 23/12: o grupo "Para planejar" do mês que vem passa a aparecer no dia 15 (era dia 20, 20261223180000). O resto não muda.
create or replace function public.mensais_a_encaixar()
returns table (id uuid, cliente_id uuid, ultimo date, vence date, atrasado boolean)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
  select x.id, x.cliente_id, x.ultimo, x.vence,
         priv.hoje() >= (date_trunc('month', x.vence) + interval '1 month')::date
  from (
    select m.id, m.cliente_id, public.mensal_vence(m.id) as vence, public.mensal_ultimo(m.id) as ultimo
    from public.cliente_mensal m
    join public.cliente c on c.id = m.cliente_id and c.ativo
    where m.ativo
  ) x
  where x.vence <= priv.hoje()
     or priv.hoje() >= (date_trunc('month', x.vence) - interval '1 month')::date + 14
  order by x.vence, x.cliente_id;
end $$;

notify pgrst, 'reload schema';
