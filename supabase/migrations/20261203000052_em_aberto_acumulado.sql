-- 0052 · Em aberto pela dívida acumulada (R49, da revisão T64)
-- Os pagamentos quitam o mês mais antigo primeiro e a baixa só entra na fatura mais recente do cliente. A tela
-- do Carlos somava só os pagamentos da própria fatura: depois de gerado o mês seguinte, novembro pago em dezembro
-- continuava "em aberto" e entrava no "a cobrar". Agora:
-- - priv.em_aberto_fatura(fatura): dívida até o mês da fatura − todos os pagamentos válidos do cliente (a mesma
--   regra da página do link, D-068); na fatura mais recente pode ficar negativo (crédito), nas antigas nunca.
-- - em_aberto_faturas(ids): o em aberto de cada fatura, para as telas (só admin).
-- - resumo_fechamento: "a cobrar" pela mesma regra.
-- - van (saldo_em_aberto e o "esperado" do recebimento de fatura): só os meses já terminados; o mês em
--   andamento ainda não foi cobrado. Crédito do cliente (pagou mais do que deve no total) continua aparecendo.
-- PROVISÓRIA (D-082): ver docs/decisoes-pendentes.md.

create function priv.em_aberto_fatura(p_fatura uuid) returns numeric
language sql stable set search_path = '' as $$
  with f as (select * from public.fatura where id = p_fatura),
  c as (
    select (select coalesce(sum(x.total), 0) from public.fatura x where x.cliente_id = f.cliente_id and x.mes <= f.mes) as divida,
           (select coalesce(sum(p.valor), 0) from public.pagamento p join public.fatura x on x.id = p.fatura_id
             where x.cliente_id = f.cliente_id and p.estornado_em is null) as pago,
           not exists (select 1 from public.fatura x where x.cliente_id = f.cliente_id and x.mes > f.mes) as ultima
    from f
  )
  select case when ultima then divida - pago else greatest(divida - pago, 0) end from c
$$;

-- Em aberto que a van vê: meses terminados antes do mês de p_dia; crédito geral aparece como negativo.
create function priv.em_aberto_van(p_cliente uuid, p_dia date) returns numeric
language sql stable set search_path = '' as $$
  with c as (
    select (select coalesce(sum(x.total), 0) from public.fatura x where x.cliente_id = p_cliente) as divida,
           (select coalesce(sum(x.total), 0) from public.fatura x
             where x.cliente_id = p_cliente and x.mes < date_trunc('month', p_dia)::date) as divida_terminada,
           (select coalesce(sum(p.valor), 0) from public.pagamento p join public.fatura x on x.id = p.fatura_id
             where x.cliente_id = p_cliente and p.estornado_em is null) as pago
  )
  select case when divida - pago < 0 then divida - pago else greatest(divida_terminada - pago, 0) end from c
$$;

revoke execute on function priv.em_aberto_fatura(uuid), priv.em_aberto_van(uuid, date) from public, anon, authenticated;

create function public.em_aberto_faturas(p_faturas uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_faturas), 0) > 5000 then
    raise exception 'Faturas demais de uma vez' using errcode = '22023';
  end if;
  return coalesce((select jsonb_object_agg(f.id, priv.em_aberto_fatura(f.id)) from public.fatura f
                   where f.id = any(p_faturas) and f.empresa_id = priv.empresa_id()), '{}'::jsonb);
end $$;
revoke execute on function public.em_aberto_faturas(uuid[]) from public, anon;
grant execute on function public.em_aberto_faturas(uuid[]) to authenticated;

create or replace function public.resumo_fechamento(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'mes', v_ini,
    'fechado', priv.mes_fechado(v_empresa, v_ini),
    'fechado_em', (select m.fechado_em from public.mes_financeiro m where m.empresa_id = v_empresa and m.mes = v_ini),
    'a_cobrar', coalesce((select sum(greatest(priv.em_aberto_fatura(f.id), 0)) from public.fatura f
                          where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    'faturado', coalesce((select sum(f.total) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    'faturas', (select count(*) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini),
    'por_situacao', coalesce((select jsonb_object_agg(situacao, n) from (
                               select f.situacao, count(*) as n from public.fatura f
                               where f.empresa_id = v_empresa and f.mes = v_ini group by f.situacao) s), '{}'::jsonb),
    -- pendências calculadas na hora (as faturas só mudam quando gerar_faturas roda)
    'bloqueadas', (select count(distinct a.cliente_id) from public.atendimento a
                   where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                     and a.situacao in ('agendado', 'em_andamento')),
    'sem_preco', (select count(*) from public.atendimento a
                  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                    and a.situacao = 'finalizado' and v.valor is null),
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object(
                             'id', a.id, 'data', a.data, 'situacao', a.situacao, 'cliente', c.nome, 'van', v.nome)
                             order by a.data, v.nome, a.ordem)
                           from public.atendimento a
                           join public.cliente c on c.id = a.cliente_id
                           join public.van v on v.id = a.van_id
                           where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                             and a.situacao in ('agendado', 'em_andamento')), '[]'::jsonb)
  );
end $$;

create or replace function public.saldo_em_aberto(p_cliente uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare
  v_van uuid := priv.van_id();
begin
  if v_van is null or p_cliente is null or not priv.van_atende(v_van, p_cliente, priv.hoje())
     or not priv.saldo_conhecido(p_cliente, priv.hoje()) then
    return null;
  end if;
  return priv.em_aberto_van(p_cliente, priv.hoje());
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
