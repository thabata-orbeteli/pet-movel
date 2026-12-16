-- O Supabase recusa DELETE/UPDATE sem WHERE nas chamadas pelo app (pg_safeupdate): erro 21000 do Encerrar posição.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(1);
select is_empty($$
  select n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'priv', 'app')
     and p.prosrc ~* 'delete\s+from\s+[a-z_.]+\s*;'
$$, 'nenhuma função faz DELETE sem WHERE');
select * from finish();
rollback;
