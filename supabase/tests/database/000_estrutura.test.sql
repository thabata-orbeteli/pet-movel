-- Estrutura geral: regras que valem para todas as tabelas
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

select is(
  (select array_agg(c.relname order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  null,
  'toda tabela de public tem RLS ligada'
);

select is(
  (select array_agg(c.relname order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'empresa'
      and not exists (select 1 from pg_attribute a
                       where a.attrelid = c.oid and a.attname = 'empresa_id' and not a.attisdropped)),
  null,
  'toda tabela de public (menos empresa) tem empresa_id'
);

select is(
  (select array_agg(c.relname order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v')
      and has_table_privilege('anon', c.oid, 'select')),
  null,
  'visitante sem login (anon) não lê nenhuma tabela nem view'
);

select is(
  (select array_agg(c.relname order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'log_alteracao'
      and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'trg_auditar')),
  null,
  'toda tabela de negócio tem auditoria'
);

select is((select count(*)::int from public.van), 3, 'seed cria as 3 vans');

select * from finish();
rollback;
