-- 0043 · Recebimento na van vira pagamento (T46; fecha a D-042 e a parte "sem comparação" da D-050)
-- - saldo_em_aberto(cliente): só para o celular da van; só o total em aberto (saldo da fatura mais recente
--   do cliente, que já carrega o das anteriores, com os pagamentos ainda não conferidos já descontados); só de
--   cliente que a van atende (atendimento dela de ontem a amanhã); fora disso, nulo. Também nulo quando o
--   saldo ainda não é conhecido (atendimento finalizado de mês anterior sem fatura gerada). Sem nada: 0.
-- - registrar_recebimento: todo recebimento (fatura ou avulso, antes ou depois do fechamento do caixa)
--   cria um pagamento "a conferir" ligado ao movimento (reenvio não duplica: movimento_caixa_id é único),
--   sempre na fatura mais recente do cliente (os pagamentos quitam o mais antigo primeiro, então o saldo
--   fecha igual). Cliente sem fatura nenhuma: cria a do mês do caixa já calculada como gerar_faturas faria
--   (total, sem preço, bloqueio, saldo anterior); se esse mês estiver fechado, a do mês corrente.
--     fatura → compara com o saldo em aberto: igual = aplicado; diferente = 'diferente' + esperado e aviso
--              ao Carlos. Cliente fora da lista da van (no dia do caixa ou hoje) ou saldo ainda não
--              conhecido = 'conferir', sem esperado, e aviso.
--     avulso → a comparação continua a da 0035; quem paga no dia fica com a fatura zerada.
-- - Pega priv.travar_faturas() antes do caixa e antes de tocar em fatura ou pagamento (serializa os
--   recebimentos das vans com a geração e a baixa; aceitável na escala da empresa).
-- PROVISÓRIA (D-062): ver docs/decisoes-pendentes.md.

-- A van atende o cliente: tem atendimento dele (qualquer situação, inclusive cancelado/não atendido:
-- a parada esteve na lista da van) de um dia antes a um dia depois.
create function priv.van_atende(p_van uuid, p_cliente uuid, p_dia date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.atendimento a
                 where a.van_id = p_van and a.cliente_id = p_cliente and a.data between p_dia - 1 and p_dia + 1)
$$;

-- Saldo conhecido: nenhum atendimento finalizado do cliente em mês anterior ao do dia ficou sem fatura.
create function priv.saldo_conhecido(p_cliente uuid, p_dia date) returns boolean
language sql stable set search_path = '' as $$
  select not exists (select 1 from public.atendimento a
                     where a.cliente_id = p_cliente and a.situacao = 'finalizado'
                       and a.data < date_trunc('month', p_dia)::date
                       and not exists (select 1 from public.fatura f where f.cliente_id = a.cliente_id
                                         and f.mes = date_trunc('month', a.data)::date))
$$;

-- Fatura do cliente no mês (mês fechado → mês corrente); cria calculada como gerar_faturas faria.
create function priv.garantir_fatura(p_empresa uuid, p_cliente uuid, p_dia date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ini date := date_trunc('month', p_dia)::date;
  v_fim date;
  v_id  uuid;
begin
  if priv.mes_fechado(p_empresa, v_ini) then
    v_ini := date_trunc('month', priv.hoje())::date;
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  insert into public.fatura (empresa_id, cliente_id, mes, total, saldo_anterior, bloqueada, sem_preco)
  select p_empresa, p_cliente, v_ini,
    coalesce((select sum(v.valor) from public.atendimento a
              join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
              join public.atendimento_item_valor v on v.atendimento_item_id = i.id
              where a.empresa_id = p_empresa and a.cliente_id = p_cliente and a.situacao = 'finalizado'
                and a.data >= v_ini and a.data < v_fim), 0),
    priv.saldo_antes(p_cliente, v_ini),
    exists (select 1 from public.atendimento a
            where a.empresa_id = p_empresa and a.cliente_id = p_cliente
              and a.data >= v_ini and a.data < v_fim and a.situacao in ('agendado', 'em_andamento')),
    (select count(*) from public.atendimento a
     join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
     left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
     where a.empresa_id = p_empresa and a.cliente_id = p_cliente and a.situacao = 'finalizado'
       and a.data >= v_ini and a.data < v_fim and v.valor is null)::int
  on conflict (empresa_id, cliente_id, mes) do nothing;
  select id into v_id from public.fatura where empresa_id = p_empresa and cliente_id = p_cliente and mes = v_ini;
  return v_id;
end $$;

revoke execute on function priv.van_atende(uuid, uuid, date), priv.garantir_fatura(uuid, uuid, date),
  priv.saldo_conhecido(uuid, date)
  from public, anon, authenticated;

-- ---------------------------------------------------------------- para a van
create function public.saldo_em_aberto(p_cliente uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare
  v_van uuid := priv.van_id();
begin
  if v_van is null or p_cliente is null or not priv.van_atende(v_van, p_cliente, priv.hoje())
     or not priv.saldo_conhecido(p_cliente, priv.hoje()) then
    return null;
  end if;
  return coalesce((select priv.saldo_fatura(f.id) from public.fatura f
                   where f.cliente_id = p_cliente and f.empresa_id = priv.empresa_id()
                   order by f.mes desc limit 1), 0);
end $$;

revoke execute on function public.saldo_em_aberto(uuid) from public, anon;
grant execute on function public.saldo_em_aberto(uuid) to authenticated;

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
    v_esperado := priv.saldo_fatura(v_fatura);   -- antes deste pagamento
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
    -- cliente fora da lista da van (no dia do caixa e hoje, a mesma janela de saldo_em_aberto): nada de
    -- saldo para ela; o Carlos confere
    if not (priv.van_atende(v_cx.van_id, p_cliente, v_cx.data) and priv.van_atende(v_cx.van_id, p_cliente, priv.hoje())) then
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (v_cx.empresa_id, 'recebimento_conferir', v_cx.van_id, v_cx.data,
              format('%s recebeu R$ %s de %s em %s como pagamento da fatura, mas o cliente não está na lista da van: confira.',
                     v_van_nome, replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','), v_nome, to_char(v_cx.data, 'DD/MM')));
      return jsonb_build_object('resultado', 'conferir');
    end if;
    -- faturas de mês anterior ainda não geradas: o saldo não é conhecido
    if not priv.saldo_conhecido(p_cliente, priv.hoje()) then
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (v_cx.empresa_id, 'recebimento_conferir', v_cx.van_id, v_cx.data,
              format('%s recebeu R$ %s de %s em %s como pagamento da fatura, antes de a fatura do mês ser gerada: confira.',
                     v_van_nome, replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','), v_nome, to_char(v_cx.data, 'DD/MM')));
      return jsonb_build_object('resultado', 'conferir');
    end if;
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

  -- cliente do plano recebendo como "avulso", ou serviço sem preço: o Carlos confere (a van não vê valor)
  if coalesce(v_sem, false) or v_forma <> 'na_hora' then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_cx.empresa_id, 'recebimento_conferir', v_cx.van_id, v_cx.data,
            format('%s recebeu R$ %s de %s em %s como pagamento do dia: confira (cliente do plano ou serviço sem preço).',
                   v_van_nome, replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','),
                   v_nome, to_char(v_cx.data, 'DD/MM')));
    return jsonb_build_object('resultado', 'conferir');
  end if;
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
