-- Suprimento em dia que ainda não chegou (Thábata 21/12: o Carlos planeja na véspera).
-- 1. lancar_dinheiro_carlos aceita até 60 dias à frente (o limite é só contra data digitada errada). Gasto,
--    recebimento e vale (lancar_no_caixa) continuam só até hoje.
-- 2. O caixa do dia futuro nasce com o saldo de agora e se refaz sozinho conforme os dias anteriores andam
--    (recalcular_caixas_seguintes). O aviso "o caixa de DD/MM não foi fechado" não sai na véspera, porque o dia ainda
--    está correndo: sai na abertura de verdade, no primeiro uso do caixa quando o dia chega.

create or replace function public.lancar_dinheiro_carlos(p_id uuid, p_van uuid, p_data date, p_valor numeric,
                                              p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mov     public.movimento_caixa;
  v_cx      public.caixa_van;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_van is null or p_data is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_mov from public.movimento_caixa where id = p_id;
  if v_mov.id is not null then
    if v_mov.empresa_id = v_empresa and v_mov.tipo = 'dinheiro_carlos'
       and exists (select 1 from public.caixa_van c where c.id = v_mov.caixa_van_id and c.van_id = p_van and c.data = p_data) then
      return 'repetido';
    end if;
    raise exception 'Movimento não encontrado' using errcode = '22023';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = '22023';
  end if;
  if p_data > priv.hoje() + 60 then
    raise exception 'Dá para lançar suprimento até 60 dias à frente; confira o dia' using errcode = '22023';
  end if;
  perform priv.abrir_caixa_dia(v_empresa, p_van, p_data, now());
  select * into v_cx from public.caixa_van where van_id = p_van and data = p_data and empresa_id = v_empresa for update;
  if v_cx.fechado_em is not null then
    raise exception 'O caixa deste dia já foi fechado; reabra o caixa antes de lançar' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, descricao, hora_celular, usuario_id)
  values (p_id, v_empresa, v_cx.id, 'dinheiro_carlos', round(p_valor, 2),
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), now(), auth.uid())
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  perform priv.avisar_caixa_seguinte(v_empresa, p_van, p_data);   -- dia que já tem caixa depois
  return 'aplicado';
end $$;

create or replace function priv.abrir_caixa_dia(p_empresa uuid, p_van uuid, p_dia date, p_hora timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ant   public.caixa_van;
  v_saldo numeric := 0;
  v_aviso text;
  v_id    uuid;
  v_cedo  boolean := false;
begin
  select id, (aberto_em at time zone 'America/Sao_Paulo')::date < data into v_id, v_cedo
  from public.caixa_van where van_id = p_van and data = p_dia;
  if v_id is not null and (not coalesce(v_cedo, false) or p_dia > priv.hoje()) then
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
  if v_id is not null then   -- criado antes do dia, só com suprimento: esta é a abertura de verdade
    update public.caixa_van set aberto_em = p_hora where id = v_id;
    if v_aviso is not null then
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (p_empresa, 'caixa_anterior_aberto', p_van, p_dia, v_aviso);
    end if;
    return;
  end if;
  insert into public.caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em)
  values (p_empresa, p_van, p_dia, round(greatest(v_saldo, 0), 2), p_hora)
  on conflict (van_id, data) do nothing
  returning id into v_id;
  if v_id is not null and v_aviso is not null and p_dia <= priv.hoje() then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (p_empresa, 'caixa_anterior_aberto', p_van, p_dia, v_aviso);
  end if;
  if v_id is not null then
    perform priv.avisar_caixa_seguinte(p_empresa, p_van, p_dia);
  end if;
end $$;
