-- 0003 · Preços (só administrador)
-- Ordem do preço: pet -> cliente -> raça -> tabela (espécie x porte), vigente na data do atendimento.

create table public.tabela_preco (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  nome             text not null,           -- "Tabela 2026", "Reajuste jan/2027"
  vigencia_inicio  date not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (empresa_id, vigencia_inicio)
);

create table public.preco_servico (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  tabela_preco_id  uuid not null references public.tabela_preco(id) on delete cascade,
  servico_id       uuid not null references public.servico(id),
  especie_id       uuid not null references public.especie(id),
  porte            public.porte not null,
  valor            numeric(10,2) not null check (valor >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (tabela_preco_id, servico_id, especie_id, porte)
);

-- Preço exclusivo de raça, com vigência (sobe junto no reajuste)
create table public.preco_raca (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  raca_id          uuid not null references public.raca(id),
  servico_id       uuid not null references public.servico(id),
  valor            numeric(10,2) not null check (valor >= 0),
  vigencia_inicio  date not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (raca_id, servico_id, vigencia_inicio)
);

-- Preço próprio do cliente: pet nulo = vale para todos os pets do cliente
create table public.preco_cliente (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id  uuid not null references public.cliente(id) on delete cascade,
  pet_id      uuid references public.pet(id) on delete cascade,
  servico_id  uuid not null references public.servico(id),
  valor       numeric(10,2) not null check (valor >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique nulls not distinct (cliente_id, pet_id, servico_id)
);

-- O pet do preço tem de ser do mesmo cliente
create function priv.preco_cliente_valida_pet() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pet_id is not null and not exists (
    select 1 from public.pet where id = new.pet_id and cliente_id = new.cliente_id
  ) then
    raise exception 'O pet não pertence a este cliente';
  end if;
  return new;
end $$;
create trigger trg_preco_cliente_pet before insert or update on public.preco_cliente
  for each row execute function priv.preco_cliente_valida_pet();

do $$
declare t text;
begin
  foreach t in array array['tabela_preco','preco_servico','preco_raca','preco_cliente'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;

-- ---------------------------------------------------------------- preço vigente
-- security invoker: respeita a RLS, então para a van devolve nulo.
-- A van recebe só o total a cobrar, por outra função (etapa 3).
create function public.preco_vigente(p_pet uuid, p_servico uuid, p_data date)
returns numeric
language sql stable set search_path = '' as $$
  with pet as (
    select id, cliente_id, raca_id, especie_id, porte from public.pet where id = p_pet
  )
  select coalesce(
    -- 1. preço do pet
    (select pc.valor from public.preco_cliente pc, pet
      where pc.pet_id = pet.id and pc.servico_id = p_servico),
    -- 2. preço do cliente (todos os pets)
    (select pc.valor from public.preco_cliente pc, pet
      where pc.cliente_id = pet.cliente_id and pc.pet_id is null and pc.servico_id = p_servico),
    -- 3. preço exclusivo da raça, vigente na data
    (select pr.valor from public.preco_raca pr, pet
      where pr.raca_id = pet.raca_id and pr.servico_id = p_servico and pr.vigencia_inicio <= p_data
      order by pr.vigencia_inicio desc limit 1),
    -- 4. tabela vigente na data, por espécie e porte
    (select ps.valor from public.preco_servico ps
       join public.tabela_preco tp on tp.id = ps.tabela_preco_id, pet
      where ps.servico_id = p_servico and ps.especie_id = pet.especie_id and ps.porte = pet.porte
        and tp.vigencia_inicio <= p_data
      order by tp.vigencia_inicio desc limit 1)
  )
$$;

revoke execute on function public.preco_vigente(uuid, uuid, date) from anon, public;
grant execute on function public.preco_vigente(uuid, uuid, date) to authenticated;
