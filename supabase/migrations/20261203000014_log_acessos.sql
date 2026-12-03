-- 0014 · Log de acessos com autor (R10)
-- A Edge Function "acessos" grava com a chave de serviço, então auth.uid() é nulo e o log saía sem
-- autor. Agora ela grava por funções que recebem o id do administrador que pediu; o gatilho de
-- auditoria usa esse autor quando não há usuário logado. Só a chave de serviço executa essas funções.

create function priv.autor() returns uuid
language sql stable set search_path = '' as $$
  select coalesce(auth.uid(), nullif(current_setting('app.autor', true), '')::uuid)
$$;

create or replace function priv.auditar() returns trigger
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
          (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, k, v_old -> k, v_new -> k, priv.autor());
      end if;
    end loop;
  else
    insert into public.log_alteracao
      (empresa_id, tabela, registro_id, operacao, valor_antigo, valor_novo, usuario_id)
    values
      (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, v_old, v_new, priv.autor());
  end if;

  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------- funções da Edge Function
create function public.acesso_criar(
  p_autor uuid, p_id uuid, p_login text, p_nome text, p_perfil public.perfil, p_van uuid
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.autor', p_autor::text, true);
  insert into public.usuario (id, empresa_id, login, nome, perfil, van_id)
  select p_id, u.empresa_id, p_login, p_nome, p_perfil, p_van
  from public.usuario u where u.id = p_autor;
  if not found then
    raise exception 'Autor desconhecido' using errcode = '42501';
  end if;
end $$;

create function public.acesso_mudar_ativo(p_autor uuid, p_usuario uuid, p_ativo boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.autor', p_autor::text, true);
  update public.usuario set ativo = p_ativo where id = p_usuario;
end $$;

-- Troca de senha não muda nenhuma tabela nossa: registra uma linha própria no log
create function public.acesso_registrar_senha(p_autor uuid, p_usuario uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.log_alteracao (empresa_id, tabela, registro_id, operacao, campo, usuario_id)
  select empresa_id, 'usuario', id, 'UPDATE', 'senha', p_autor from public.usuario where id = p_usuario
$$;

revoke execute on function public.acesso_criar(uuid, uuid, text, text, public.perfil, uuid),
                          public.acesso_mudar_ativo(uuid, uuid, boolean),
                          public.acesso_registrar_senha(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.acesso_criar(uuid, uuid, text, text, public.perfil, uuid),
                         public.acesso_mudar_ativo(uuid, uuid, boolean),
                         public.acesso_registrar_senha(uuid, uuid)
  to service_role;
