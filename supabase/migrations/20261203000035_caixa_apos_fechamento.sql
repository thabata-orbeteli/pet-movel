-- 0035 · Movimento depois do fechamento do caixa (R36)
-- Antes (0031) o gasto, recebimento ou vale que chegava com o caixa fechado era recusado e só virava um
-- aviso em texto: o vale nunca seria descontado no sábado e o recebimento nunca viraria baixa.
-- Agora:
-- - o movimento é gravado marcado `apos_fechamento` (fora do saldo conferido) e o Carlos recebe aviso;
--   a van recebe 'apos_fechamento' (recebimento: {resultado: 'apos_fechamento'});
-- - `reabrir_caixa(caixa, motivo)` (só admin) reabre com registro de quem, quando e por quê; os
--   movimentos de depois do fechamento passam a contar no saldo; o Carlos fecha de novo;
-- - o limite de 200 movimentos vale também com o caixa fechado.
-- PROVISÓRIA (D-050): recebimento depois do fechamento não é comparado com o esperado (o Carlos confere).

alter table public.movimento_caixa add column apos_fechamento boolean not null default false;

alter table public.caixa_van
  add column reaberto_em       timestamptz,
  add column reaberto_por      uuid references public.usuario(id),
  add column motivo_reabertura text check (length(motivo_reabertura) <= 300),
  add constraint caixa_van_reaberto_check check ((reaberto_em is null) = (reaberto_por is null));

select priv.fk_empresa('public.caixa_van'::regclass, 'reaberto_por', 'public.usuario'::regclass);

-- Caixa do toque: o limite de movimentos vale aberto ou fechado.
create or replace function priv.caixa_do_toque(p_hora timestamptz) returns public.caixa_van
language plpgsql security definer set search_path = '' as $$
declare
  v_van  uuid := priv.van_id();
  v_dia  date := (p_hora at time zone 'America/Sao_Paulo')::date;
  v_cx   public.caixa_van;
begin
  if v_van is null then
    raise exception 'Só o celular da van usa o caixa' using errcode = '42501';
  end if;
  if v_dia < priv.hoje() - 7 then
    raise exception 'Movimento com mais de 7 dias não é aceito' using errcode = '22023';
  end if;
  insert into public.caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em)
  values (priv.empresa_id(), v_van, v_dia, 0, p_hora)
  on conflict (van_id, data) do nothing;
  select * into v_cx from public.caixa_van where van_id = v_van and data = v_dia and empresa_id = priv.empresa_id()
  for update;
  if (select count(*) from public.movimento_caixa where caixa_van_id = v_cx.id) >= 200 then
    raise exception 'Muitos movimentos neste caixa; fale com o Carlos' using errcode = '22023';
  end if;
  return v_cx;
end $$;
revoke execute on function priv.caixa_do_toque(timestamptz) from public, anon, authenticated;

-- Aviso ao Carlos: movimento guardado depois do fechamento (um por movimento: o id do celular não repete).
create function priv.avisar_apos_fechamento(p_cx public.caixa_van, p_tipo text, p_valor numeric, p_hora timestamptz)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.aviso (empresa_id, tipo, van_id, data, texto)
  values (p_cx.empresa_id, 'caixa_fechado', p_cx.van_id, p_cx.data,
    format('%s registrou %s de R$ %s às %s em %s depois do fechamento do caixa. Ficou guardado fora do saldo conferido: confira e, se precisar, reabra o caixa.',
      (select nome from public.van where id = p_cx.van_id), p_tipo,
      replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','),
      to_char(p_hora at time zone 'America/Sao_Paulo', 'HH24:MI'), to_char(p_cx.data, 'DD/MM')));
end $$;
revoke execute on function priv.avisar_apos_fechamento(public.caixa_van, text, numeric, timestamptz) from public, anon, authenticated;

drop function priv.recusar_movimento(public.caixa_van, text, numeric, timestamptz);

create or replace function public.registrar_gasto(p_id uuid, p_valor numeric, p_categoria uuid, p_hora_celular timestamptz,
                                                  p_foto text default null, p_descricao text default null)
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
  if not exists (select 1 from public.categoria_gasto where id = p_categoria and empresa_id = v_cx.empresa_id and ativa) then
    raise exception 'Escolha a categoria do gasto' using errcode = '22023';
  end if;
  -- a foto só pode estar na pasta da própria van
  if p_foto is not null and (length(p_foto) > 200 or p_foto !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]+$'
                             or p_foto not like v_cx.empresa_id::text || '/' || v_cx.van_id::text || '/%') then
    raise exception 'Foto do cupom inválida' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, descricao,
                                      hora_celular, usuario_id, apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'gasto', round(p_valor, 2), p_categoria, p_foto,
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  if v_apos then
    perform priv.avisar_apos_fechamento(v_cx, 'um gasto', p_valor, v_hora);
    return 'apos_fechamento';
  end if;
  return 'aplicado';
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
  v_forma    public.forma_cobranca;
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

  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, cliente_id, recebimento_de,
                                      atendimento_id, hora_celular, usuario_id, apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'recebimento', round(p_valor, 2), p_cliente, p_de, p_atendimento,
          p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then jsonb_build_object('resultado', 'repetido') end;
  end if;

  if v_apos then
    -- PROVISÓRIA (D-050): sem comparação; o aviso leva cliente e valor para o Carlos conferir
    perform priv.avisar_apos_fechamento(v_cx, format('um recebimento de %s', v_nome), p_valor, v_hora);
    return jsonb_build_object('resultado', 'apos_fechamento');
  end if;

  if p_de = 'fatura' then
    -- PROVISÓRIA (D-042): comparação com o saldo da fatura chega na etapa 4
    return jsonb_build_object('resultado', 'aplicado');
  end if;

  -- esperado: soma dos serviços feitos dos atendimentos finalizados do cliente nesta van e dia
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
                   (select nome from public.van where id = v_cx.van_id), replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','),
                   v_nome, to_char(v_cx.data, 'DD/MM')));
    return jsonb_build_object('resultado', 'conferir');
  end if;
  if round(p_valor, 2) <> v_esperado then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_cx.empresa_id, 'recebimento_diferente', p_atendimento, v_cx.van_id, v_cx.data,
            format('%s recebeu de %s em %s: esperado R$ %s, recebido R$ %s.',
                   (select nome from public.van where id = v_cx.van_id), v_nome, to_char(v_cx.data, 'DD/MM'),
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

-- Saldo do caixa: emergência + recebimentos − gastos − vales (sem os de depois do fechamento)
create or replace function public.saldo_caixa(p_caixa uuid) returns numeric
language sql stable security invoker set search_path = '' as $$
  select c.saldo_inicial
       + coalesce(sum(case m.tipo when 'recebimento' then m.valor else -m.valor end)
                    filter (where not m.apos_fechamento), 0)
  from public.caixa_van c left join public.movimento_caixa m on m.caixa_van_id = c.id
  where c.id = p_caixa
  group by c.saldo_inicial
$$;

-- O Carlos reabre um caixa fechado (com motivo). Os movimentos de depois do fechamento passam a contar;
-- contado, reposição e observação ficam como estavam até o próximo fechamento (que os regrava).
create function public.reabrir_caixa(p_caixa uuid, p_motivo text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_fechado timestamptz;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  select fechado_em into v_fechado from public.caixa_van where id = p_caixa for update;
  if not found then
    raise exception 'Caixa não encontrado' using errcode = 'P0002';
  end if;
  if v_fechado is null then
    raise exception 'O caixa não está fechado' using errcode = '22023';
  end if;
  update public.caixa_van set fechado_em = null, fechado_por = null,
    reaberto_em = now(), reaberto_por = auth.uid(), motivo_reabertura = left(v_motivo, 300)
  where id = p_caixa;
  update public.movimento_caixa set apos_fechamento = false where caixa_van_id = p_caixa and apos_fechamento;
end $$;

revoke execute on function public.reabrir_caixa(uuid, text) from public, anon;
grant execute on function public.reabrir_caixa(uuid, text) to authenticated;

-- fechar_caixa: trava o caixa antes de somar. Antes (0031) o saldo era somado com a foto do início do
-- UPDATE; um movimento em andamento entrava depois, fora do saldo_calculado e sem marca (revisão R36).
create or replace function public.fechar_caixa(p_caixa uuid, p_saldo_conferido numeric, p_reposicao numeric default 0,
                                               p_observacao text default null)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_saldo_conferido is null or p_saldo_conferido < 0 or coalesce(p_reposicao, 0) < 0 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  perform 1 from public.caixa_van where id = p_caixa and fechado_em is null for update;
  if not found then
    raise exception 'Caixa não encontrado ou já fechado' using errcode = '22023';
  end if;
  update public.caixa_van set
    fechado_em = now(), fechado_por = auth.uid(), saldo_conferido = round(p_saldo_conferido, 2),
    saldo_calculado = public.saldo_caixa(p_caixa),
    reposicao = round(coalesce(p_reposicao, 0), 2), observacao = nullif(btrim(coalesce(p_observacao, '')), '')
  where id = p_caixa;
end $$;
