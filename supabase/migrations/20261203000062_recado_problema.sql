-- R57 (D-080.12): botão "Problema" na finalização da van.
-- atendimento.recado_problema marca o recado da equipe como problema (um toque); aparece destacado no
-- planejamento e conta nos relatórios de prestadores ("recados de problema").
-- finalizar_atendimento ganha p_recado_problema (padrão falso): ações antigas na fila offline continuam valendo.
-- Pode vir sem texto de recado (a equipe só apertou "Problema"). Uma finalização repetida (outro celular)
-- pode acrescentar o "problema", nunca tirar.

alter table public.atendimento add column recado_problema boolean not null default false;
comment on column public.atendimento.recado_problema is 'A equipe marcou o recado como problema (botão "Problema" na finalização)';

drop function public.finalizar_atendimento(uuid, uuid, timestamptz, uuid[], jsonb, uuid[], text);

create function public.finalizar_atendimento(
  p_id uuid, p_atendimento uuid, p_hora_celular timestamptz,
  p_itens_feitos uuid[] default '{}', p_a_mais jsonb default '[]', p_pets_g uuid[] default '{}',
  p_recado text default null, p_recado_problema boolean default false)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa  uuid := priv.empresa_id();
  v_van      uuid := priv.van_id();
  v_admin    boolean := priv.is_admin();
  v_at       public.atendimento;
  v_ev       public.atendimento_evento;
  v_hora     timestamptz;
  v_conflito text;
  v_res      public.resultado_evento;
  v_recado   text := nullif(btrim(coalesce(p_recado, '')), '');
  v_problema boolean := coalesce(p_recado_problema, false);
  r          record;
  v_extra    uuid[] := '{}';
  v_item     uuid;
  v_mudou    boolean;
  v_feitos   uuid[];
  v_g        uuid[];
begin
  if v_van is null and not v_admin then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_atendimento is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_a_mais, '[]')) <> 'array' or jsonb_array_length(coalesce(p_a_mais, '[]')) > 20
     or cardinality(coalesce(p_itens_feitos, '{}')) > 50 or cardinality(coalesce(p_pets_g, '{}')) > 20
     or octet_length(coalesce(p_a_mais, '[]')::text) > 2000
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_a_mais) = 'array' then p_a_mais else '[]' end) e
                where coalesce(e ->> 'pet_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or coalesce(e ->> 'servico_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'Dados da finalização inválidos' using errcode = '22023';
  end if;
  v_recado := left(v_recado, 500);
  v_hora := least(p_hora_celular, now());

  -- mesma ordem de travas da registrar_evento: van e dia, depois o atendimento
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is not null then
    perform pg_advisory_xact_lock(hashtextextended('toque:' || v_at.van_id::text || ':' || v_at.data::text, 0));
  end if;
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa for update;

  select * into v_ev from public.atendimento_evento where id = p_id;
  if v_ev.id is not null then
    if v_at.id is not null and v_ev.empresa_id = v_empresa and v_ev.atendimento_id = v_at.id
       and v_ev.tipo = 'finalizado' and (v_admin or v_ev.van_id = v_van) then
      return 'repetido';
    end if;
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;

  v_conflito := priv.conflito_do_toque(v_at, v_van, v_admin, v_hora);
  if v_admin and v_at.data > priv.hoje() then
    raise exception 'Só dá para finalizar atendimento de hoje ou de dias passados' using errcode = '22023';
  end if;
  v_mudou := coalesce(v_conflito = 'o Carlos mudou o atendimento depois do toque', false);
  perform set_config('app.toque_van', 'sim', true);

  if v_conflito is not null and v_conflito <> 'o Carlos mudou o atendimento depois do toque' then
    v_res := 'conflito';                       -- só evento e aviso (D-031)
  elsif v_at.situacao = 'finalizado' then
    -- já finalizado (outro celular, ou o Carlos): guarda e não muda; se o que a van marcou for diferente
    -- do que ficou gravado, o Carlos confere
    v_res := 'repetido';
    if coalesce(p_a_mais, '[]') <> '[]'::jsonb
       or (select coalesce(array_agg(x order by x), '{}') from unnest(coalesce(p_itens_feitos, '{}')) x)
          <> (select coalesce(array_agg(id order by id), '{}') from public.atendimento_item
              where atendimento_id = v_at.id and feito and origem = 'agendado')
       or (select coalesce(array_agg(distinct x order by x), '{}') from unnest(coalesce(p_pets_g, '{}')) x)
          <> (select coalesce(array_agg(distinct pet_id order by pet_id), '{}') from public.atendimento_item
              where atendimento_id = v_at.id and g) then
      v_res := 'conflito';
      v_conflito := 'o atendimento já estava finalizado com outros serviços';
    end if;
    if v_recado is not null and v_at.recado_equipe is null then
      update public.atendimento set recado_equipe = v_recado where id = v_at.id;
    end if;
    if v_problema and not v_at.recado_problema then
      update public.atendimento set recado_problema = true where id = v_at.id;
    end if;
  else
    v_res := case when v_conflito is null then 'aplicado' else 'conflito' end;

    -- serviços a mais: pet ativo do cliente, serviço ativo
    -- (se o Carlos mexeu depois do toque, o que não existe mais é ignorado e ele confere pelo aviso)
    for r in select (e ->> 'pet_id')::uuid as pet_id, (e ->> 'servico_id')::uuid as servico_id
             from jsonb_array_elements(coalesce(p_a_mais, '[]')) e loop
      if not exists (select 1 from public.pet where id = r.pet_id and cliente_id = v_at.cliente_id and ativo)
         or not exists (select 1 from public.servico where id = r.servico_id and empresa_id = v_empresa and ativo) then
        continue when v_mudou;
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
    select coalesce(array_agg(distinct i.pet_id), '{}') into v_g from public.atendimento_item i
    where i.atendimento_id = v_at.id and i.pet_id = any (coalesce(p_pets_g, '{}'));
    if not v_mudou then
      if cardinality(v_feitos) <> (select count(distinct x) from unnest(coalesce(p_itens_feitos, '{}')) x) then
        raise exception 'Serviço não encontrado neste atendimento' using errcode = '22023';
      end if;
      if cardinality(v_g) <> (select count(distinct x) from unnest(coalesce(p_pets_g, '{}')) x) then
        raise exception 'O G só vale para pet atendido' using errcode = '22023';
      end if;
    end if;
    if cardinality(v_feitos || v_extra) = 0 and not v_mudou then
      raise exception 'Marque pelo menos um serviço feito' using errcode = '22023';
    end if;

    -- item que o Carlos pôs depois do toque fica sem marcar (nulo = conta como feito; ele confere pelo aviso)
    update public.atendimento_item set
      feito = case when id = any (v_feitos || v_extra) then true
                   when v_mudou and created_at > v_hora then null
                   else false end,
      g = pet_id = any (v_g)
    where atendimento_id = v_at.id;

    update public.atendimento set
      situacao = 'finalizado', hora_finalizado = v_hora,
      recado_equipe = coalesce(v_recado, recado_equipe),
      recado_problema = recado_problema or v_problema
    where id = v_at.id;

    perform priv.gravar_valores(v_at.id);
    perform priv.gravar_comissoes(v_at.id);
    perform priv.marcar_a_caminho(v_at.id, v_hora);
  end if;

  insert into public.atendimento_evento
    (id, empresa_id, atendimento_id, tipo, hora_celular, dados, usuario_id, van_id, resultado)
  values (p_id, v_empresa, v_at.id, 'finalizado', p_hora_celular,
          jsonb_build_object('itens_feitos', coalesce(p_itens_feitos, '{}'), 'a_mais', coalesce(p_a_mais, '[]'),
                             'pets_g', coalesce(p_pets_g, '{}'), 'recado', v_recado,
                             'recado_problema', v_problema),
          auth.uid(), coalesce(v_van, v_at.van_id), v_res);

  if v_res = 'conflito' then
    update public.atendimento set conflito_conferir = true where id = v_at.id;
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_empresa, 'conflito', v_at.id, coalesce(v_van, v_at.van_id), v_at.data,
            format('%s registrou "Finalizado" às %s em %s (%s), mas %s.',
                   (select nome from public.van where id = coalesce(v_van, v_at.van_id)),
                   to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI'),
                   (select nome from public.cliente where id = v_at.cliente_id),
                   to_char(v_at.data, 'DD/MM'), v_conflito));
  end if;
  perform set_config('app.toque_van', '', true);
  return v_res::text;
end $$;

revoke execute on function
  public.finalizar_atendimento(uuid, uuid, timestamptz, uuid[], jsonb, uuid[], text, boolean) from public, anon;
grant execute on function
  public.finalizar_atendimento(uuid, uuid, timestamptz, uuid[], jsonb, uuid[], text, boolean) to authenticated;

-- o "Problema" é registro do que aconteceu (sem valor): a van ainda pode mandar depois do fechamento do mês
create or replace function priv.atendimento_mes_fechado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_livres text[] := array['hora_no_local', 'hora_iniciado', 'hora_entregue', 'hora_a_caminho', 'alerta_motivo',
                           'alerta_em', 'recado_equipe', 'recado_problema', 'conflito_conferir', 'updated_at',
                           -- comissão é paga por semana (não fecha com o mês): correção de escala atrasada refaz
                           'comissoes_gravadas_em'];
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if tg_op = 'UPDATE' and (to_jsonb(new) - v_livres) = (to_jsonb(old) - v_livres) then
      return new;
    end if;
    perform priv.recusar_mes_fechado(old.empresa_id, old.data);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform priv.recusar_mes_fechado(new.empresa_id, new.data);
    return new;
  end if;
  return old;
end $$;
