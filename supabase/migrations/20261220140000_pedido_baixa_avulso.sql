-- Pedido das Pendências sai sozinho quando o Carlos marca o cliente sem usar o "Encaixar" (Tata 20/12:
-- "quero que a baixa aconteça, usando ou não o botão encaixe da aba pendência").
-- Regra: atendimento avulso novo (origem 'manual', não cancelado) dá baixa no pedido aberto MAIS ANTIGO do mesmo
-- cliente feito até o dia do atendimento; o pedido fica "encaixado" apontando para esse atendimento.
-- Fica de fora: agenda fixa (projetado) e o próprio Encaixar (que já dá baixa). Pedidos que já estão abertos hoje
-- não mudam com esta migration; só os próximos avulsos dão baixa.
create function priv.baixa_pedido_avulso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.pedido_encaixe p
  set situacao = 'encaixado', atendimento_id = new.id
  where p.id = (select x.id from public.pedido_encaixe x
                 where x.cliente_id = new.cliente_id and x.empresa_id = new.empresa_id
                   and x.situacao = 'aberto' and x.data_pedido <= new.data
                 order by x.data_pedido, x.created_at
                 limit 1);
  return new;
end $$;
revoke execute on function priv.baixa_pedido_avulso() from public, anon, authenticated;

create trigger atendimento_baixa_pedido after insert on public.atendimento
  for each row when (new.origem = 'manual' and new.situacao <> 'cancelado')
  execute function priv.baixa_pedido_avulso();
