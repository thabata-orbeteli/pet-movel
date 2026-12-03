-- 0030 · Defesa extra (R30)
-- - helpers de montagem de tabela (só usados nas migrations) deixam de ser executáveis por authenticated;
--   as demais funções de priv que authenticated executa ficam numa lista conferida pelo teste 030
--   (são usadas por políticas, views, gatilhos ou funções invoker do admin). A API só expõe public.
-- - no máximo 50 eventos por atendimento vindos da van (toques repetidos não enchem o banco).

revoke execute on function
  priv.preparar_tabela(regclass), priv.politica_admin(regclass), priv.politica_leitura_empresa(regclass)
  from public, authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
           where p.pronamespace = 'priv'::regnamespace and p.proname = 'fk_empresa' loop
    execute format('revoke execute on function %s from public, authenticated', f);
  end loop;
end $$;

create function priv.limitar_eventos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() and (select count(*) from public.atendimento_evento
                              where atendimento_id = new.atendimento_id) >= 50 then
    raise exception 'Muitos toques neste atendimento; fale com o Carlos' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger trg_atendimento_evento_limite before insert on public.atendimento_evento
  for each row execute function priv.limitar_eventos();
revoke execute on function priv.limitar_eventos() from public, anon, authenticated;
