-- 0031 · Caixa da van (T33)
-- - caixa_van: um por van e dia (saldo inicial = dinheiro de emergência; o Carlos fecha e repõe);
-- - movimento_caixa: gasto (categoria e foto do cupom), recebimento (cliente; avulso ou fatura) e vale
--   (prestador). O id vem do celular: reenvio não duplica (nem simultâneo);
-- - funções da van: abrir_caixa, registrar_gasto, registrar_recebimento, registrar_vale (idempotentes,
--   só a própria van, no dia do toque, até 7 dias atrás; caixa não aberto abre com emergência 0;
--   caixa fechado recusa com 'recusado' e aviso ao Carlos; até 200 movimentos por caixa);
-- - registrar_recebimento de avulso compara com o total dos atendimentos finalizados do cliente no dia
--   (pago no dia) e, se não bater, avisa o Carlos; fatura sem comparação até a etapa 4;
-- - fechar_caixa: só o admin;
-- - bucket "cupons" (privado), pasta <empresa>/<van>/...: a van grava e lê só a própria pasta.
-- A van lê o próprio caixa (ontem a hoje); preços e comissões continuam fora do alcance dela.

create type public.tipo_movimento as enum ('gasto', 'recebimento', 'vale');
create type public.recebimento_de as enum ('avulso', 'fatura');

create table public.caixa_van (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  van_id           uuid not null references public.van(id),
  data             date not null,
  saldo_inicial    numeric(10,2) not null default 0 check (saldo_inicial >= 0),
  aberto_em        timestamptz not null default now(),
  fechado_em       timestamptz,
  fechado_por      uuid references public.usuario(id),
  saldo_calculado  numeric(10,2),                                 -- o que o sistema somou ao fechar
  saldo_conferido  numeric(10,2) check (saldo_conferido >= 0),   -- o que o Carlos contou ao fechar
  reposicao        numeric(10,2) check (reposicao >= 0),         -- quanto repôs da emergência
  observacao       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (van_id, data),
  check ((fechado_em is null) = (fechado_por is null))
);

create table public.movimento_caixa (
  id                 uuid primary key,              -- gerado no celular
  empresa_id         uuid not null default priv.empresa_id() references public.empresa(id),
  caixa_van_id       uuid not null references public.caixa_van(id),
  tipo               public.tipo_movimento not null,
  valor              numeric(10,2) not null check (valor > 0),
  categoria_gasto_id uuid references public.categoria_gasto(id),
  cliente_id         uuid references public.cliente(id),
  recebimento_de     public.recebimento_de,
  atendimento_id     uuid references public.atendimento(id),
  prestador_id       uuid references public.prestador(id),
  foto               text,                          -- caminho no bucket "cupons"
  descricao          text check (length(descricao) <= 300),
  hora_celular       timestamptz not null,
  hora_servidor      timestamptz not null default now(),
  usuario_id         uuid references public.usuario(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((tipo = 'gasto') = (categoria_gasto_id is not null)),
  check ((tipo = 'recebimento') = (cliente_id is not null and recebimento_de is not null)),
  check ((tipo = 'vale') = (prestador_id is not null)),
  check (atendimento_id is null or tipo = 'recebimento'),
  check (foto is null or tipo = 'gasto')
);
create index movimento_caixa_caixa_idx on public.movimento_caixa (caixa_van_id, hora_celular);
create index movimento_caixa_prestador_idx on public.movimento_caixa (prestador_id) where tipo = 'vale';

do $$
declare t text;
begin
  foreach t in array array['caixa_van', 'movimento_caixa'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('caixa_van', 'van_id', 'van'), ('caixa_van', 'fechado_por', 'usuario'),
    ('movimento_caixa', 'caixa_van_id', 'caixa_van'), ('movimento_caixa', 'categoria_gasto_id', 'categoria_gasto'),
    ('movimento_caixa', 'cliente_id', 'cliente'), ('movimento_caixa', 'atendimento_id', 'atendimento'),
    ('movimento_caixa', 'prestador_id', 'prestador'), ('movimento_caixa', 'usuario_id', 'usuario')
  ) x(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;

-- A van lê o próprio caixa de ontem e de hoje (escreve só pelas funções)
create policy van_le on public.caixa_van for select to authenticated
  using (van_id = (select priv.van_id()) and empresa_id = (select priv.empresa_id())
         and data between (select priv.hoje()) - 1 and (select priv.hoje()));
create policy van_le on public.movimento_caixa for select to authenticated
  using (caixa_van_id in (select c.id from public.caixa_van c
                          where c.van_id = (select priv.van_id()) and c.empresa_id = (select priv.empresa_id())
                            and c.data between (select priv.hoje()) - 1 and (select priv.hoje())));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.caixa_van, public.movimento_caixa;
  end if;
end $$;

-- ---------------------------------------------------------------- funções da van

-- Caixa da van de quem chama no dia do toque (travado). Não aberto: abre com emergência 0 (o Carlos
-- confere). Fechado: quem chama recusa o movimento e avisa o Carlos (priv.recusar_movimento).
-- PROVISÓRIA (D-042): abrir sozinho e recusar com aviso, sem perder o registro do que a van fez.
create function priv.caixa_do_toque(p_hora timestamptz) returns public.caixa_van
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
  if v_cx.fechado_em is null
     and (select count(*) from public.movimento_caixa where caixa_van_id = v_cx.id) >= 200 then
    raise exception 'Muitos movimentos neste caixa; fale com o Carlos' using errcode = '22023';
  end if;
  return v_cx;
end $$;
revoke execute on function priv.caixa_do_toque(timestamptz) from public, anon, authenticated;

-- Movimento já gravado com este id: 'repetido' só se for desta van; outro → "não encontrado".
create function priv.movimento_repetido(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_mov public.movimento_caixa;
begin
  select * into v_mov from public.movimento_caixa where id = p_id;
  if v_mov.id is null then
    return false;
  end if;
  if v_mov.empresa_id = priv.empresa_id()
     and exists (select 1 from public.caixa_van c where c.id = v_mov.caixa_van_id and c.van_id = priv.van_id()) then
    return true;
  end if;
  raise exception 'Movimento não encontrado' using errcode = '22023';
end $$;
revoke execute on function priv.movimento_repetido(uuid) from public, anon, authenticated;

-- Caixa já fechado pelo Carlos: o movimento não entra, mas o Carlos fica sabendo (um aviso por movimento).
create function priv.recusar_movimento(p_cx public.caixa_van, p_tipo text, p_valor numeric, p_hora timestamptz)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_texto text := format('%s registrou %s de R$ %s às %s em %s, mas o caixa do dia já estava fechado: confira.',
    (select nome from public.van where id = p_cx.van_id), p_tipo,
    replace(to_char(round(p_valor, 2), 'FM999999990.00'), '.', ','),
    to_char(p_hora at time zone 'America/Sao_Paulo', 'HH24:MI'), to_char(p_cx.data, 'DD/MM'));
begin
  if not exists (select 1 from public.aviso where tipo = 'caixa_fechado' and van_id = p_cx.van_id
                   and data = p_cx.data and texto = v_texto) then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (p_cx.empresa_id, 'caixa_fechado', p_cx.van_id, p_cx.data, v_texto);
  end if;
end $$;
revoke execute on function priv.recusar_movimento(public.caixa_van, text, numeric, timestamptz) from public, anon, authenticated;

-- Abre o caixa do dia com o dinheiro de emergência. Já aberto: devolve o mesmo (não muda o saldo).
create function public.abrir_caixa(p_saldo_inicial numeric, p_hora_celular timestamptz default now())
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
  if p_saldo_inicial is null or p_saldo_inicial < 0 or p_saldo_inicial > 100000 then
    raise exception 'Saldo inicial inválido' using errcode = '22023';
  end if;
  if v_dia < priv.hoje() - 7 then
    raise exception 'Movimento com mais de 7 dias não é aceito' using errcode = '22023';
  end if;
  insert into public.caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em)
  values (priv.empresa_id(), v_van, v_dia, round(p_saldo_inicial, 2), v_hora)
  on conflict (van_id, data) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.caixa_van where van_id = v_van and data = v_dia;
  end if;
  return v_id;
end $$;

create function public.registrar_gasto(p_id uuid, p_valor numeric, p_categoria uuid, p_hora_celular timestamptz,
                                       p_foto text default null, p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hora timestamptz := least(p_hora_celular, now());
  v_cx   public.caixa_van;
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
  if v_cx.fechado_em is not null then
    perform priv.recusar_movimento(v_cx, 'um gasto', p_valor, v_hora);
    return 'recusado';
  end if;
  if not exists (select 1 from public.categoria_gasto where id = p_categoria and empresa_id = v_cx.empresa_id and ativa) then
    raise exception 'Escolha a categoria do gasto' using errcode = '22023';
  end if;
  -- a foto só pode estar na pasta da própria van
  if p_foto is not null and (length(p_foto) > 200 or p_foto !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]+$'
                             or p_foto not like v_cx.empresa_id::text || '/' || v_cx.van_id::text || '/%') then
    raise exception 'Foto do cupom inválida' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, descricao,
                                      hora_celular, usuario_id)
  values (p_id, v_cx.empresa_id, v_cx.id, 'gasto', round(p_valor, 2), p_categoria, p_foto,
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), p_hora_celular, auth.uid())
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  return 'aplicado';
end $$;

-- Recebimento em dinheiro de um cliente. Avulso (paga no dia): compara com o total dos atendimentos
-- finalizados desse cliente na van e no dia; diferente (ou sem valor esperado) → aviso ao Carlos.
-- Devolve {resultado, esperado}: 'esperado' só vem quando é diferente (a van vê a diferença).
create function public.registrar_recebimento(p_id uuid, p_cliente uuid, p_valor numeric, p_de public.recebimento_de,
                                             p_hora_celular timestamptz, p_atendimento uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hora     timestamptz := least(p_hora_celular, now());
  v_cx       public.caixa_van;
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
  if v_cx.fechado_em is not null then
    perform priv.recusar_movimento(v_cx, 'um recebimento', p_valor, v_hora);
    return jsonb_build_object('resultado', 'recusado');
  end if;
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
                                      atendimento_id, hora_celular, usuario_id)
  values (p_id, v_cx.empresa_id, v_cx.id, 'recebimento', round(p_valor, 2), p_cliente, p_de, p_atendimento,
          p_hora_celular, auth.uid())
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then jsonb_build_object('resultado', 'repetido') end;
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

create function public.registrar_vale(p_id uuid, p_prestador uuid, p_valor numeric, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hora timestamptz := least(p_hora_celular, now());
  v_cx   public.caixa_van;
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
  if v_cx.fechado_em is not null then
    perform priv.recusar_movimento(v_cx, 'um vale', p_valor, v_hora);
    return 'recusado';
  end if;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_cx.empresa_id and ativo) then
    raise exception 'Pessoa não encontrada' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular, usuario_id)
  values (p_id, v_cx.empresa_id, v_cx.id, 'vale', round(p_valor, 2), p_prestador, p_hora_celular, auth.uid())
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  return 'aplicado';
end $$;

-- Saldo do caixa: emergência + recebimentos − gastos − vales
create function public.saldo_caixa(p_caixa uuid) returns numeric
language sql stable security invoker set search_path = '' as $$
  select c.saldo_inicial
       + coalesce(sum(case m.tipo when 'recebimento' then m.valor else -m.valor end), 0)
  from public.caixa_van c left join public.movimento_caixa m on m.caixa_van_id = c.id
  where c.id = p_caixa
  group by c.saldo_inicial
$$;

-- O Carlos confere, repõe a emergência e fecha. Só o admin.
create function public.fechar_caixa(p_caixa uuid, p_saldo_conferido numeric, p_reposicao numeric default 0,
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
  update public.caixa_van set
    fechado_em = now(), fechado_por = auth.uid(), saldo_conferido = round(p_saldo_conferido, 2),
    saldo_calculado = public.saldo_caixa(p_caixa),
    reposicao = round(coalesce(p_reposicao, 0), 2), observacao = nullif(btrim(coalesce(p_observacao, '')), '')
  where id = p_caixa and fechado_em is null;
  if not found then
    raise exception 'Caixa não encontrado ou já fechado' using errcode = '22023';
  end if;
end $$;

revoke execute on function
  public.abrir_caixa(numeric, timestamptz),
  public.registrar_gasto(uuid, numeric, uuid, timestamptz, text, text),
  public.registrar_recebimento(uuid, uuid, numeric, public.recebimento_de, timestamptz, uuid),
  public.registrar_vale(uuid, uuid, numeric, timestamptz),
  public.saldo_caixa(uuid),
  public.fechar_caixa(uuid, numeric, numeric, text)
  from public, anon;
grant execute on function
  public.abrir_caixa(numeric, timestamptz),
  public.registrar_gasto(uuid, numeric, uuid, timestamptz, text, text),
  public.registrar_recebimento(uuid, uuid, numeric, public.recebimento_de, timestamptz, uuid),
  public.registrar_vale(uuid, uuid, numeric, timestamptz),
  public.saldo_caixa(uuid),
  public.fechar_caixa(uuid, numeric, numeric, text)
  to authenticated;

-- ---------------------------------------------------------------- fotos dos cupons (Storage)
-- Só existe no Supabase de verdade; no banco de teste local (sem o schema storage) é pulado.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage não disponível: bucket "cupons" não criado (só no Supabase)';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('cupons', 'cupons', false, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
  on conflict (id) do nothing;

  -- pasta: <empresa>/<van>/<arquivo>. A van grava e lê a própria pasta; o admin lê a empresa toda.
  execute $p$
    create policy cupons_van_grava on storage.objects for insert to authenticated
    with check (bucket_id = 'cupons'
                and (storage.foldername(name))[1] = (select priv.empresa_id())::text
                and (storage.foldername(name))[2] = (select priv.van_id())::text)
  $p$;
  execute $p$
    create policy cupons_le on storage.objects for select to authenticated
    using (bucket_id = 'cupons'
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and ((select priv.is_admin()) or (storage.foldername(name))[2] = (select priv.van_id())::text))
  $p$;
end $$;
