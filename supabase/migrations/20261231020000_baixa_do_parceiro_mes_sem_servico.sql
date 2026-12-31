-- Resto de um mês pago numa fatura de outro mês em que o parceiro não teve nenhum serviço (Tata 31/12, pagamento em partes):
-- também foi para o sócio. Vale desde o primeiro mês em que o parceiro deposita para ele. O depósito à mão segue no mês dele.
create or replace function priv.fatura_do_parceiro(p_fatura uuid, p_automatico boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fatura f
                 join public.cliente_parceiro cp on cp.cliente_id = f.cliente_id
                 join public.retirada_lancamento l on l.parceiro_id = cp.parceiro_id and (l.mes_parceiro is not null) = p_automatico
                  and l.data < (f.mes + interval '1 month')::date and (p_automatico or l.data >= f.mes)
                 where f.id = p_fatura)
$$;
