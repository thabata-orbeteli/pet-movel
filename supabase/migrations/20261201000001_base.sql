-- 0001 · Base: empresa, vans, usuários, funções de permissão e auditoria
-- Regras:
--   * Toda tabela tem empresa_id, preenchido sozinho pelo usuário logado.
--   * RLS ligada em tudo. Admin faz tudo na própria empresa; van só lê o que for liberado.
--   * Toda tabela de negócio tem gatilho de auditoria (log_alteracao) e updated_at.

create extension if not exists pgcrypto;

-- Schema privado: funções auxiliares, fora da API pública do Supabase
create schema if not exists priv;
revoke all on schema priv from public;
grant usage on schema priv to authenticated;

create type public.perfil as enum ('admin', 'van');

-- ---------------------------------------------------------------- empresa
create table public.empresa (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  razao_social    text,
  cnpj            text,
  chave_pix       text,
  email           text,
  site            text,
  whatsapp        text,
  texto_cobranca  text,
  texto_lembrete  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- usuário
-- Um registro por login do Supabase Auth (admin, dev, VAN 01, VAN 02, VAN 03)
create table public.usuario (
  id          uuid primary key references auth.users(id) on delete cascade,
  empresa_id  uuid not null references public.empresa(id),
  login       text not null,               -- como é digitado na tela: "VAN 01", "admin", "dev"
  nome        text not null,
  perfil      public.perfil not null,
  van_id      uuid,                        -- obrigatório quando perfil = 'van'
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, login),
  check ((perfil = 'van') = (van_id is not null))
);

-- ---------------------------------------------------------------- funções de permissão
-- security definer: leem a tabela usuario sem esbarrar na própria RLS
create function priv.empresa_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select empresa_id from public.usuario where id = auth.uid() and ativo
$$;

create function priv.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select perfil = 'admin' from public.usuario where id = auth.uid() and ativo), false)
$$;

create function priv.van_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select van_id from public.usuario where id = auth.uid() and ativo
$$;

-- ---------------------------------------------------------------- van
create table public.van (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null,                -- "Van 1"
  placa       text,
  ativa       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

alter table public.usuario
  add constraint usuario_van_fk foreign key (van_id) references public.van(id);

-- ---------------------------------------------------------------- log de alterações
create table public.log_alteracao (
  id            bigint generated always as identity primary key,
  empresa_id    uuid,
  tabela        text not null,
  registro_id   uuid,
  operacao      text not null,               -- INSERT, UPDATE, DELETE
  campo         text,                        -- só em UPDATE
  valor_antigo  jsonb,
  valor_novo    jsonb,
  usuario_id    uuid,                        -- auth.uid(); nulo em scripts/migração
  quando        timestamptz not null default now()
);
create index log_alteracao_registro_idx on public.log_alteracao (tabela, registro_id);
create index log_alteracao_quando_idx   on public.log_alteracao (empresa_id, quando desc);

-- ---------------------------------------------------------------- gatilhos genéricos
create function priv.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Grava 1 linha por campo alterado (UPDATE) ou o registro inteiro (INSERT/DELETE)
create function priv.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_emp uuid;
  k     text;
begin
  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row := coalesce(v_new, v_old);
  v_emp := coalesce(v_row ->> 'empresa_id',
                    case when tg_table_name = 'empresa' then v_row ->> 'id' end)::uuid;

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k not in ('updated_at') and (v_old -> k) is distinct from (v_new -> k) then
        insert into public.log_alteracao
          (empresa_id, tabela, registro_id, operacao, campo, valor_antigo, valor_novo, usuario_id)
        values
          (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, k, v_old -> k, v_new -> k, auth.uid());
      end if;
    end loop;
  else
    insert into public.log_alteracao
      (empresa_id, tabela, registro_id, operacao, valor_antigo, valor_novo, usuario_id)
    values
      (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, v_old, v_new, auth.uid());
  end if;

  return coalesce(new, old);
end $$;

-- Liga RLS, updated_at e auditoria numa tabela
create function priv.preparar_tabela(t regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('alter table %s enable row level security', t);
  execute format('create trigger trg_updated_at before update on %s
                  for each row execute function priv.set_updated_at()', t);
  execute format('create trigger trg_auditar after insert or update or delete on %s
                  for each row execute function priv.auditar()', t);
end $$;

-- Política padrão: admin faz tudo dentro da própria empresa
create function priv.politica_admin(t regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('create policy admin_tudo on %s for all to authenticated
                  using (empresa_id = priv.empresa_id() and priv.is_admin())
                  with check (empresa_id = priv.empresa_id() and priv.is_admin())', t);
end $$;

-- Política de leitura para qualquer usuário da empresa (inclui a van)
create function priv.politica_leitura_empresa(t regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('create policy empresa_le on %s for select to authenticated
                  using (empresa_id = priv.empresa_id())', t);
end $$;

grant execute on all functions in schema priv to authenticated;

-- ---------------------------------------------------------------- RLS das tabelas base
-- empresa: todos da empresa leem; só admin altera
select priv.preparar_tabela('public.empresa');
create policy empresa_le on public.empresa for select to authenticated
  using (id = priv.empresa_id());
create policy empresa_admin_altera on public.empresa for update to authenticated
  using (id = priv.empresa_id() and priv.is_admin())
  with check (id = priv.empresa_id() and priv.is_admin());

-- usuario: cada um lê o próprio; admin lê todos da empresa.
-- Criar/desativar login é feito pelo painel do Supabase ou por Edge Function (chave de serviço).
select priv.preparar_tabela('public.usuario');
create policy usuario_le on public.usuario for select to authenticated
  using (id = auth.uid() or (empresa_id = priv.empresa_id() and priv.is_admin()));

-- van: todos da empresa leem; admin altera
select priv.preparar_tabela('public.van');
select priv.politica_leitura_empresa('public.van');
select priv.politica_admin('public.van');

-- log_alteracao: só admin lê; ninguém grava pela API (só o gatilho)
alter table public.log_alteracao enable row level security;
create policy log_admin_le on public.log_alteracao for select to authenticated
  using (empresa_id = priv.empresa_id() and priv.is_admin());

-- Visitante sem login (anon) não acessa tabela nenhuma; a página da fatura usará função própria
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
