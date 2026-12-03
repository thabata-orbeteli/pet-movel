-- 0066 · Recebimento sem valor visível entra "a conferir" (R61; resposta da Thábata na D-088, 03/12)
-- No registrar_recebimento da van, o teto (o em aberto que a van vê) só vale quando a van tem o valor.
-- Quando não tem — fatura do mês anterior ainda não gerada, cliente fora da lista da van, cliente do plano como
-- pagamento do dia, serviço sem preço, atendimento de ontem pago hoje (ou de outra van) — o recebimento entra
-- "a conferir", sem teto, com aviso ao Carlos (como antes da R54). A resposta para a van é só
-- {resultado: 'conferir'}: nenhum valor esperado nem em aberto. Com valor visível, acima do em aberto continua
-- recusado. Caixa fechado continua 'apos_fechamento' (sem comparação).
-- Sem oráculo: o pagamento a conferir sem teto fica marcado (pagamento.sem_teto) e, enquanto o Carlos não
-- confere nem estorna, o "em aberto" do cliente fica desconhecido para a van (priv.saldo_conhecido falso:
-- saldo_em_aberto nulo e novo recebimento de fatura também a conferir). Sem isso, a van leria o em aberto
-- antes e depois e descobriria o valor escondido (revisão independente).

alter table public.pagamento add column sem_teto boolean not null default false;
comment on column public.pagamento.sem_teto is 'Recebido pela van sem o valor em aberto visível (R61): esconde o em aberto da van até o Carlos conferir';

create or replace function priv.saldo_conhecido(p_cliente uuid, p_dia date) returns boolean
language sql stable set search_path = '' as $$
  select not exists (select 1 from public.atendimento a
                     where a.cliente_id = p_cliente and a.situacao = 'finalizado'
                       and a.data < date_trunc('month', p_dia)::date
                       and not exists (select 1 from public.fatura f where f.cliente_id = a.cliente_id
                                         and f.mes = date_trunc('month', a.data)::date))
     and not exists (select 1 from public.pagamento p join public.fatura f on f.id = p.fatura_id
                     where f.cliente_id = p_cliente and p.sem_teto and p.conferido_em is null and p.estornado_em is null)
$$;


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
  v_motivo   text;      -- R61: por que a van não tem o valor (o recebimento entra "a conferir")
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
    elsif not (priv.van_atende(v_cx.van_id, p_cliente, v_cx.data) and priv.van_atende(v_cx.van_id, p_cliente, priv.hoje())) then
      v_motivo := 'como pagamento da fatura, mas o cliente não está na lista da van';
    else
      v_motivo := 'como pagamento da fatura, antes de a fatura do mês ser gerada';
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
  -- teto nulo = a van não vê valor deste cliente (o mesmo nulo de saldo_em_aberto / valor_a_receber).
  -- R61 (D-088, Thábata): sem teto, entra "a conferir" com aviso ao Carlos, sem revelar valor nenhum.
  if v_teto is null then
    v_motivo := coalesce(v_motivo, case
      when v_forma <> 'na_hora' then 'como pagamento do dia, mas o cliente é do plano'
      when v_cx.data < priv.hoje() - 1 then 'como pagamento do dia num caixa antigo'
      else 'como pagamento do dia, sem atendimento finalizado com preço do cliente nesta van no dia (serviço sem preço, atendimento de outro dia ou de outra van)' end);
  elsif round(p_valor, 2) > v_teto then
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
  if p_de = 'fatura' and v_motivo is null then
    v_esperado := priv.em_aberto_van(p_cliente, priv.hoje());   -- o que saldo_em_aberto mostrou, antes deste pagamento
  end if;
  insert into public.pagamento (empresa_id, fatura_id, valor, data, origem, movimento_caixa_id, sem_teto, obs)
  values (v_cx.empresa_id, v_fatura, round(p_valor, 2), v_cx.data, 'van', p_id, v_motivo is not null,
          format('Recebido pela %s (%s)', v_van_nome, case p_de when 'fatura' then 'fatura' else 'no dia' end))
  on conflict (movimento_caixa_id) do nothing;

  if v_apos then
    -- PROVISÓRIA (D-050): sem comparação; o aviso leva cliente e valor para o Carlos conferir
    perform priv.avisar_apos_fechamento(v_cx, format('um recebimento de %s', v_nome), p_valor, v_hora);
    return jsonb_build_object('resultado', 'apos_fechamento');
  end if;

  if v_motivo is not null then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_cx.empresa_id, 'recebimento_conferir', v_cx.van_id, v_cx.data,
            format('%s recebeu R$ %s de %s em %s %s: confira.',
                   v_van_nome, replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','), v_nome,
                   to_char(v_cx.data, 'DD/MM'), v_motivo));
    return jsonb_build_object('resultado', 'conferir');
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
