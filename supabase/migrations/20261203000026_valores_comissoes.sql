-- 0026 · Valores e comissões do atendimento (T22). Só o admin lê; a van não lê nem executa.
-- - atendimento_item_valor: valor gravado ao finalizar (preco_vigente na data), original, ajustado e motivo;
-- - comissao: por atendimento, pet, tipo (e item, quando vem de um serviço); prestador ou pendente;
-- - priv.gravar_valores / priv.gravar_comissoes: chamadas pela finalizar_atendimento (T23), idempotentes
--   e só para atendimento finalizado (o que já foi gravado não muda; reajuste depois não muda o passado;
--   comissões são calculadas uma vez: atendimento.comissoes_gravadas_em);
-- - ajustar_valor_item / definir_comissao: correções do admin, com motivo e registro (auditoria).

create table public.atendimento_item_valor (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_item_id  uuid not null unique references public.atendimento_item(id),
  valor                numeric(10,2) check (valor >= 0),           -- nulo = sem preço cadastrado
  valor_original       numeric(10,2) check (valor_original >= 0),  -- o que o preço vigente deu
  ajustado             boolean not null default false,
  motivo               text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (not ajustado or nullif(btrim(motivo), '') is not null)
);

-- Comissões calculadas uma vez só: "sem comissão" (ninguém liberado, valor 0) também é uma decisão
-- gravada; regravar depois de mudar escala ou liberações não cria comissão nova.
alter table public.atendimento add column comissoes_gravadas_em timestamptz;

create table public.comissao (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_id       uuid not null references public.atendimento(id),
  atendimento_item_id  uuid references public.atendimento_item(id),  -- nulo no G (marcado pela equipe)
  pet_id               uuid not null references public.pet(id),
  tipo_comissao_id     uuid not null references public.tipo_comissao(id),
  prestador_id         uuid references public.prestador(id),         -- nulo = pendente
  valor                numeric(10,2) not null check (valor >= 0),
  pendente             boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (atendimento_id, pet_id, tipo_comissao_id),
  check (pendente = (prestador_id is null))
);
create index comissao_prestador_idx on public.comissao (prestador_id, created_at);
create index comissao_pendente_idx on public.comissao (empresa_id) where pendente;

do $$
declare t text;
begin
  foreach t in array array['atendimento_item_valor', 'comissao'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('atendimento_item_valor', 'atendimento_item_id', 'atendimento_item'),
    ('comissao', 'atendimento_id', 'atendimento'), ('comissao', 'atendimento_item_id', 'atendimento_item'),
    ('comissao', 'pet_id', 'pet'), ('comissao', 'tipo_comissao_id', 'tipo_comissao'),
    ('comissao', 'prestador_id', 'prestador')
  ) x(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;

-- ---------------------------------------------------------------- gravar valores
-- Um valor por item feito (feito = true ou ainda não marcado). Sem preço: valor nulo + aviso ao Carlos.
create function priv.gravar_valores(p_atendimento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_at       public.atendimento;
  v_sem      text;
begin
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if v_at.id is null or v_at.situacao <> 'finalizado' then
    return;
  end if;

  insert into public.atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  select i.empresa_id, i.id, p.preco, p.preco
  from public.atendimento_item i
  cross join lateral (select public.preco_vigente(i.pet_id, i.servico_id, v_at.data) as preco) p
  where i.atendimento_id = v_at.id and i.feito is distinct from false
  on conflict (atendimento_item_id) do nothing;

  select string_agg(pe.nome || ' (' || s.nome || ')', ', ' order by pe.nome, s.nome) into v_sem
  from public.atendimento_item i
  join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  join public.pet pe on pe.id = i.pet_id
  join public.servico s on s.id = i.servico_id
  where i.atendimento_id = v_at.id and i.feito is distinct from false and v.valor is null;

  if v_sem is not null and not exists (select 1 from public.aviso
       where atendimento_id = v_at.id and tipo = 'sem_preco') then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_at.empresa_id, 'sem_preco', v_at.id, v_at.van_id, v_at.data,
            format('Atendimento de %s em %s sem preço cadastrado: %s.',
                   (select nome from public.cliente where id = v_at.cliente_id), to_char(v_at.data, 'DD/MM'), v_sem));
  end if;
end $$;

-- ---------------------------------------------------------------- gravar comissões
-- Comissões do atendimento: um tipo ligado ao serviço de cada item feito; G para os pets marcados pela equipe.
-- Quem recebe: a pessoa de banho e tosa da escala do dia e van.
--   1 pessoa com a comissão liberada → dela (valor próprio ou padrão; valor 0 = sem comissão);
--   escala com gente, mas ninguém liberado → sem comissão;
--   2 liberadas ou ninguém de banho e tosa na escala → pendente (valor padrão, Carlos decide).
-- Motorista nunca recebe. Tosa higiênica não tem tipo de comissão (faz parte do banho).
create function priv.gravar_comissoes(p_atendimento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_at     public.atendimento;
  v_equipe uuid[];
  r        record;
  v_lib    uuid[];
  v_valor  numeric;
begin
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if v_at.id is null or v_at.situacao <> 'finalizado' or v_at.comissoes_gravadas_em is not null then
    return;
  end if;

  select coalesce(array_agg(prestador_id), '{}') into v_equipe
  from public.escala where data = v_at.data and van_id = v_at.van_id and funcao <> 'motorista';

  for r in
    -- serviços feitos que geram comissão
    select i.id as item_id, i.pet_id, t.id as tipo_id, t.valor as padrao
    from public.atendimento_item i
    join public.tipo_comissao t on t.servico_id = i.servico_id and t.ativo and not t.marcada_pela_equipe
                               and t.empresa_id = i.empresa_id
    where i.atendimento_id = v_at.id and i.feito is distinct from false
    union all
    -- G: pet marcado pela equipe (item feito do pet com g)
    -- PROVISÓRIA (D-032): o G é o tipo ativo marcado pela equipe (o mais antigo, se houver mais de um)
    select null, g.pet_id, t.id, t.valor
    from (select distinct pet_id from public.atendimento_item
          where atendimento_id = v_at.id and g and feito is distinct from false) g
    cross join lateral (select id, valor from public.tipo_comissao
                        where empresa_id = v_at.empresa_id and ativo and marcada_pela_equipe
                        order by created_at, id limit 1) t
  loop
    continue when exists (select 1 from public.comissao
                          where atendimento_id = v_at.id and pet_id = r.pet_id and tipo_comissao_id = r.tipo_id);

    select coalesce(array_agg(pc.prestador_id), '{}') into v_lib
    from public.prestador_comissao pc
    join public.prestador p on p.id = pc.prestador_id and p.funcao <> 'motorista'
    where pc.tipo_comissao_id = r.tipo_id and pc.prestador_id = any (v_equipe);

    if cardinality(v_equipe) = 0 or cardinality(v_lib) > 1 then
      insert into public.comissao (empresa_id, atendimento_id, atendimento_item_id, pet_id, tipo_comissao_id,
                                   prestador_id, valor, pendente)
      values (v_at.empresa_id, v_at.id, r.item_id, r.pet_id, r.tipo_id, null, r.padrao, true);
    elsif cardinality(v_lib) = 1 then
      select coalesce(pc.valor, r.padrao) into v_valor
      from public.prestador_comissao pc where pc.prestador_id = v_lib[1] and pc.tipo_comissao_id = r.tipo_id;
      if v_valor > 0 then
        insert into public.comissao (empresa_id, atendimento_id, atendimento_item_id, pet_id, tipo_comissao_id,
                                     prestador_id, valor, pendente)
        values (v_at.empresa_id, v_at.id, r.item_id, r.pet_id, r.tipo_id, v_lib[1], v_valor, false);
      end if;
    end if;
  end loop;
  update public.atendimento set comissoes_gravadas_em = now() where id = v_at.id;
end $$;

revoke execute on function priv.gravar_valores(uuid), priv.gravar_comissoes(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- correções do admin
create function public.ajustar_valor_item(p_item uuid, p_valor numeric, p_motivo text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor < 0 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Diga o motivo do ajuste' using errcode = '22023';
  end if;
  update public.atendimento_item_valor
  set valor = round(p_valor, 2), ajustado = true, motivo = btrim(p_motivo)
  where atendimento_item_id = p_item;
  if not found then
    raise exception 'Este serviço ainda não tem valor gravado (atendimento não finalizado)' using errcode = '22023';
  end if;
end $$;

-- Define quem recebe uma comissão (resolve pendente) e o valor. Valor 0 = sem comissão.
create function public.definir_comissao(p_comissao uuid, p_prestador uuid, p_valor numeric) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor < 0 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_prestador is null or not exists (select 1 from public.prestador
                                        where id = p_prestador and funcao <> 'motorista') then
    raise exception 'Escolha a pessoa de banho e tosa' using errcode = '22023';
  end if;
  update public.comissao set prestador_id = p_prestador, valor = round(p_valor, 2), pendente = false
  where id = p_comissao;
  if not found then
    raise exception 'Comissão não encontrada' using errcode = '22023';
  end if;
end $$;

revoke execute on function public.ajustar_valor_item(uuid, numeric, text), public.definir_comissao(uuid, uuid, numeric)
  from public, anon;
grant execute on function public.ajustar_valor_item(uuid, numeric, text), public.definir_comissao(uuid, uuid, numeric)
  to authenticated;

-- preco_vigente: a tabela de preços é a da empresa do pet (dentro de funções security definer a RLS não filtra)
create or replace function public.preco_vigente(p_pet uuid, p_servico uuid, p_data date)
returns numeric
language sql stable set search_path = '' as $$
  with pet as (
    select id, empresa_id, cliente_id, raca_id, especie_id, porte from public.pet where id = p_pet
  ), tabela as (
    select t.id from public.tabela_preco t, pet where t.empresa_id = pet.empresa_id and t.vigencia_inicio <= p_data
    order by t.vigencia_inicio desc limit 1
  )
  select coalesce(
    (select pc.valor from public.preco_cliente pc, pet
      where pc.pet_id = pet.id and pc.servico_id = p_servico),
    (select pc.valor from public.preco_cliente pc, pet
      where pc.cliente_id = pet.cliente_id and pc.pet_id is null and pc.servico_id = p_servico),
    -- 3. preço exclusivo da raça vigente na data (valor vazio = encerrado: segue para a tabela)
    (select pr.valor from public.preco_raca pr, pet
      where pr.raca_id = pet.raca_id and pr.servico_id = p_servico and pr.vigencia_inicio <= p_data
      order by pr.vigencia_inicio desc limit 1),
    (select ps.valor from public.preco_servico ps, pet, tabela
      where ps.tabela_preco_id = tabela.id and ps.servico_id = p_servico
        and ps.especie_id = pet.especie_id and ps.porte = pet.porte)
  )
$$;
