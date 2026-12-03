-- 0012 · Principal garantido no banco (R07)
-- Em cada papel (paga, agenda, leva e busca) que tenha alguém, um contato é o principal.
-- priv.garantir_principal(cliente) promove o contato mais antigo do papel quando falta principal.
-- salvar_cliente chama no fim; os scripts de migração (T16/T17) chamam depois de importar
-- (select priv.garantir_principal(id) from public.cliente).

create function priv.garantir_principal(p_cliente uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_papel text;
begin
  foreach v_papel in array array['paga', 'agenda', 'leva_busca'] loop
    execute format(
      'update public.contato set principal_%1$s = true
        where id = (select id from public.contato
                     where cliente_id = $1 and %1$s
                       and not exists (select 1 from public.contato
                                        where cliente_id = $1 and principal_%1$s)
                     order by created_at, id limit 1)', v_papel)
    using p_cliente;
  end loop;
end $$;

grant execute on function priv.garantir_principal(uuid) to authenticated;

create or replace function public.salvar_cliente(p_cliente jsonb, p_contatos jsonb default '[]')
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id  uuid := nullif(p_cliente ->> 'id', '')::uuid;
  v_ids uuid[];
begin
  -- Papel com gente e sem principal na lista: o primeiro da lista (ordem da tela) assume
  select coalesce(jsonb_agg(e || jsonb_build_object(
           'principal_paga',       pg and (ppg or (not tem_pg and n = prim_pg)),
           'principal_agenda',     ag and (pag or (not tem_ag and n = prim_ag)),
           'principal_leva_busca', lb and (plb or (not tem_lb and n = prim_lb))) order by n), '[]'::jsonb)
  into p_contatos
  from (
    select e, n, pg, ag, lb, ppg, pag, plb,
           bool_or(pg and ppg) over () as tem_pg, min(n) filter (where pg) over () as prim_pg,
           bool_or(ag and pag) over () as tem_ag, min(n) filter (where ag) over () as prim_ag,
           bool_or(lb and plb) over () as tem_lb, min(n) filter (where lb) over () as prim_lb
    from (
      select e, n,
             coalesce((e ->> 'paga')::boolean, false) as pg,
             coalesce((e ->> 'agenda')::boolean, false) as ag,
             coalesce((e ->> 'leva_busca')::boolean, false) as lb,
             coalesce((e ->> 'principal_paga')::boolean, false) as ppg,
             coalesce((e ->> 'principal_agenda')::boolean, false) as pag,
             coalesce((e ->> 'principal_leva_busca')::boolean, false) as plb
      from jsonb_array_elements(coalesce(p_contatos, '[]'::jsonb)) with ordinality as t(e, n)
    ) a
  ) b;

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

  select coalesce(array_agg(x.id) filter (where x.id is not null), '{}') into v_ids
  from jsonb_to_recordset(p_contatos) as x(id uuid);
  delete from public.contato where cliente_id = v_id and id <> all (v_ids);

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

  insert into public.contato as ct
    (id, cliente_id, nome, whatsapp, quem_e, paga, agenda, leva_busca,
     principal_paga, principal_agenda, principal_leva_busca)
  select coalesce(x.id, gen_random_uuid()), v_id, x.nome, x.whatsapp, x.quem_e,
         coalesce(x.paga, false), coalesce(x.agenda, false), coalesce(x.leva_busca, false),
         coalesce(x.principal_paga, false) and coalesce(x.paga, false),
         coalesce(x.principal_agenda, false) and coalesce(x.agenda, false),
         coalesce(x.principal_leva_busca, false) and coalesce(x.leva_busca, false)
  from jsonb_to_recordset(p_contatos) as x(
    id uuid, nome text, whatsapp text, quem_e public.quem_e, paga boolean, agenda boolean,
    leva_busca boolean, principal_paga boolean, principal_agenda boolean, principal_leva_busca boolean)
  on conflict (id) do update set
    nome = excluded.nome, whatsapp = excluded.whatsapp, quem_e = excluded.quem_e,
    paga = excluded.paga, agenda = excluded.agenda, leva_busca = excluded.leva_busca,
    principal_paga = excluded.principal_paga, principal_agenda = excluded.principal_agenda,
    principal_leva_busca = excluded.principal_leva_busca
  where ct.cliente_id = v_id;

  perform priv.garantir_principal(v_id);   -- garantia extra (não deve mudar nada)
  return v_id;
end $$;
