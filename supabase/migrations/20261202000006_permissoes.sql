-- 0006 · Fecha brechas de permissão achadas ao desenhar os testes da T03
--
-- 1. As views da equipe são auto-atualizáveis e rodam como dona (sem RLS). Com os privilégios
--    padrão do Supabase, a van conseguia alterar e apagar tipo_comissao pela view.
--    Agora as views são só leitura.
revoke all on public.v_prestador_equipe, public.v_tipo_comissao_equipe from anon, authenticated;
grant select on public.v_prestador_equipe, public.v_tipo_comissao_equipe to authenticated;

-- 2. TRUNCATE, REFERENCES e TRIGGER não passam pela RLS; a API nunca precisa deles.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 3. Visitante sem login não usa sequences nem funções de public.
--    (Funções novas ainda nascem executáveis por PUBLIC no Postgres: cada migration revoga
--    explicitamente; o teste 010_permissoes cobra.)
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;
