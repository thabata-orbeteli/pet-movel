-- 0007 · Salvar cliente com contatos numa transação só
-- Trocar o contato principal de um papel exige desmarcar o antigo antes de marcar o novo
-- (índice único parcial). Feito pela tela, em vários pedidos, isso falharia no meio.
-- security invoker: respeita a RLS, então só o admin consegue (a van recebe erro 42501).

create function public.salvar_cliente(p_cliente jsonb, p_contatos jsonb default '[]')
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id  uuid := nullif(p_cliente ->> 'id', '')::uuid;
  v_ids uuid[];
begin
  if v_id is null then
    insert into public.cliente
      (nome, condominio_id, torre, apto, rua, numero, bairro, cidade, cep,
       restricao_horario, recado_equipe, forma_cobranca, cliente_desde)
    select r.nome, r.condominio_id, r.torre, r.apto, r.rua, r.numero, r.bairro, r.cidade, r.cep,
           r.restricao_horario, r.recado_equipe, coalesce(r.forma_cobranca, 'plano'), r.cliente_desde
    from jsonb_populate_record(null::public.cliente, p_cliente) r
    returning id into v_id;
  else
    update public.cliente c set
      nome = r.nome, condominio_id = r.condominio_id, torre = r.torre, apto = r.apto,
      rua = r.rua, numero = r.numero, bairro = r.bairro, cidade = r.cidade, cep = r.cep,
      restricao_horario = r.restricao_horario, recado_equipe = r.recado_equipe,
      forma_cobranca = coalesce(r.forma_cobranca, c.forma_cobranca), cliente_desde = r.cliente_desde,
      ativo = coalesce(r.ativo, c.ativo)
    from jsonb_populate_record(null::public.cliente, p_cliente) r
    where c.id = v_id;
    if not found then
      raise exception 'Cliente não encontrado' using errcode = 'P0002';
    end if;
  end if;

  -- Contatos que saíram da lista
  select coalesce(array_agg(x.id) filter (where x.id is not null), '{}') into v_ids
  from jsonb_to_recordset(p_contatos) as x(id uuid);
  delete from public.contato where cliente_id = v_id and id <> all (v_ids);

  -- 1ª passada: desmarca os principais que deixam de ser (abre espaço para os novos)
  update public.contato ct set
    principal_paga       = ct.principal_paga       and coalesce(x.principal_paga, false),
    principal_agenda     = ct.principal_agenda     and coalesce(x.principal_agenda, false),
    principal_leva_busca = ct.principal_leva_busca and coalesce(x.principal_leva_busca, false)
  from jsonb_to_recordset(p_contatos)
       as x(id uuid, principal_paga boolean, principal_agenda boolean, principal_leva_busca boolean)
  where ct.id = x.id and ct.cliente_id = v_id
    and ((ct.principal_paga and not coalesce(x.principal_paga, false))
      or (ct.principal_agenda and not coalesce(x.principal_agenda, false))
      or (ct.principal_leva_busca and not coalesce(x.principal_leva_busca, false)));

  -- 2ª passada: grava tudo
  insert into public.contato as ct
    (id, cliente_id, nome, whatsapp, quem_e, paga, agenda, leva_busca,
     principal_paga, principal_agenda, principal_leva_busca)
  select coalesce(x.id, gen_random_uuid()), v_id, x.nome, x.whatsapp, x.quem_e,
         coalesce(x.paga, false), coalesce(x.agenda, false), coalesce(x.leva_busca, false),
         coalesce(x.principal_paga, false), coalesce(x.principal_agenda, false),
         coalesce(x.principal_leva_busca, false)
  from jsonb_to_recordset(p_contatos) as x(
    id uuid, nome text, whatsapp text, quem_e public.quem_e, paga boolean, agenda boolean,
    leva_busca boolean, principal_paga boolean, principal_agenda boolean, principal_leva_busca boolean)
  on conflict (id) do update set
    nome = excluded.nome, whatsapp = excluded.whatsapp, quem_e = excluded.quem_e,
    paga = excluded.paga, agenda = excluded.agenda, leva_busca = excluded.leva_busca,
    principal_paga = excluded.principal_paga, principal_agenda = excluded.principal_agenda,
    principal_leva_busca = excluded.principal_leva_busca
  where ct.cliente_id = v_id;   -- não deixa "roubar" contato de outro cliente pelo id

  return v_id;
end $$;

revoke execute on function public.salvar_cliente(jsonb, jsonb) from public, anon;
grant execute on function public.salvar_cliente(jsonb, jsonb) to authenticated;
