-- Forma do pagamento do cliente na baixa do Carlos (Thábata 16/12): Pix ou Dinheiro, os dois modos de receber.
-- Só a baixa em Pix espera o Pix do extrato para conciliar; dinheiro não aparece na conciliação.
alter table public.pagamento add column forma text check (forma in ('pix', 'dinheiro'));

drop function public.registrar_pagamento(uuid, numeric, date, text);
create function public.registrar_pagamento(p_fatura uuid, p_valor numeric, p_data date default null, p_obs text default null,
                                           p_forma text default 'pix')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_f       public.fatura;
  v_saldo   numeric;
  v_data    date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_forma is null or p_forma not in ('pix', 'dinheiro') then
    raise exception 'Escolha como o cliente pagou: Pix ou Dinheiro' using errcode = '22023';
  end if;
  if v_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode ser no futuro' using errcode = '22023';
  end if;
  if length(btrim(p_obs)) > 300 then
    raise exception 'Observação longa demais (até 300 letras)' using errcode = '22023';
  end if;
  -- mesma trava da geração de faturas (os saldos encadeiam)
  perform priv.travar_faturas();
  select * into v_f from public.fatura where id = p_fatura and empresa_id = v_empresa for update;
  if v_f.id is null then
    raise exception 'Fatura não encontrada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.fatura x where x.cliente_id = v_f.cliente_id and x.mes > v_f.mes) then
    raise exception 'O saldo desta fatura já passou para a fatura de %: dê baixa nela',
      (select to_char(max(x.mes), 'MM/YYYY') from public.fatura x where x.cliente_id = v_f.cliente_id) using errcode = '22023';
  end if;
  if v_data < (v_f.mes - interval '1 month')::date then
    raise exception 'Data do pagamento antiga demais para a fatura de %', to_char(v_f.mes, 'MM/YYYY') using errcode = '22023';
  end if;
  v_saldo := priv.saldo_fatura(v_f.id);
  if v_saldo <= 0 then
    raise exception 'Esta fatura não tem saldo em aberto' using errcode = '22023';
  end if;
  if p_valor > v_saldo then
    raise exception 'Valor maior que o saldo em aberto (R$ %)', replace(to_char(greatest(v_saldo, 0), 'FM999999990.00'), '.', ',') using errcode = '22023';
  end if;
  insert into public.pagamento (empresa_id, fatura_id, valor, data, origem, obs, conferido_em, conferido_por, forma)
  values (v_empresa, v_f.id, p_valor, v_data, 'carlos', nullif(btrim(p_obs), ''), now(), auth.uid(), p_forma)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.registrar_pagamento(uuid, numeric, date, text, text) from public, anon;
grant execute on function public.registrar_pagamento(uuid, numeric, date, text, text) to authenticated;

-- Conciliação: baixa em dinheiro nunca espera Pix do extrato
create or replace function priv.baixas_sem_pix(p_empresa uuid, p_valor numeric, p_data date)
returns table (pagamento_id uuid, cliente_id uuid, data date)
language sql stable set search_path = '' as $$
  select p.id, f.cliente_id, p.data
  from public.pagamento p join public.fatura f on f.id = p.fatura_id
  where p.empresa_id = p_empresa and p.origem = 'carlos' and p.estornado_em is null and p.valor = p_valor
    and p.forma is distinct from 'dinheiro'
    and p.data between p_data - 5 and p_data + 20
    and not exists (select 1 from public.extrato_cliente ec where ec.pagamento_id = p.id)
$$;
