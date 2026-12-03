-- 0069 · Reservas de férias (T70; requisito Financeiro: "Reserva de férias: por prestador, opcional: saldo já
-- guardado, valor mensal e divisão entre as vans em percentuais. O valor mensal é guardado sozinho todo mês e conta
-- no resultado quando é guardado, não quando é usado; o saldo de antes entra só como saldo inicial. A tela mostra o
-- total guardado, as saídas e o botão para usar.")
-- - reserva: uma por prestador (saldo inicial, valor mensal, mês de início, ativa); reserva_van: percentual de cada
--   van (soma 100); reserva_movimento: 'guardado' (um por reserva e mês, com a divisão por van congelada em
--   `vans`, centavos na primeira van em ordem de nome) ou 'usado' (valor, data, observação, quem).
-- - salvar_reserva: cria/edita (divisão que não soma 100 é recusada). garantir_reservas(mes): idempotente, cria o
--   guardado de cada mês aberto, do início das reservas até o mês pedido (preenche os que faltaram); nunca mês
--   futuro; mês fechado não muda. Fechar o mês cria o guardado dele antes (gatilho em mes_financeiro).
--   Editar a reserva não pode deixar o saldo negativo.
--   usar_reserva: recusa valor maior que o saldo e mês fechado. saldo_reserva: inicial + guardados − usados.
-- Só admin, só pelas funções; van e anon não leem nada.
-- PROVISÓRIA (D-098): ver docs/decisoes-pendentes.md.

create table public.reserva (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id   uuid not null references public.prestador(id),
  saldo_inicial  numeric(10,2) not null default 0 check (saldo_inicial >= 0),
  valor_mensal   numeric(10,2) not null check (valor_mensal > 0),
  mes_inicio     date not null check (extract(day from mes_inicio) = 1),
  ativa          boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (empresa_id, prestador_id)
);

create table public.reserva_van (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  reserva_id  uuid not null references public.reserva(id),
  van_id      uuid not null references public.van(id),
  percentual  numeric(5,2) not null check (percentual > 0 and percentual <= 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (reserva_id, van_id)
);

create table public.reserva_movimento (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  reserva_id  uuid not null references public.reserva(id),
  tipo        text not null check (tipo in ('guardado', 'usado')),
  valor       numeric(10,2) not null check (valor > 0),
  mes         date not null check (extract(day from mes) = 1),
  data        date not null,
  vans        jsonb,                     -- guardado: {van_id: valor} congelado (soma = valor)
  observacao  text check (length(observacao) <= 300),
  usuario_id  uuid references public.usuario(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((tipo = 'guardado') = (vans is not null))
);
create unique index reserva_movimento_guardado_uq on public.reserva_movimento (reserva_id, mes) where tipo = 'guardado';
create index reserva_movimento_mes_idx on public.reserva_movimento (empresa_id, mes);

do $$
declare t text;
begin
  foreach t in array array['reserva', 'reserva_van', 'reserva_movimento'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated, anon', t);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('reserva', 'prestador_id', 'prestador'), ('reserva_van', 'reserva_id', 'reserva'), ('reserva_van', 'van_id', 'van'),
    ('reserva_movimento', 'reserva_id', 'reserva'), ('reserva_movimento', 'usuario_id', 'usuario')
  ) x(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;

create function priv.saldo_reserva(p_reserva uuid) returns numeric
language sql stable set search_path = '' as $$
  select r.saldo_inicial
       + coalesce((select sum(case m.tipo when 'guardado' then m.valor else -m.valor end)
                   from public.reserva_movimento m where m.reserva_id = r.id), 0)
  from public.reserva r where r.id = p_reserva
$$;
revoke execute on function priv.saldo_reserva(uuid) from public, anon, authenticated;

create function public.saldo_reserva(p_reserva uuid) returns numeric
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select priv.saldo_reserva(r.id) from public.reserva r where r.id = p_reserva and r.empresa_id = priv.empresa_id());
end $$;

create function public.salvar_reserva(
  p_id uuid, p_prestador uuid, p_saldo_inicial numeric, p_valor_mensal numeric, p_mes_inicio date,
  p_ativa boolean, p_vans uuid[], p_percentuais numeric[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mes     date := date_trunc('month', p_mes_inicio)::date;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  if p_saldo_inicial is null or p_saldo_inicial < 0 or p_saldo_inicial > 1000000 or p_saldo_inicial <> round(p_saldo_inicial, 2)
     or p_valor_mensal is null or p_valor_mensal <= 0 or p_valor_mensal > 100000 or p_valor_mensal <> round(p_valor_mensal, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if v_mes is null or v_mes < date_trunc('month', priv.hoje())::date - interval '24 months'
     or v_mes > date_trunc('month', priv.hoje())::date + interval '12 months' then
    raise exception 'Confira o mês de início' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_vans), 0) = 0 or cardinality(p_vans) <> coalesce(cardinality(p_percentuais), 0)
     or (select count(distinct x) from unnest(p_vans) x) <> cardinality(p_vans)
     or exists (select 1 from unnest(p_vans) x where not exists (select 1 from public.van v where v.id = x and v.empresa_id = v_empresa))
     or exists (select 1 from unnest(p_percentuais) x where x is null or x <= 0 or x > 100 or x <> round(x, 2)) then
    raise exception 'Escolha as vans e o percentual de cada uma' using errcode = '22023';
  end if;
  if (select sum(x) from unnest(p_percentuais) x) <> 100 then
    raise exception 'Os percentuais das vans precisam somar 100%%' using errcode = '22023';
  end if;

  if p_id is null then
    if exists (select 1 from public.reserva where empresa_id = v_empresa and prestador_id = p_prestador) then
      raise exception 'Esta pessoa já tem reserva' using errcode = '22023';
    end if;
    insert into public.reserva (empresa_id, prestador_id, saldo_inicial, valor_mensal, mes_inicio, ativa)
    values (v_empresa, p_prestador, p_saldo_inicial, p_valor_mensal, v_mes, coalesce(p_ativa, true))
    returning id into v_id;
  else
    perform 1 from public.reserva where id = p_id and empresa_id = v_empresa for update;   -- mesma trava do usar
    update public.reserva set saldo_inicial = p_saldo_inicial, valor_mensal = p_valor_mensal, mes_inicio = v_mes,
                              ativa = coalesce(p_ativa, true)
    where id = p_id and empresa_id = v_empresa and prestador_id = p_prestador
    returning id into v_id;
    if v_id is null then
      raise exception 'Reserva não encontrada' using errcode = 'P0002';
    end if;
    if priv.saldo_reserva(v_id) < 0 then
      raise exception 'Com esse saldo inicial a reserva ficaria negativa (já foi usado mais)' using errcode = '22023';
    end if;
    delete from public.reserva_van where reserva_id = v_id;   -- refeita; o log guarda a anterior
  end if;
  insert into public.reserva_van (empresa_id, reserva_id, van_id, percentual)
  select v_empresa, v_id, x.van, x.pct from unnest(p_vans, p_percentuais) x(van, pct);
  return v_id;
end $$;

-- Guardado de um mês (sem checar permissão nem travar: quem chama já fez). Mês fechado: nada.
create function priv.garantir_reservas_mes(p_empresa uuid, p_mes date) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if priv.mes_fechado(p_empresa, p_mes) then
    return 0;
  end if;
  with novos as (
    select r.id, r.valor_mensal from public.reserva r
    where r.empresa_id = p_empresa and r.ativa and r.mes_inicio <= p_mes
      and not exists (select 1 from public.reserva_movimento m where m.reserva_id = r.id and m.tipo = 'guardado' and m.mes = p_mes)
  ),
  partes as (   -- percentual de cada van, truncado; centavos na primeira van em ordem de nome
    select n.id, rv.van_id, trunc(n.valor_mensal * rv.percentual / 100, 2) as parte,
           row_number() over (partition by n.id order by vn.nome, vn.id) as ordem, n.valor_mensal
    from novos n join public.reserva_van rv on rv.reserva_id = n.id join public.van vn on vn.id = rv.van_id
  ),
  vans as (
    select p.id, jsonb_object_agg(p.van_id, case when p.ordem = 1
             then p.parte + p.valor_mensal - (select sum(q.parte) from partes q where q.id = p.id) else p.parte end) as vans
    from partes p group by p.id
  )
  insert into public.reserva_movimento (empresa_id, reserva_id, tipo, valor, mes, data, vans, usuario_id)
  select p_empresa, n.id, 'guardado', n.valor_mensal, p_mes, p_mes, v.vans, auth.uid()
  from novos n join vans v on v.id = n.id
  on conflict (reserva_id, mes) where tipo = 'guardado' do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function priv.garantir_reservas_mes(uuid, date) from public, anon, authenticated;

-- Guardado de cada mês aberto, do início das reservas até p_mes (idempotente; preenche meses que faltaram).
-- Devolve quantos criou. A tela chama com o mês de hoje; o fechamento do mês chama sozinho (gatilho abaixo).
create function public.garantir_reservas(p_mes date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mes     date := date_trunc('month', p_mes)::date;
  v_ini     date;
  v_n       int := 0;
  m         date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_mes is null or v_mes > date_trunc('month', priv.hoje())::date then
    raise exception 'Mês futuro: a reserva é guardada quando o mês chega' using errcode = '22023';
  end if;
  select min(mes_inicio) into v_ini from public.reserva where empresa_id = v_empresa and ativa;
  if v_ini is null or v_ini > v_mes then
    return 0;
  end if;
  for m in select generate_series(v_ini, v_mes, interval '1 month')::date loop
    perform pg_advisory_xact_lock_shared(priv.chave_mes(v_empresa, m));
    v_n := v_n + priv.garantir_reservas_mes(v_empresa, m);
  end loop;
  return v_n;
end $$;

-- Ao fechar o mês, o guardado dele é criado antes (o fechamento já tem a trava exclusiva do mês)
create function priv.reservas_ao_fechar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.situacao = 'fechado' and old.situacao is distinct from 'fechado' then
    perform priv.garantir_reservas_mes(new.empresa_id, new.mes);
  end if;
  return new;
end $$;
revoke execute on function priv.reservas_ao_fechar() from public, anon, authenticated;
create trigger reservas_ao_fechar before update of situacao on public.mes_financeiro
  for each row execute function priv.reservas_ao_fechar();

create function public.usar_reserva(p_reserva uuid, p_valor numeric, p_data date, p_obs text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_saldo   numeric;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_data is null or abs(p_data - priv.hoje()) > 400 then
    raise exception 'Confira a data' using errcode = '22023';
  end if;
  if length(coalesce(p_obs, '')) > 300 then
    raise exception 'Observação longa demais (até 300 letras)' using errcode = '22023';
  end if;
  perform 1 from public.reserva where id = p_reserva and empresa_id = v_empresa for update;
  if not found then
    raise exception 'Reserva não encontrada' using errcode = 'P0002';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, p_data);
  v_saldo := priv.saldo_reserva(p_reserva);
  if p_valor > v_saldo then
    raise exception 'Valor maior que o saldo da reserva (R$ %)', replace(to_char(v_saldo, 'FM999999990.00'), '.', ',')
      using errcode = '22023';
  end if;
  insert into public.reserva_movimento (empresa_id, reserva_id, tipo, valor, mes, data, observacao, usuario_id)
  values (v_empresa, p_reserva, 'usado', p_valor, date_trunc('month', p_data)::date, p_data,
          nullif(btrim(coalesce(p_obs, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.saldo_reserva(uuid),
  public.salvar_reserva(uuid, uuid, numeric, numeric, date, boolean, uuid[], numeric[]),
  public.garantir_reservas(date), public.usar_reserva(uuid, numeric, date, text) from public, anon;
grant execute on function public.saldo_reserva(uuid),
  public.salvar_reserva(uuid, uuid, numeric, numeric, date, boolean, uuid[], numeric[]),
  public.garantir_reservas(date), public.usar_reserva(uuid, numeric, date, text) to authenticated;
