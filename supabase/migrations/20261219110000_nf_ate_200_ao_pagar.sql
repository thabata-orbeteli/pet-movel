-- Várias NFs também ao pagar e ao editar a despesa (Thábata 19/12: editar despesa em Despesas; antes só dava para apagar).
-- A 0141 aumentou o campo NF para 200 letras (várias NFs separadas por vírgula), mas marcar_conta_paga e
-- definir_pagamento_lancamento ainda recusavam mais de 60. Mesmas funções da 0121, só com o limite em 200.

create or replace function public.marcar_conta_paga(p_id uuid, p_pago_em date, p_forma text, p_nf text default null,
                                         p_valor numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
  v_vans    uuid[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_pago_em is null or abs(p_pago_em - priv.hoje()) > 400 then
    raise exception 'Diga a data do pagamento' using errcode = '22023';
  end if;
  if p_forma is null or p_forma not in ('pix', 'boleto', 'cartao', 'debito', 'dinheiro') then
    raise exception 'Escolha a forma de pagamento' using errcode = '22023';
  end if;
  if length(coalesce(p_nf, '')) > 200 then
    raise exception 'Número da NF longo demais' using errcode = '22023';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null and tipo = 'despesa' for update;
  if v_l.id is null then
    raise exception 'Conta não encontrada ou apagada' using errcode = 'P0002';
  end if;
  -- já paga: mudar a data ou a forma mexe no fluxo de caixa; mês fechado não muda
  if v_l.pago_em is not null then
    perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  end if;
  if p_valor is not null and p_valor <> v_l.valor then
    -- só conta fixa de valor variável corrige o valor ao pagar
    if v_l.conta_fixa_id is null or v_l.parcela_grupo is not null
       or not exists (select 1 from public.conta_fixa cf where cf.id = v_l.conta_fixa_id and cf.valor_varia) then
      raise exception 'Só a conta de valor variável muda o valor ao pagar; para as outras, edite em Despesas'
        using errcode = '22023';
    end if;
    if p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
      raise exception 'Valor inválido' using errcode = '22023';
    end if;
    if v_l.divisao not in ('todas', 'uma', 'duas') then
      raise exception 'Para mudar o valor desta conta, apague e lance de novo em Despesas' using errcode = '22023';
    end if;
    -- o valor conta no resultado do mês de referência: mês fechado não muda
    perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
    select array_agg(van_id) into v_vans from public.lancamento_rateio where lancamento_id = p_id;
    update public.lancamento_financeiro set valor = p_valor where id = p_id;
    delete from public.lancamento_rateio where lancamento_id = p_id;
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, p_id, d.van_id, d.valor from priv.dividir_igual(p_valor, v_vans) d;
  end if;
  -- pagar é livre mesmo em mês fechado (como os pagamentos de clientes)
  update public.lancamento_financeiro
  set pago_em = p_pago_em, forma_pagamento = p_forma, nf = coalesce(nullif(btrim(p_nf), ''), nf)
  where id = p_id;
end $$;

create or replace function public.definir_pagamento_lancamento(p_id uuid, p_vencimento date, p_pago_em date, p_forma text,
                                                    p_fornecedor uuid, p_nf text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_l.id is null then
    raise exception 'Lançamento não encontrado ou apagado' using errcode = 'P0002';
  end if;
  if v_l.tipo <> 'despesa' then
    raise exception 'Vencimento e pagamento são só de despesa' using errcode = '22023';
  end if;
  if (p_vencimento is not null and abs(p_vencimento - v_l.data) > 400)
     or (p_pago_em is not null and abs(p_pago_em - priv.hoje()) > 400) then
    raise exception 'Confira o vencimento e a data do pagamento' using errcode = '22023';
  end if;
  if p_forma is not null and p_forma not in ('pix', 'boleto', 'cartao', 'debito', 'dinheiro') then
    raise exception 'Escolha a forma de pagamento' using errcode = '22023';
  end if;
  if length(coalesce(p_nf, '')) > 200 then
    raise exception 'Número da NF longo demais' using errcode = '22023';
  end if;
  if p_fornecedor is not null and not exists (select 1 from public.fornecedor f where f.id = p_fornecedor
      and f.empresa_id = v_empresa and (f.ativo or f.id is not distinct from v_l.fornecedor_id)) then
    raise exception 'Escolha o fornecedor' using errcode = '22023';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  update public.lancamento_financeiro
  set vencimento = p_vencimento,
      pago_em = case when p_vencimento is null and p_pago_em is null then data else p_pago_em end,
      forma_pagamento = p_forma, fornecedor_id = p_fornecedor, nf = nullif(btrim(p_nf), '')
  where id = p_id;
end $$;
