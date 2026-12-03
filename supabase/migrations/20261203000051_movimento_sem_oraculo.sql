-- 0051 · Brecha B3 da T62 (R46): `priv.movimento_repetido` era chamado antes de conferir quem chama, então o
-- celular perdido (sessão apagada), o usuário desativado e o admin descobriam se um id de movimento existia
-- ("Movimento não encontrado" contra "Sem permissão"). Agora confere primeiro a van de quem chama, com a mesma
-- resposta de `priv.caixa_do_toque`. Id de movimento de outra van (da mesma ou de outra empresa) continua
-- "Movimento não encontrado" (ids sorteados no celular; 031 e 035 cobram esse comportamento).

create or replace function priv.movimento_repetido(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_mov public.movimento_caixa;
begin
  if priv.van_id() is null then
    raise exception 'Só o celular da van usa o caixa' using errcode = '42501';
  end if;
  select * into v_mov from public.movimento_caixa where id = p_id;
  if v_mov.id is null then
    return false;
  end if;
  if v_mov.empresa_id = priv.empresa_id()
     and exists (select 1 from public.caixa_van c where c.id = v_mov.caixa_van_id and c.van_id = priv.van_id()) then
    return true;
  end if;
  raise exception 'Movimento não encontrado' using errcode = '22023';
end $$;
revoke execute on function priv.movimento_repetido(uuid) from public, anon, authenticated;
