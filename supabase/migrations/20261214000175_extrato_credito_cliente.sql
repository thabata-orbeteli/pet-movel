-- 0175 · D-169 respondida (Thábata 14/12: "isso, vira crédito").
-- Baixa pelo extrato aceita valor maior que o saldo em aberto (ou fatura já quitada): a sobra vira crédito do
-- cliente (saldo negativo da fatura mais recente, que passa para o mês seguinte como "Crédito de …", como o
-- recebimento da van já fazia). Continua: cliente sem fatura recusa; apagar o extrato do mês mantém os pagamentos;
-- desfazer a baixa estorna. A baixa manual (registrar_pagamento) não muda: continua até o saldo.

-- Pagamento da baixa pelo extrato: as travas de registrar_pagamento, menos o teto do saldo.
create function priv.pagamento_extrato(p_fatura uuid, p_valor numeric, p_data date, p_obs text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_f       public.fatura;
  v_id      uuid;
begin
  if p_valor is null or p_valor <= 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode ser no futuro' using errcode = '22023';
  end if;
  perform priv.travar_faturas();
  select * into v_f from public.fatura where id = p_fatura and empresa_id = v_empresa for update;
  if v_f.id is null then
    raise exception 'Fatura não encontrada' using errcode = 'P0002';
  end if;
  if p_data < (v_f.mes - interval '1 month')::date then
    raise exception 'Data do pagamento antiga demais para a fatura de %', to_char(v_f.mes, 'MM/YYYY') using errcode = '22023';
  end if;
  insert into public.pagamento (empresa_id, fatura_id, valor, data, origem, obs, conferido_em, conferido_por)
  values (v_empresa, v_f.id, p_valor, p_data, 'carlos', nullif(btrim(p_obs), ''), now(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function priv.pagamento_extrato(uuid, numeric, date, text) from public, anon, authenticated;

create or replace function public.baixa_cliente_extrato(p_linha uuid, p_clientes jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  r         jsonb;
  v_cliente uuid;
  v_valor   numeric;
  v_soma    numeric := 0;
  v_fatura  uuid;
  v_pag     uuid;
  v_n       integer := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa for update;
  if v_l.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  if v_l.tipo <> 'cliente' then
    raise exception 'Só entrada de cliente dá baixa na fatura' using errcode = '22023';
  end if;
  if exists (select 1 from public.extrato_cliente where linha_id = p_linha) then
    raise exception 'Esta entrada já deu baixa: desfaça antes de mudar' using errcode = '22023';
  end if;
  if p_clientes is null or jsonb_typeof(p_clientes) <> 'array' or jsonb_array_length(p_clientes) = 0
     or jsonb_array_length(p_clientes) > 50 then
    raise exception 'Escolha o cliente' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_clientes) loop
    begin
      v_cliente := (r ->> 'cliente_id')::uuid;
      v_valor   := (r ->> 'valor')::numeric;
    exception when others then
      raise exception 'Cliente ou valor inválido' using errcode = '22023';
    end;
    if v_cliente is null or not exists (select 1 from public.cliente c where c.id = v_cliente and c.empresa_id = v_empresa) then
      raise exception 'Escolha o cliente' using errcode = '22023';
    end if;
    if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Valor inválido' using errcode = '22023';
    end if;
    v_soma := v_soma + v_valor;
    if v_soma > v_l.valor then
      raise exception 'Os valores passam da entrada do banco (R$ %)', replace(to_char(v_l.valor, 'FM999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
    -- a fatura mais recente do cliente (o saldo das anteriores passa para ela)
    select f.id into v_fatura from public.fatura f
    where f.cliente_id = v_cliente and f.empresa_id = v_empresa order by f.mes desc limit 1;
    if v_fatura is null then
      raise exception 'Cliente sem fatura: %', (select c.nome from public.cliente c where c.id = v_cliente) using errcode = '22023';
    end if;
    v_pag := priv.pagamento_extrato(v_fatura, v_valor, v_l.data_movimento,
                                    'Extrato do banco ' || to_char(v_l.data_movimento, 'DD/MM/YYYY'));
    insert into public.extrato_cliente (empresa_id, linha_id, cliente_id, pagamento_id, valor)
    values (v_empresa, p_linha, v_cliente, v_pag, v_valor);
    v_n := v_n + 1;
  end loop;
  -- lembra o pagador (Pix de uma pessoa para um cliente só)
  if v_n = 1 and (v_l.cpf_cnpj is not null or v_l.nome is not null) then
    insert into public.extrato_regra (empresa_id, pessoa, tipo, cliente_id)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome), 'cliente', v_cliente)
    on conflict (empresa_id, pessoa) do update set tipo = 'cliente', cliente_id = excluded.cliente_id,
      prestador_id = null, fornecedor_id = null;
  end if;
  return v_n;
end $$;
