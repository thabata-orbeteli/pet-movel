-- 0059 · Limites da van em dinheiro e ponto (R54; resposta da Thábata na D-078, 03/12)
-- 1. bater_ponto: a van só marca o ponto do dia (Brasília); outros dias, só o Carlos (corrigir_ponto).
-- 2. registrar_recebimento: teto = o em aberto do cliente que a van pode ver (fatura: saldo_em_aberto;
--    pagamento do dia: serviços finalizados no dia, menos o já recebido); acima, ou sem em aberto visível, recusa
--    e o Carlos lança. Abaixo do esperado continua entrando com o aviso para o Carlos conferir.
-- 3. registrar_vale: até R$ 100 por pessoa no dia (somando os vales do caixa), só no dia, só para quem está
--    na escala da van no dia.
-- Toque guardado sem sinal que chega depois da meia-noite também é recusado (vai para "Não aceitas" na van).
-- PROVISÓRIA (D-088): ver docs/decisoes-pendentes.md.

create or replace function public.bater_ponto(p_id uuid, p_prestador uuid, p_tipo public.tipo_ponto, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_hora    timestamptz;
  v_dia     date;
  v_ponto   public.ponto;
  v_marc    public.ponto_marcacao;
  v_nome    text;
  v_aplica  boolean;
begin
  if v_van is null then
    raise exception 'Só o celular da van marca o ponto' using errcode = '42501';
  end if;
  if p_id is null or p_prestador is null or p_tipo is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());
  v_dia := (v_hora at time zone 'America/Sao_Paulo')::date;

  select nome into v_nome from public.prestador
  where id = p_prestador and empresa_id = v_empresa and ativo and forma_pagamento = 'hora';
  if v_nome is null then
    raise exception 'Esta pessoa não marca ponto' using errcode = '22023';
  end if;

  -- trava o prestador no dia: reenvio simultâneo do mesmo id vira 'repetido'
  perform pg_advisory_xact_lock(hashtextextended('ponto:' || p_prestador::text || ':' || v_dia::text, 0));

  select * into v_marc from public.ponto_marcacao where id = p_id;
  if v_marc.id is not null then
    if v_marc.empresa_id = v_empresa and v_marc.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Marcação não encontrada' using errcode = '22023';
  end if;
  -- R54 (D-078.1): a van só marca o ponto do próprio dia; outros dias, só o Carlos (corrigir_ponto)
  if v_dia <> priv.hoje() then
    raise exception 'A van só marca o ponto de hoje; peça ao Carlos para lançar' using errcode = '22023';
  end if;

  insert into public.ponto (empresa_id, prestador_id, data, van_id)
  values (v_empresa, p_prestador, v_dia, v_van)
  on conflict (prestador_id, data) do nothing;
  select * into v_ponto from public.ponto where prestador_id = p_prestador and data = v_dia for update;

  -- não sobrescreve hora já marcada (o Carlos corrige se precisar)
  v_aplica := case p_tipo when 'entrada' then v_ponto.entrada is null
                          when 'saida_almoco' then v_ponto.saida_almoco is null
                          when 'volta_almoco' then v_ponto.volta_almoco is null
                          else v_ponto.saida is null end;
  if v_aplica then
    begin
      update public.ponto set
        entrada      = case when p_tipo = 'entrada' then v_hora else entrada end,
        saida_almoco = case when p_tipo = 'saida_almoco' then v_hora else saida_almoco end,
        volta_almoco = case when p_tipo = 'volta_almoco' then v_hora else volta_almoco end,
        saida        = case when p_tipo = 'saida' then v_hora else saida end
      where id = v_ponto.id;
    exception when check_violation then
      v_aplica := false;   -- fora de ordem impossível (ex.: saída antes da entrada): fica só registrada
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (v_empresa, 'ponto_conferir', v_van, v_dia,
              format('Ponto de %s em %s: marcação fora de ordem às %s; confira.', v_nome, to_char(v_dia, 'DD/MM'),
                     to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI')));
    end;
  end if;

  insert into public.ponto_marcacao (id, empresa_id, ponto_id, tipo, hora_celular, van_id, usuario_id, aplicada)
  values (p_id, v_empresa, v_ponto.id, p_tipo, p_hora_celular, v_van, auth.uid(), v_aplica);

  -- fora da escala da van no dia: o Carlos é avisado (uma vez por pessoa, van e dia)
  if not exists (select 1 from public.escala where data = v_dia and van_id = v_van and prestador_id = p_prestador)
     and not exists (select 1 from public.aviso where tipo = 'ponto_fora_escala' and van_id = v_van and data = v_dia
                       and texto like '%' || v_nome || '%') then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_empresa, 'ponto_fora_escala', v_van, v_dia,
            format('%s marcou o ponto de %s em %s, mas não está na escala desta van.',
                   (select nome from public.van where id = v_van), v_nome, to_char(v_dia, 'DD/MM')));
  end if;
  return case when v_aplica then 'aplicado' else 'repetido' end;
end $$;

create or replace function public.registrar_recebimento(p_id uuid, p_cliente uuid, p_valor numeric, p_de public.recebimento_de,
                                                        p_hora_celular timestamptz, p_atendimento uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hora     timestamptz := least(p_hora_celular, now());
  v_cx       public.caixa_van;
  v_apos     boolean;
  v_esperado numeric;
  v_sem      boolean;
  v_nome     text;
  v_van_nome text;
  v_forma    public.forma_cobranca;
  v_fatura   uuid;
  v_teto     numeric;
begin
  if p_id is null or p_hora_celular is null or p_de is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if priv.movimento_repetido(p_id) then
    return jsonb_build_object('resultado', 'repetido');
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  -- os saldos das faturas encadeiam: mesma trava da baixa e da geração, antes do caixa
  perform priv.travar_faturas();
  v_cx := priv.caixa_do_toque(v_hora);
  -- reenvio simultâneo do mesmo id que esperou a trava: continua 'repetido' (não pode cair no teto)
  if priv.movimento_repetido(p_id) then
    return jsonb_build_object('resultado', 'repetido');
  end if;
  v_apos := v_cx.fechado_em is not null;
  select nome, forma_cobranca into v_nome, v_forma from public.cliente where id = p_cliente and empresa_id = v_cx.empresa_id;
  if v_nome is null then
    raise exception 'Cliente não encontrado' using errcode = '22023';
  end if;
  if p_atendimento is not null and not exists (
       select 1 from public.atendimento where id = p_atendimento and cliente_id = p_cliente
         and van_id = v_cx.van_id and data = v_cx.data) then
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;
  v_van_nome := (select nome from public.van where id = v_cx.van_id);

  -- R54 (D-078.2): teto = o em aberto que a van pode ver; acima (ou sem em aberto visível), só o Carlos.
  -- Fatura: o mesmo de saldo_em_aberto (cliente da lista da van, saldo conhecido). Pagamento do dia: os
  -- serviços finalizados do cliente pagante na hora nesta van no dia do caixa (caixa de ontem ou de
  -- hoje; atendimento de ontem pago no caixa de hoje fica para o Carlos, D-088), todos com preço, menos o que já foi recebido como pagamento do dia neste caixa.
  -- Nada além disso: a recusa não pode revelar valor que a van não vê.
  if p_de = 'fatura' then
    if priv.van_atende(v_cx.van_id, p_cliente, v_cx.data) and priv.van_atende(v_cx.van_id, p_cliente, priv.hoje())
       and priv.saldo_conhecido(p_cliente, priv.hoje()) then
      v_teto := priv.em_aberto_van(p_cliente, priv.hoje());
    end if;
  elsif v_forma = 'na_hora' and v_cx.data >= priv.hoje() - 1 then
    select case when bool_and(v.valor is not null) then sum(v.valor) end into v_teto
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.cliente_id = p_cliente and a.van_id = v_cx.van_id and a.data = v_cx.data and a.situacao = 'finalizado';
    v_teto := v_teto - (select coalesce(sum(m.valor), 0) from public.movimento_caixa m
                        where m.caixa_van_id = v_cx.id and m.tipo = 'recebimento' and m.recebimento_de = 'avulso'
                          and m.cliente_id = p_cliente);
  end if;
  -- teto nulo = a van não vê valor deste cliente (o mesmo nulo de saldo_em_aberto / valor_a_receber)
  if v_teto is null then
    raise exception 'A van não tem o valor em aberto deste cliente; peça ao Carlos para lançar' using errcode = '22023';
  end if;
  if round(p_valor, 2) > v_teto then
    raise exception 'Valor maior que o em aberto; peça ao Carlos para lançar' using errcode = '22023';
  end if;

  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, cliente_id, recebimento_de,
                                      atendimento_id, hora_celular, usuario_id, apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'recebimento', round(p_valor, 2), p_cliente, p_de, p_atendimento,
          p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then jsonb_build_object('resultado', 'repetido') end;
  end if;

  -- pagamento "a conferir" na fatura mais recente do cliente (sem nenhuma: a do mês do caixa)
  select f.id into v_fatura from public.fatura f
  where f.cliente_id = p_cliente and f.empresa_id = v_cx.empresa_id order by f.mes desc limit 1;
  v_fatura := coalesce(v_fatura, priv.garantir_fatura(v_cx.empresa_id, p_cliente, v_cx.data));
  if p_de = 'fatura' then
    v_esperado := priv.em_aberto_van(p_cliente, priv.hoje());   -- o que saldo_em_aberto mostrou, antes deste pagamento
  end if;
  insert into public.pagamento (empresa_id, fatura_id, valor, data, origem, movimento_caixa_id, obs)
  values (v_cx.empresa_id, v_fatura, round(p_valor, 2), v_cx.data, 'van', p_id,
          format('Recebido pela %s (%s)', v_van_nome, case p_de when 'fatura' then 'fatura' else 'no dia' end))
  on conflict (movimento_caixa_id) do nothing;

  if v_apos then
    -- PROVISÓRIA (D-050): sem comparação; o aviso leva cliente e valor para o Carlos conferir
    perform priv.avisar_apos_fechamento(v_cx, format('um recebimento de %s', v_nome), p_valor, v_hora);
    return jsonb_build_object('resultado', 'apos_fechamento');
  end if;

  if p_de = 'fatura' then
    if round(p_valor, 2) <> v_esperado then
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (v_cx.empresa_id, 'recebimento_diferente', v_cx.van_id, v_cx.data,
              format('%s recebeu a fatura de %s em %s: em aberto R$ %s, recebido R$ %s. Confira o pagamento.',
                     v_van_nome, v_nome, to_char(v_cx.data, 'DD/MM'),
                     replace(to_char(v_esperado, 'FM999999990.00'), '.', ','), replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ',')));
      return jsonb_build_object('resultado', 'diferente', 'esperado', v_esperado);
    end if;
    return jsonb_build_object('resultado', 'aplicado');
  end if;

  -- avulso. esperado: soma dos serviços feitos dos atendimentos finalizados do cliente nesta van e dia
  -- (menos o que já foi recebido antes, no mesmo caixa)
  select coalesce(sum(v.valor), 0), bool_or(v.valor is null) into v_esperado, v_sem
  from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  where a.cliente_id = p_cliente and a.van_id = v_cx.van_id and a.data = v_cx.data and a.situacao = 'finalizado'
    and (p_atendimento is null or a.id = p_atendimento);
  v_esperado := v_esperado - coalesce((select sum(m.valor) from public.movimento_caixa m
                                       where m.caixa_van_id = v_cx.id and m.tipo = 'recebimento' and m.cliente_id = p_cliente
                                         and m.recebimento_de = 'avulso' and m.id <> p_id
                                         and (p_atendimento is null or m.atendimento_id is not distinct from p_atendimento)), 0);
  v_esperado := greatest(v_esperado, 0);

  if round(p_valor, 2) <> v_esperado then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_cx.empresa_id, 'recebimento_diferente', p_atendimento, v_cx.van_id, v_cx.data,
            format('%s recebeu de %s em %s: esperado R$ %s, recebido R$ %s.',
                   v_van_nome, v_nome, to_char(v_cx.data, 'DD/MM'),
                   replace(to_char(v_esperado, 'FM999999990.00'), '.', ','), replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ',')));
    return jsonb_build_object('resultado', 'diferente', 'esperado', v_esperado);
  end if;
  return jsonb_build_object('resultado', 'aplicado');
end $$;

create or replace function public.registrar_vale(p_id uuid, p_prestador uuid, p_valor numeric, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hora timestamptz := least(p_hora_celular, now());
  v_cx   public.caixa_van;
  v_apos boolean;
begin
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if priv.movimento_repetido(p_id) then
    return 'repetido';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  v_cx := priv.caixa_do_toque(v_hora);
  v_apos := v_cx.fechado_em is not null;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_cx.empresa_id and ativo) then
    raise exception 'Pessoa não encontrada' using errcode = '22023';
  end if;
  -- R54 (D-078.3): a van lança vale de até R$ 100, só no dia e só para quem está na escala desta van
  -- no dia; acima disso, o Carlos lança (lancar_vale, sem teto)
  -- até R$ 100 por pessoa no dia, somando os vales já lançados neste caixa (o caixa está travado)
  if round(p_valor, 2) + (select coalesce(sum(m.valor), 0) from public.movimento_caixa m
                          where m.caixa_van_id = v_cx.id and m.tipo = 'vale' and m.prestador_id = p_prestador
                            and m.id <> p_id) > 100 then
    raise exception 'A van lança até R$ 100 de vale por pessoa no dia; acima disso, peça ao Carlos' using errcode = '22023';
  end if;
  if v_cx.data <> priv.hoje() then
    raise exception 'A van só lança vale no dia; peça ao Carlos para lançar' using errcode = '22023';
  end if;
  if not exists (select 1 from public.escala e where e.data = v_cx.data and e.van_id = v_cx.van_id
                   and e.prestador_id = p_prestador) then
    raise exception 'Esta pessoa não está na escala da van hoje; peça ao Carlos para lançar' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular, usuario_id,
                                      apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'vale', round(p_valor, 2), p_prestador, p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  if v_apos then
    perform priv.avisar_apos_fechamento(v_cx, 'um vale', p_valor, v_hora);
    return 'apos_fechamento';
  end if;
  return 'aplicado';
end $$;
