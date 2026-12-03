-- 0054 · Fatura com serviço sem preço não vai para o cliente (R51, da revisão T64)
-- A página do link mostra "em conferência" sem Pix quando a fatura tem serviço sem preço (0045): mandar a
-- cobrança assim dá ao cliente um link que ele não consegue pagar. "Enviei" passa a recusar, como já recusa a
-- fatura bloqueada; a tela de cobrança põe a fatura nas pendências ("serviço sem preço: preencha o valor").

create or replace function public.marcar_enviada(p_fatura uuid, p_total numeric, p_saldo_anterior numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_f public.fatura;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_total is null or p_saldo_anterior is null or p_total < 0 then
    raise exception 'Diga o total e o saldo anterior enviados' using errcode = '22023';
  end if;
  perform priv.travar_faturas();
  select * into v_f from public.fatura where id = p_fatura and empresa_id = priv.empresa_id() for update;
  if v_f.id is null then
    raise exception 'Fatura não encontrada' using errcode = 'P0002';
  end if;
  if v_f.bloqueada then
    raise exception 'Fatura bloqueada: confira os atendimentos do mês antes de enviar' using errcode = '22023';
  end if;
  if v_f.sem_preco > 0 then
    raise exception 'Fatura com serviço sem preço: preencha o valor antes de enviar' using errcode = '22023';
  end if;
  update public.fatura
  set enviada_em = now(), total_enviado = round(p_total, 2), saldo_anterior_enviado = round(p_saldo_anterior, 2)
  where id = v_f.id;
end $$;

revoke execute on function public.marcar_enviada(uuid, numeric, numeric) from public, anon;
grant execute on function public.marcar_enviada(uuid, numeric, numeric) to authenticated;
