-- 0041 · Baixa da fatura (T44). Só admin.
-- - registrar_pagamento(fatura, valor, data, obs): pagamento do Carlos, já conferido; vários por fatura;
--   só na fatura mais recente do cliente (ela já carrega o saldo das anteriores); valor maior que o saldo
--   em aberto é recusado; data futura recusada.
-- - confirmar_pagamento(pagamento): confere o que a van recebeu (T46); estornado não se confirma.
-- - estornar_pagamento(pagamento, motivo): o pagamento fica, com quem, quando e por quê, e deixa de contar.
-- - saldo_fatura(fatura): saldo em aberto da fatura (para as telas do Carlos).
-- - situação calculada (gatilho, nunca digitada): paga a conferir (há pagamento não conferido que vale para
--   ela) → paga (dívida acumulada até o mês coberta pelos pagamentos do cliente, os mais antigos primeiro)
--   → paga parcial (tem pagamento próprio e ainda deve) → enviada → pronta.
-- PROVISÓRIA (D-060): pagamento só na fatura mais recente; fatura sem nada a cobrar fica "paga" (bloqueada
-- fica "pronta"); "paga a conferir" quando um pagamento não conferido chega nela, mesmo que não a cubra toda.
-- As telas filtram "quem deve" pelo saldo, nunca pela situação. Estorno não mexe no caixa da van.

create function priv.calcular_situacao(f public.fatura) returns text
language sql stable set search_path = '' as $$
  with c as (
    select
      coalesce((select sum(x.total) from public.fatura x where x.cliente_id = f.cliente_id and x.mes < f.mes), 0) as antes,
      coalesce((select sum(p.valor) from public.pagamento p join public.fatura x on x.id = p.fatura_id
                where x.cliente_id = f.cliente_id and p.estornado_em is null), 0) as pago,
      coalesce((select sum(p.valor) from public.pagamento p join public.fatura x on x.id = p.fatura_id
                where x.cliente_id = f.cliente_id and p.estornado_em is null and p.conferido_em is not null), 0) as pago_conferido,
      exists (select 1 from public.pagamento p join public.fatura x on x.id = p.fatura_id
              where x.cliente_id = f.cliente_id and x.mes >= f.mes
                and p.estornado_em is null and p.conferido_em is null) as a_conferir
  )
  -- os pagamentos quitam o mais antigo primeiro: a fatura está coberta quando tudo o que o cliente pagou
  -- passa da dívida acumulada até o mês; "chegou nela" quando passa da dívida dos meses anteriores
  select case
    when not f.bloqueada and pago_conferido >= antes + f.total then 'paga'
    when a_conferir and pago > antes then 'paga_conferir'
    when not f.bloqueada and pago >= antes + f.total then 'paga'
    when pago > antes then 'paga_parcial'
    when f.enviada_em is not null then 'enviada'
    else 'pronta'
  end from c
$$;

-- Trava das faturas da empresa (os saldos encadeiam entre meses). Toda função que escreve em fatura ou
-- pagamento (gerar, baixa, recebimento na van, envio) pega esta trava antes de tocar em qualquer linha.
create function priv.travar_faturas() returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('faturas:' || priv.empresa_id()::text, 0))
$$;
revoke execute on function priv.travar_faturas() from public, anon, authenticated;

create function priv.fatura_situacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.situacao := priv.calcular_situacao(new);
  return new;
end $$;
create trigger fatura_situacao before insert or update on public.fatura
for each row execute function priv.fatura_situacao();

-- Pagamento mexido: saldos dos meses seguintes e situação de todas as faturas do cliente
create or replace function priv.pagamento_refaz_saldos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select distinct f.cliente_id, f.mes from public.fatura f
           where f.id in (coalesce(new.fatura_id, old.fatura_id), coalesce(old.fatura_id, new.fatura_id)) loop
    perform priv.refazer_saldos(r.cliente_id, (r.mes + interval '1 month')::date);
    update public.fatura f set situacao = priv.calcular_situacao(f)
    where f.cliente_id = r.cliente_id and f.situacao is distinct from priv.calcular_situacao(f);
  end loop;
  return null;
end $$;

-- situação das faturas que já existem
update public.fatura f set situacao = priv.calcular_situacao(f) where f.situacao is distinct from priv.calcular_situacao(f);

revoke execute on function priv.calcular_situacao(public.fatura), priv.fatura_situacao() from public, anon, authenticated;

-- ---------------------------------------------------------------- funções do Carlos
create function public.saldo_fatura(p_fatura uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select priv.saldo_fatura(f.id) from public.fatura f where f.id = p_fatura and f.empresa_id = priv.empresa_id());
end $$;

create function public.registrar_pagamento(p_fatura uuid, p_valor numeric, p_data date default null, p_obs text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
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
  insert into public.pagamento (empresa_id, fatura_id, valor, data, origem, obs, conferido_em, conferido_por)
  values (v_empresa, v_f.id, p_valor, v_data, 'carlos', nullif(btrim(p_obs), ''), now(), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.confirmar_pagamento(p_pagamento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_p public.pagamento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform priv.travar_faturas();
  select * into v_p from public.pagamento where id = p_pagamento and empresa_id = priv.empresa_id() for update;
  if v_p.id is null then
    raise exception 'Pagamento não encontrado' using errcode = 'P0002';
  end if;
  if v_p.estornado_em is not null then
    raise exception 'Pagamento estornado não se confirma' using errcode = '22023';
  end if;
  if v_p.conferido_em is null then
    update public.pagamento set conferido_em = now(), conferido_por = auth.uid() where id = v_p.id;
  end if;
end $$;

create function public.estornar_pagamento(p_pagamento uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_p      public.pagamento;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo do estorno' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  perform priv.travar_faturas();
  select * into v_p from public.pagamento where id = p_pagamento and empresa_id = priv.empresa_id() for update;
  if v_p.id is null then
    raise exception 'Pagamento não encontrado' using errcode = 'P0002';
  end if;
  if v_p.estornado_em is not null then
    raise exception 'Este pagamento já foi estornado' using errcode = '22023';
  end if;
  update public.pagamento
  set estornado_em = now(), estornado_por = auth.uid(), estorno_motivo = v_motivo
  where id = v_p.id;
end $$;

revoke execute on function
  public.saldo_fatura(uuid), public.registrar_pagamento(uuid, numeric, date, text),
  public.confirmar_pagamento(uuid), public.estornar_pagamento(uuid, text)
  from public, anon;
grant execute on function
  public.saldo_fatura(uuid), public.registrar_pagamento(uuid, numeric, date, text),
  public.confirmar_pagamento(uuid), public.estornar_pagamento(uuid, text)
  to authenticated;
