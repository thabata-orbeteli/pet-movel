-- 0009 · Acessos: encerrar as sessões de um login (celular perdido, senha trocada, acesso desativado)
-- Só a Edge Function "acessos" chama, com a chave de serviço, depois de conferir que quem pediu é
-- administrador da mesma empresa. Nem o usuário logado nem o visitante executam.

create function public.encerrar_sessoes(p_usuario uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from auth.sessions where user_id = p_usuario;   -- refresh tokens caem junto (cascade)
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.encerrar_sessoes(uuid) from public, anon, authenticated;
grant execute on function public.encerrar_sessoes(uuid) to service_role;
