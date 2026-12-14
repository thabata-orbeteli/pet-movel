-- 0180 · U63 · Mensal sem dia fixo pelo mês do calendário (Thábata 14/12: "tira a limitação de um mês exato, mas deixa o mês seguinte"; D-194).
-- Antes (0179): a vez era 1 mês exato depois do último atendimento, aparecendo 7 dias antes.
-- Agora: a vez é o MÊS seguinte ao do último atendimento não cancelado. O cliente aparece em "A encaixar" desde o
-- dia 1º desse mês e pode ser encaixado em qualquer dia dele; só fica atrasado quando o mês acaba sem banho.
-- Ex.: último banho em 18/11 → aparece em 01/12; atrasado a partir de 01/01.
-- - mensal_vence = início da vez: maior entre o 1º dia do mês seguinte ao último atendimento, o início e o "pular até".
-- - Encaixar em qualquer dia tira da lista até o mês seguinte ao do encaixe; cancelar o encaixe devolve.
-- - "Pular este mês": volta no 1º dia do mês seguinte ao da vez (ou ao de hoje, se já atrasado).

create or replace function public.mensal_vence(p_mensal uuid) returns date
language sql stable security invoker set search_path = '' as $$
  select greatest(
    m.inicio,
    coalesce(m.pular_ate, m.inicio),
    coalesce((select (date_trunc('month', max(a.data)) + interval '1 month')::date from public.atendimento a
               where a.cliente_id = m.cliente_id and a.situacao <> 'cancelado'), m.inicio))
  from public.cliente_mensal m where m.id = p_mensal
$$;

-- Mensais na vez (a vez já começou). Atrasado = o mês da vez já acabou. Do mais atrasado para o mais novo.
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
    select m.id, m.cliente_id, public.mensal_vence(m.id) as vence,
           (select max(a.data) from public.atendimento a
             where a.cliente_id = m.cliente_id and a.situacao <> 'cancelado') as ultimo
    from public.cliente_mensal m
    join public.cliente c on c.id = m.cliente_id and c.ativo
    where m.ativo
  ) x
  where x.vence <= priv.hoje()
  order by x.vence, x.cliente_id;
end $$;

create or replace function public.pular_mes_mensal(p_mensal uuid) returns date
language plpgsql security invoker set search_path = '' as $$
declare
  m public.cliente_mensal;
  v_nova date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into m from public.cliente_mensal where id = p_mensal for update;
  if not found or not m.ativo then
    raise exception 'Cliente mensal não encontrado' using errcode = 'P0002';
  end if;
  v_nova := (date_trunc('month', greatest(public.mensal_vence(m.id), priv.hoje())) + interval '1 month')::date;
  update public.cliente_mensal set pular_ate = v_nova where id = p_mensal;
  return v_nova;
end $$;
