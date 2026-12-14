-- U43 · Trava do empresa_id: toda tabela do schema public tem empresa_id not null e RLS ligada
-- (base para subir o sistema para outro pet móvel; ver docs/nova-empresa.md).
-- Exceções ficam escritas aqui, com o motivo. Tabela nova fora da regra reprova este teste.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

create temporary table _excecao_empresa_id (tabela text primary key, motivo text not null);
insert into _excecao_empresa_id values
  ('empresa', 'é a própria empresa (o id dela é o empresa_id das outras)'),
  ('log_alteracao', 'auditoria: empresa_id pode ficar nulo (scripts e a própria tabela empresa); RLS só mostra o da empresa');

create temporary table _excecao_rls (tabela text primary key, motivo text not null);

-- função de conferência usada pelos testes (também na tabela de exemplo abaixo)
create function pg_temp.sem_empresa_id() returns text[] language sql as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
    and c.relname not in (select tabela from _excecao_empresa_id)
    and not exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'empresa_id' and a.attnotnull and not a.attisdropped)
$$;
create function pg_temp.sem_rls() returns text[] language sql as $$
  select coalesce(array_agg(c.relname::text order by c.relname), '{}')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
    and c.relname not in (select tabela from _excecao_rls)
$$;

select is(pg_temp.sem_empresa_id(), '{}'::text[], 'toda tabela do public tem empresa_id not null (fora as exceções)');
select is(pg_temp.sem_rls(), '{}'::text[], 'toda tabela do public tem RLS ligada (fora as exceções)');

-- a trava funciona: uma tabela de exemplo sem empresa_id e sem RLS aparece nas duas listas
create table public._exemplo_sem_empresa (id int primary key);
select is(pg_temp.sem_empresa_id(), array['_exemplo_sem_empresa'], 'tabela de exemplo sem empresa_id reprova');
select is(pg_temp.sem_rls(), array['_exemplo_sem_empresa'], 'tabela de exemplo sem RLS reprova');

select * from finish();
rollback;
