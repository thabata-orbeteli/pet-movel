-- Antes de restaurar o esquema.dump num projeto Supabase novo (T80; docs/publicacao.md, seção 10).
-- O Supabase dá, por padrão, todas as permissões em tabelas e funções novas de public para anon e authenticated.
-- O backup só leva as permissões que o sistema concedeu (não as que tirou), então, sem isto, o banco restaurado
-- ficaria mais aberto que o original. Tira os padrões; a restauração devolve exatamente as permissões do backup.
alter default privileges in schema public revoke all on tables    from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges revoke execute on functions from public;
