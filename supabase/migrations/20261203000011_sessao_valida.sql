-- 0011 · Sessão encerrada bloqueia na hora (R03)
-- O token de acesso do Supabase vale até 1 hora mesmo depois de a sessão ser apagada
-- (troca de senha, celular perdido). As funções de permissão passam a exigir que a sessão
-- do token ainda exista em auth.sessions; sem ela, o usuário não vê nada.

create function priv.sessao_valida() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.sessions
    where id = nullif(auth.jwt() ->> 'session_id', '')::uuid and user_id = auth.uid()
      and (not_after is null or not_after > now())
  )
$$;

create or replace function priv.empresa_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select empresa_id from public.usuario where id = auth.uid() and ativo and priv.sessao_valida()
$$;

create or replace function priv.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select perfil = 'admin' from public.usuario
                    where id = auth.uid() and ativo and priv.sessao_valida()), false)
$$;

create or replace function priv.van_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select van_id from public.usuario where id = auth.uid() and ativo and priv.sessao_valida()
$$;

revoke all on function priv.sessao_valida() from public, anon;
grant execute on function priv.sessao_valida() to authenticated;

-- ---------------------------------------------------------------- políticas avaliadas uma vez por consulta
-- Com "(select f())" o Postgres calcula a função uma vez (InitPlan) em vez de uma vez por linha.
-- Medido com 5.000 clientes: 243 ms → 1 ms. Os ajudantes passam a gerar políticas assim e as
-- políticas já criadas são refeitas.
create or replace function priv.politica_admin(t regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('create policy admin_tudo on %s for all to authenticated
                  using (empresa_id = (select priv.empresa_id()) and (select priv.is_admin()))
                  with check (empresa_id = (select priv.empresa_id()) and (select priv.is_admin()))', t);
end $$;

create or replace function priv.politica_leitura_empresa(t regclass) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('create policy empresa_le on %s for select to authenticated
                  using (empresa_id = (select priv.empresa_id()))', t);
end $$;

do $$
declare r record;
begin
  for r in
    select c.oid::regclass as tabela, p.polname
    from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace and c.relname <> 'empresa'
      and p.polname in ('admin_tudo', 'empresa_le')
  loop
    execute format('drop policy %I on %s', r.polname, r.tabela);
    if r.polname = 'admin_tudo' then
      perform priv.politica_admin(r.tabela);
    else
      perform priv.politica_leitura_empresa(r.tabela);
    end if;
  end loop;
end $$;

alter policy empresa_le on public.empresa
  using (id = (select priv.empresa_id()));
alter policy empresa_admin_altera on public.empresa
  using (id = (select priv.empresa_id()) and (select priv.is_admin()))
  with check (id = (select priv.empresa_id()) and (select priv.is_admin()));
alter policy usuario_le on public.usuario
  using ((id = (select auth.uid()) and (select priv.sessao_valida()))
         or (empresa_id = (select priv.empresa_id()) and (select priv.is_admin())));
alter policy log_admin_le on public.log_alteracao
  using (empresa_id = (select priv.empresa_id()) and (select priv.is_admin()));

create or replace view public.v_prestador_equipe with (security_barrier) as
  select p.id, p.nome, p.funcao,
         coalesce(array_agg(pc.tipo_comissao_id) filter (where pc.tipo_comissao_id is not null), '{}')
           as comissoes_liberadas
  from public.prestador p
  left join public.prestador_comissao pc on pc.prestador_id = p.id
  where p.empresa_id = (select priv.empresa_id()) and p.ativo
  group by p.id;

create or replace view public.v_tipo_comissao_equipe with (security_barrier) as
  select id, nome, servico_id, marcada_pela_equipe
  from public.tipo_comissao
  where empresa_id = (select priv.empresa_id()) and ativo;
