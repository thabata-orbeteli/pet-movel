-- 0038 · Corrigir atendimento finalizado (T41) e valor previsto
-- - corrigir_atendimento_finalizado(atendimento, itens_feitos, a_mais, pets_g, motivo): só admin. Regrava
--   o que foi feito: serviço novo (a mais ou remarcado) ganha valor pelo preço vigente na data do
--   atendimento; serviço desmarcado deixa de contar (feito = false: fora do total e das comissões);
--   valor ajustado à mão não muda. Comissões não definidas à mão são refeitas (escala do dia, cadastro de
--   hoje, como na R35). Motivo obrigatório; quem, quando, por quê e o que ficou marcado vão para
--   `atendimento_correcao` (só admin) e a auditoria.
-- - valor_previsto(atendimento): só admin; soma pelo preço vigente na data dos serviços que contam
--   (feito ou ainda não marcado) e diz quantos estão sem preço.
-- PROVISÓRIA (D-056): o valor gravado de um serviço desmarcado fica guardado (não é apagado); todo total
-- soma só os itens com feito diferente de false. Comissão definida à mão de serviço desmarcado fica e o
-- Carlos é avisado.

-- Registro das correções: tabela só do admin (a van lê `atendimento`; o motivo pode falar de valores)
create table public.atendimento_correcao (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_id  uuid not null references public.atendimento(id),
  usuario_id      uuid references public.usuario(id),
  motivo          text not null check (length(motivo) between 1 and 300),
  itens_feitos    uuid[] not null,
  pets_g          uuid[] not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index atendimento_correcao_at_idx on public.atendimento_correcao (atendimento_id, created_at);
select priv.preparar_tabela('public.atendimento_correcao'::regclass);
select priv.politica_admin('public.atendimento_correcao'::regclass);
select priv.fk_empresa('public.atendimento_correcao'::regclass, 'atendimento_id', 'public.atendimento'::regclass);
select priv.fk_empresa('public.atendimento_correcao'::regclass, 'usuario_id', 'public.usuario'::regclass);

create function public.corrigir_atendimento_finalizado(
  p_atendimento uuid, p_itens_feitos uuid[], p_a_mais jsonb default '[]', p_pets_g uuid[] default '{}', p_motivo text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_at      public.atendimento;
  r         record;
  v_extra   uuid[] := '{}';
  v_item    uuid;
  v_feitos  uuid[];
  v_g       uuid[];
  v_manual  text;
  v_sem     text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo da correção' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_a_mais, '[]')) <> 'array' or jsonb_array_length(coalesce(p_a_mais, '[]')) > 20
     or cardinality(coalesce(p_itens_feitos, '{}')) > 50 or cardinality(coalesce(p_pets_g, '{}')) > 20
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_a_mais) = 'array' then p_a_mais else '[]' end) e
                where coalesce(e ->> 'pet_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or coalesce(e ->> 'servico_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Dados da correção inválidos' using errcode = '22023';
  end if;

  -- mesma ordem de travas da finalizar_atendimento: van e dia, depois o atendimento
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('toque:' || v_at.van_id::text || ':' || v_at.data::text, 0));
  -- escala antes da linha do atendimento: a troca de escala trava nesta mesma ordem (sem impasse)
  perform priv.travar_escala(v_at.van_id, v_at.data);
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa for update;
  if v_at.situacao <> 'finalizado' then
    raise exception 'Só dá para corrigir atendimento finalizado' using errcode = '22023';
  end if;
  perform set_config('app.toque_van', 'sim', true);   -- correção do que foi feito não é mudança de plano

  for r in select (e ->> 'pet_id')::uuid as pet_id, (e ->> 'servico_id')::uuid as servico_id
           from jsonb_array_elements(coalesce(p_a_mais, '[]')) e loop
    if not exists (select 1 from public.pet where id = r.pet_id and cliente_id = v_at.cliente_id)
       or not exists (select 1 from public.servico where id = r.servico_id and empresa_id = v_empresa and ativo) then
      raise exception 'Serviço a mais inválido: pet ou serviço não encontrado' using errcode = '22023';
    end if;
    insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem, feito)
    values (v_empresa, v_at.id, r.pet_id, r.servico_id, 'a_mais', true)
    on conflict (atendimento_id, pet_id, servico_id) do update set feito = true
    returning id into v_item;
    v_extra := v_extra || v_item;
  end loop;

  select coalesce(array_agg(i.id), '{}') into v_feitos from public.atendimento_item i
  where i.atendimento_id = v_at.id and i.id = any (coalesce(p_itens_feitos, '{}'));
  if cardinality(v_feitos) <> (select count(distinct x) from unnest(coalesce(p_itens_feitos, '{}')) x) then
    raise exception 'Serviço não encontrado neste atendimento' using errcode = '22023';
  end if;
  v_feitos := v_feitos || v_extra;
  if cardinality(v_feitos) = 0 then
    raise exception 'Marque pelo menos um serviço feito (atendimento que não aconteceu: "Não atendido")' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct i.pet_id), '{}') into v_g from public.atendimento_item i
  where i.atendimento_id = v_at.id and i.id = any (v_feitos) and i.pet_id = any (coalesce(p_pets_g, '{}'));
  if cardinality(v_g) <> (select count(distinct x) from unnest(coalesce(p_pets_g, '{}')) x) then
    raise exception 'O G só vale para pet atendido' using errcode = '22023';
  end if;

  update public.atendimento_item set feito = id = any (v_feitos), g = pet_id = any (v_g)
  where atendimento_id = v_at.id;

  insert into public.atendimento_correcao (empresa_id, atendimento_id, usuario_id, motivo, itens_feitos, pets_g)
  values (v_empresa, v_at.id, auth.uid(), left(v_motivo, 300), v_feitos, v_g);

  -- valores: serviço que passa a contar e ainda não tem valor ganha o preço vigente na data
  perform priv.gravar_valores(v_at.id);
  -- serviço sem preço: aviso novo se não houver um aberto com a mesma lista (gravar_valores só avisa uma vez)
  select string_agg(pe.nome || ' (' || sv.nome || ')', ', ' order by pe.nome, sv.nome) into v_sem
  from public.atendimento_item i
  join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  join public.pet pe on pe.id = i.pet_id
  join public.servico sv on sv.id = i.servico_id
  where i.atendimento_id = v_at.id and i.feito and v.valor is null;
  if v_sem is not null and not exists (select 1 from public.aviso where atendimento_id = v_at.id and tipo = 'sem_preco'
                                         and resolvido_em is null and texto like '%: ' || v_sem || '.') then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_empresa, 'sem_preco', v_at.id, v_at.van_id, v_at.data,
            format('Atendimento de %s em %s sem preço cadastrado: %s.',
                   (select nome from public.cliente where id = v_at.cliente_id), to_char(v_at.data, 'DD/MM'), v_sem));
  end if;

  -- comissões automáticas refeitas; as definidas à mão ficam. A de tipo desativado só fica se o serviço
  -- (ou o G) ainda conta
  delete from public.comissao c where c.atendimento_id = v_at.id and not c.definida_pelo_carlos
    and (exists (select 1 from public.tipo_comissao t where t.id = c.tipo_comissao_id and t.ativo)
         or (c.atendimento_item_id is not null and not exists (select 1 from public.atendimento_item i
                                                               where i.id = c.atendimento_item_id and i.feito))
         or (c.atendimento_item_id is null and not (c.pet_id = any (v_g))));
  update public.atendimento set comissoes_gravadas_em = null where id = v_at.id;
  perform priv.gravar_comissoes(v_at.id);

  -- comissão definida à mão de serviço ou G que não conta mais: o Carlos confere
  select string_agg(distinct t.nome, ', ') into v_manual
  from public.comissao c join public.tipo_comissao t on t.id = c.tipo_comissao_id
  where c.atendimento_id = v_at.id and c.definida_pelo_carlos
    and ((c.atendimento_item_id is not null and not exists (select 1 from public.atendimento_item i
                                                            where i.id = c.atendimento_item_id and i.feito))
         or (c.atendimento_item_id is null and not (c.pet_id = any (v_g))));
  if v_manual is not null and not exists (select 1 from public.aviso where atendimento_id = v_at.id
                                            and tipo = 'comissao_conferir' and resolvido_em is null) then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_empresa, 'comissao_conferir', v_at.id, v_at.van_id, v_at.data,
            format('Atendimento de %s em %s corrigido: a comissão definida à mão (%s) é de um serviço que não conta mais. Confira.',
                   (select nome from public.cliente where id = v_at.cliente_id), to_char(v_at.data, 'DD/MM'), v_manual));
  end if;
  perform set_config('app.toque_van', '', true);
end $$;

-- Valor previsto pelo preço vigente na data (antes de finalizar). Só admin.
create function public.valor_previsto(p_atendimento uuid)
returns table (total numeric, sem_preco int)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
  select coalesce(sum(p.preco), 0)::numeric, count(*) filter (where p.preco is null)::int
  from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  cross join lateral (select public.preco_vigente(i.pet_id, i.servico_id, a.data) as preco) p
  where a.id = p_atendimento and a.empresa_id = priv.empresa_id();
end $$;

revoke execute on function
  public.corrigir_atendimento_finalizado(uuid, uuid[], jsonb, uuid[], text),
  public.valor_previsto(uuid)
  from public, anon;
grant execute on function
  public.corrigir_atendimento_finalizado(uuid, uuid[], jsonb, uuid[], text),
  public.valor_previsto(uuid)
  to authenticated;
