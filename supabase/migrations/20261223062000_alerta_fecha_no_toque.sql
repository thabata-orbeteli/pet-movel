-- U119: a van seguiu com o atendimento (Iniciar ou Finalizar depois de "Chamar o cliente") = o pedido se resolveu:
-- fecha sozinho, na van, na Agenda e em "Para fazer hoje" do Painel.
create function priv.alerta_fecha_no_toque() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.alerta_em is not null and new.alerta_respondido_em is null
     and greatest(new.hora_no_local, new.hora_iniciado, new.hora_finalizado, new.hora_entregue) > new.alerta_em then
    new.alerta_respondido_em := now();
  end if;
  return new;
end $$;
revoke execute on function priv.alerta_fecha_no_toque() from public, anon, authenticated;
create trigger atendimento_alerta_toque
  before update of hora_no_local, hora_iniciado, hora_finalizado, hora_entregue on public.atendimento
  for each row execute function priv.alerta_fecha_no_toque();
