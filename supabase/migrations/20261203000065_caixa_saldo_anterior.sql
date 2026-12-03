-- 0065 · Caixa nasce com o que sobrou no caixa anterior (R60; resposta da Thábata na D-042, 03/12)
-- "O caixa do dia nasce com o que sobrou no caixa anterior da mesma van; sem caixa anterior, R$ 0."
-- - priv.abrir_caixa_dia(empresa, van, dia, hora): cria o caixa do dia (se ainda não existe) com saldo inicial =
--   o do último caixa anterior da mesma van: fechado → contado + reposição do Carlos; não fechado → o saldo
--   calculado dele (emergência + recebimentos − gastos − vales), com aviso ao Carlos; nenhum → 0.
--   Saldo calculado negativo (erro de lançamento) começa com 0 e o aviso diz o valor.
-- - abrir_caixa: a van não digita mais o saldo inicial; p_saldo_inicial continua na assinatura (ações antigas
--   na fila offline) e é ignorado. priv.caixa_do_toque (caixa que abre sozinho) usa a mesma regra.
-- - Caixa anterior fechado ou corrigido depois que o seguinte nasceu não muda o seguinte. Movimento atrasado (sem
--   sinal) num dia que já tem caixa depois, ou caixa aberto num dia anterior a um caixa que já existe, gera aviso
--   'caixa_seguinte_desatualizado' para o Carlos conferir (um aberto por van e dia).
-- PROVISÓRIA (D-094): ver docs/decisoes-pendentes.md.

-- Caixa de um dia que já tem caixa depois (movimento atrasado, sem sinal): o seguinte nasceu sem contar isso.
-- Um aviso aberto por van e dia; o Carlos confere o saldo dos caixas seguintes.
create function priv.avisar_caixa_seguinte(p_empresa uuid, p_van uuid, p_dia date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_seg date;
begin
  select min(data) into v_seg from public.caixa_van where empresa_id = p_empresa and van_id = p_van and data > p_dia;
  if v_seg is null or exists (select 1 from public.aviso where empresa_id = p_empresa and tipo = 'caixa_seguinte_desatualizado'
                                and van_id = p_van and data = p_dia and resolvido_em is null) then
    return;
  end if;
  insert into public.aviso (empresa_id, tipo, van_id, data, texto)
  values (p_empresa, 'caixa_seguinte_desatualizado', p_van, p_dia,
          format('A %s registrou movimento no caixa de %s depois que o caixa de %s já tinha começado: o saldo inicial de %s não conta esse movimento. Confira.',
                 (select nome from public.van where id = p_van), to_char(p_dia, 'DD/MM'), to_char(v_seg, 'DD/MM'), to_char(v_seg, 'DD/MM')));
end $$;
revoke execute on function priv.avisar_caixa_seguinte(uuid, uuid, date) from public, anon, authenticated;

create function priv.abrir_caixa_dia(p_empresa uuid, p_van uuid, p_dia date, p_hora timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ant   public.caixa_van;
  v_saldo numeric := 0;
  v_aviso text;
  v_id    uuid;
begin
  if exists (select 1 from public.caixa_van where van_id = p_van and data = p_dia) then
    return;
  end if;
  select * into v_ant from public.caixa_van
  where empresa_id = p_empresa and van_id = p_van and data < p_dia
  order by data desc limit 1
  for update;   -- trava o anterior: movimento dele em andamento entra antes de somar
  if v_ant.id is not null then
    if v_ant.fechado_em is not null then
      v_saldo := coalesce(v_ant.saldo_conferido, 0) + coalesce(v_ant.reposicao, 0);
    else
      v_saldo := coalesce(public.saldo_caixa(v_ant.id), 0);
      v_aviso := format('O caixa de %s da %s não foi fechado: o caixa de %s começou com o saldo calculado dele (R$ %s). Confira e feche o caixa de %s.',
                        to_char(v_ant.data, 'DD/MM'), (select nome from public.van where id = p_van), to_char(p_dia, 'DD/MM'),
                        replace(to_char(greatest(v_saldo, 0), 'FM999999990.00'), '.', ','), to_char(v_ant.data, 'DD/MM'));
      if v_saldo < 0 then
        v_aviso := v_aviso || format(' O saldo calculado deu negativo (− R$ %s) e o caixa começou com R$ 0,00.',
                                     replace(to_char(-v_saldo, 'FM999999990.00'), '.', ','));
      end if;
    end if;
  end if;
  insert into public.caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em)
  values (p_empresa, p_van, p_dia, round(greatest(v_saldo, 0), 2), p_hora)
  on conflict (van_id, data) do nothing
  returning id into v_id;
  if v_id is not null and v_aviso is not null then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (p_empresa, 'caixa_anterior_aberto', p_van, p_dia, v_aviso);
  end if;
  if v_id is not null then
    perform priv.avisar_caixa_seguinte(p_empresa, p_van, p_dia);
  end if;
end $$;
revoke execute on function priv.abrir_caixa_dia(uuid, uuid, date, timestamptz) from public, anon, authenticated;

create or replace function public.abrir_caixa(p_saldo_inicial numeric, p_hora_celular timestamptz default now())
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_van  uuid := priv.van_id();
  v_hora timestamptz := least(coalesce(p_hora_celular, now()), now());
  v_dia  date := (v_hora at time zone 'America/Sao_Paulo')::date;
  v_id   uuid;
begin
  if v_van is null then
    raise exception 'Só o celular da van usa o caixa' using errcode = '42501';
  end if;
  -- p_saldo_inicial: ignorado (R60); o saldo vem do caixa anterior
  if v_dia < priv.hoje() - 7 then
    raise exception 'Movimento com mais de 7 dias não é aceito' using errcode = '22023';
  end if;
  perform priv.abrir_caixa_dia(priv.empresa_id(), v_van, v_dia, v_hora);
  select id into v_id from public.caixa_van where van_id = v_van and data = v_dia;
  return v_id;
end $$;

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
  perform priv.abrir_caixa_dia(priv.empresa_id(), v_van, v_dia, p_hora);
  select * into v_cx from public.caixa_van where van_id = v_van and data = v_dia and empresa_id = priv.empresa_id()
  for update;
  if (select count(*) from public.movimento_caixa where caixa_van_id = v_cx.id) >= 200 then
    raise exception 'Muitos movimentos neste caixa; fale com o Carlos' using errcode = '22023';
  end if;
  perform priv.avisar_caixa_seguinte(v_cx.empresa_id, v_van, v_dia);  -- movimento atrasado
  return v_cx;
end $$;
