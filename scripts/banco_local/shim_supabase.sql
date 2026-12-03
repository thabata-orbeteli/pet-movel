-- Imita o mínimo do Supabase num Postgres comum, para rodar migrations e testes
-- sem Docker (o Supabase local precisa baixar imagens Docker).
-- Não vai para produção: lá o Supabase já tem tudo isso.

do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;
grant anon, authenticated, service_role to current_user;

create schema if not exists extensions;
create schema if not exists auth;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;

create table if not exists auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  encrypted_password text,
  raw_app_meta_data  jsonb default '{}',
  raw_user_meta_data jsonb default '{}',
  created_at         timestamptz default now(),
  updated_at         timestamptz default now()
);

create table if not exists auth.sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  not_after  timestamptz
);
create table if not exists auth.refresh_tokens (
  id         bigserial primary key,
  user_id    varchar(255),
  session_id uuid references auth.sessions(id) on delete cascade,
  revoked    boolean default false
);

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(current_setting('request.jwt.claim.sub', true),
                         (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')), '')::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select nullif(coalesce(current_setting('request.jwt.claim.role', true),
                         (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')), '')::text
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
grant execute on all functions in schema auth to anon, authenticated, service_role;

-- Como no Supabase: tabelas e funções novas em public ficam liberadas para os papéis da API
-- (quem restringe é a RLS e os revokes das migrations).
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create extension if not exists pgtap with schema extensions;
