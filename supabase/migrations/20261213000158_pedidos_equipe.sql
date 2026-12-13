-- U47 · Pedidos da equipe (Thábata 13/12): abas "Reposição" (produtos e materiais do banho e tosa) e "Reparos"
-- (o que quebrou ou falta na van). A van registra, edita, apaga (só aberto, só da própria van) e reforça
-- ("Também precisa") pela fila offline, com o id gerado no celular. O Carlos resolve. Pedido novo cai no sino:
-- o aviso tem o mesmo id do pedido (sai junto quando a equipe apaga; resolve junto quando o Carlos resolve).
-- Nenhum valor envolvido.

create table public.pedido_equipe (
  id                   uuid primary key,              -- gerado no celular
  empresa_id           uuid not null default priv.empresa_id() references public.empresa(id),
  van_id               uuid not null references public.van(id),
  aba                  text not null check (aba in ('reposicao', 'reparo')),
  texto                text not null check (length(btrim(texto)) between 1 and 300),
  quem_pediu           uuid not null references public.prestador(id),
  hora_celular         timestamptz not null,
  resolvido_em         timestamptz,
  resolvido_por        uuid references public.usuario(id),
  comentario_resolucao text check (length(comentario_resolucao) <= 300),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check ((resolvido_em is null) = (resolvido_por is null))
);
create index pedido_equipe_van_idx on public.pedido_equipe (van_id, aba, created_at);

create table public.pedido_equipe_reforco (
  id           uuid primary key,                      -- gerado no celular
  empresa_id   uuid not null default priv.empresa_id() references public.empresa(id),
  pedido_id    uuid not null references public.pedido_equipe(id) on delete cascade,
  prestador_id uuid not null references public.prestador(id),
  hora_celular timestamptz not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (pedido_id, prestador_id)
);

do $$
declare t text;
begin
  foreach t in array array['pedido_equipe', 'pedido_equipe_reforco'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;
select priv.fk_empresa('public.pedido_equipe'::regclass, 'van_id', 'public.van'::regclass);
select priv.fk_empresa('public.pedido_equipe'::regclass, 'quem_pediu', 'public.prestador'::regclass);
select priv.fk_empresa('public.pedido_equipe'::regclass, 'resolvido_por', 'public.usuario'::regclass);
select priv.fk_empresa('public.pedido_equipe_reforco'::regclass, 'pedido_id', 'public.pedido_equipe'::regclass);
select priv.fk_empresa('public.pedido_equipe_reforco'::regclass, 'prestador_id', 'public.prestador'::regclass);

-- A van lê os pedidos da própria van (escreve só pelas funções)
create policy van_le on public.pedido_equipe for select to authenticated
  using (van_id = (select priv.van_id()) and empresa_id = (select priv.empresa_id()));
create policy van_le on public.pedido_equipe_reforco for select to authenticated
  using (pedido_id in (select p.id from public.pedido_equipe p
                       where p.van_id = (select priv.van_id()) and p.empresa_id = (select priv.empresa_id())));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.pedido_equipe, public.pedido_equipe_reforco;
  end if;
end $$;

-- ---------------------------------------------------------------- funções da van

-- Pedido aberto da própria van, travado; outra van, outra empresa ou inexistente = "Pedido não encontrado".
create function priv.pedido_da_van(p_pedido uuid) returns public.pedido_equipe
language plpgsql security definer set search_path = '' as $$
declare
  v_ped public.pedido_equipe;
begin
  if priv.van_id() is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_ped from public.pedido_equipe
   where id = p_pedido and empresa_id = priv.empresa_id() and van_id = priv.van_id()
   for update;
  if v_ped.id is null then
    raise exception 'Pedido não encontrado' using errcode = '22023';
  end if;
  return v_ped;
end $$;
revoke execute on function priv.pedido_da_van(uuid) from public, anon, authenticated;

-- Quem pede: prestador ativo da empresa (a tela oferece os da escala de hoje).
create function priv.conferir_quem_pede(p_prestador uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_prestador is null or not exists (select 1 from public.prestador
                                         where id = p_prestador and empresa_id = priv.empresa_id() and ativo) then
    raise exception 'Escolha quem está pedindo' using errcode = '22023';
  end if;
end $$;
revoke execute on function priv.conferir_quem_pede(uuid) from public, anon, authenticated;

create function priv.texto_pedido(p_texto text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(coalesce(p_texto, ''));
begin
  if v = '' then
    raise exception 'Escreva o pedido' using errcode = '22023';
  end if;
  if length(v) > 300 then
    raise exception 'Pedido com mais de 300 letras' using errcode = '22023';
  end if;
  return v;
end $$;
revoke execute on function priv.texto_pedido(text) from public, anon, authenticated;

create function public.registrar_pedido_equipe(p_id uuid, p_aba text, p_texto text, p_quem uuid, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_ped     public.pedido_equipe;
  v_texto   text;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_ped from public.pedido_equipe where id = p_id;
  if v_ped.id is not null then
    if v_ped.empresa_id = v_empresa and v_ped.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Pedido não encontrado' using errcode = '22023';
  end if;
  if p_aba is null or p_aba not in ('reposicao', 'reparo') then
    raise exception 'Escolha Reposição ou Reparos' using errcode = '22023';
  end if;
  v_texto := priv.texto_pedido(p_texto);
  perform priv.conferir_quem_pede(p_quem);

  insert into public.pedido_equipe (id, empresa_id, van_id, aba, texto, quem_pediu, hora_celular)
  values (p_id, v_empresa, v_van, p_aba, v_texto, p_quem, p_hora_celular)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  insert into public.aviso (id, empresa_id, tipo, van_id, data, texto)
  select p_id, v_empresa, 'pedido_equipe', v_van, (least(p_hora_celular, now()) at time zone 'America/Sao_Paulo')::date,
         format('%s · %s: %s (%s)', v.nome, case p_aba when 'reposicao' then 'Reposição' else 'Reparos' end, v_texto, p.nome)
    from public.van v, public.prestador p
   where v.id = v_van and p.id = p_quem
  on conflict (id) do nothing;
  return 'aplicado';
end $$;

create function public.editar_pedido_equipe(p_pedido uuid, p_texto text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ped   public.pedido_equipe := priv.pedido_da_van(p_pedido);
  v_texto text := priv.texto_pedido(p_texto);
begin
  if v_ped.resolvido_em is not null then
    raise exception 'Pedido já resolvido: não muda mais' using errcode = '22023';
  end if;
  update public.pedido_equipe set texto = v_texto where id = v_ped.id and texto is distinct from v_texto;
  return 'aplicado';
end $$;

create function public.apagar_pedido_equipe(p_pedido uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ped public.pedido_equipe;
begin
  if priv.van_id() is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pedido_equipe where id = p_pedido) then
    return 'repetido';   -- reenvio de um apagar já feito
  end if;
  v_ped := priv.pedido_da_van(p_pedido);
  if v_ped.resolvido_em is not null then
    raise exception 'Pedido já resolvido: não se apaga' using errcode = '22023';
  end if;
  delete from public.aviso where id = v_ped.id and tipo = 'pedido_equipe' and resolvido_em is null;
  delete from public.pedido_equipe where id = v_ped.id;
  return 'aplicado';
end $$;

create function public.reforcar_pedido_equipe(p_id uuid, p_pedido uuid, p_quem uuid, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ped public.pedido_equipe;
begin
  if priv.van_id() is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  v_ped := priv.pedido_da_van(p_pedido);
  if exists (select 1 from public.pedido_equipe_reforco where id = p_id and pedido_id = v_ped.id) then
    return 'repetido';
  end if;
  if v_ped.resolvido_em is not null then
    raise exception 'Pedido já resolvido' using errcode = '22023';
  end if;
  perform priv.conferir_quem_pede(p_quem);
  if p_quem = v_ped.quem_pediu then
    return 'repetido';   -- quem pediu não reforça o próprio pedido
  end if;
  insert into public.pedido_equipe_reforco (id, empresa_id, pedido_id, prestador_id, hora_celular)
  values (p_id, v_ped.empresa_id, v_ped.id, p_quem, p_hora_celular)
  on conflict do nothing;
  if not found then
    return 'repetido';   -- a mesma pessoa já reforçou
  end if;
  return 'aplicado';
end $$;

-- ---------------------------------------------------------------- Carlos

create function public.resolver_pedido_equipe(p_pedido uuid, p_comentario text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  update public.pedido_equipe
     set resolvido_em = now(), resolvido_por = auth.uid(),
         comentario_resolucao = nullif(left(btrim(coalesce(p_comentario, '')), 300), '')
   where id = p_pedido and empresa_id = priv.empresa_id() and resolvido_em is null;
  if not found and not exists (select 1 from public.pedido_equipe where id = p_pedido and empresa_id = priv.empresa_id()) then
    raise exception 'Pedido não encontrado' using errcode = '22023';
  end if;
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
   where id = p_pedido and empresa_id = priv.empresa_id() and tipo = 'pedido_equipe' and resolvido_em is null;
end $$;

revoke execute on function public.registrar_pedido_equipe(uuid, text, text, uuid, timestamptz), public.editar_pedido_equipe(uuid, text),
  public.apagar_pedido_equipe(uuid), public.reforcar_pedido_equipe(uuid, uuid, uuid, timestamptz),
  public.resolver_pedido_equipe(uuid, text) from public, anon;
grant execute on function public.registrar_pedido_equipe(uuid, text, text, uuid, timestamptz), public.editar_pedido_equipe(uuid, text),
  public.apagar_pedido_equipe(uuid), public.reforcar_pedido_equipe(uuid, uuid, uuid, timestamptz),
  public.resolver_pedido_equipe(uuid, text) to authenticated;

-- fase de testes (o teste 087 cobra): pedidos são lançamentos
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('pedido_equipe', 'Pedido da equipe', 64, true, true,
  $d$to_char(t.created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ' · '
     || coalesce((select v.nome from public.van v where v.id = t.van_id), '') || ' · ' || left(t.texto, 60)$d$),
('pedido_equipe_reforco', '"Também precisa" de pedido da equipe', 65, true, false, $d$t.id::text$d$);
