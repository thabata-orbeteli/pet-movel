-- U49 · Anotação fixa do pet pela equipe (Thábata 13/12). Separada de pet.observacoes (que é do Carlos).
-- A van grava pela fila offline (anotar_pet), só em pet de atendimento de hoje da própria van; a anotação nova
-- substitui a anterior (o histórico fica na auditoria do pet) e cai no sino. O Carlos edita ou apaga na ficha
-- do pet (update direto, política de admin). A van já lê a linha do pet (política van_le), então lê a anotação.

alter table public.pet
  add column nota_equipe    text check (length(nota_equipe) <= 500),
  add column nota_equipe_em timestamptz;   -- hora (do celular) da última anotação da equipe

create function public.anotar_pet(p_atendimento uuid, p_pet uuid, p_texto text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_admin   boolean := priv.is_admin();
  v_texto   text := left(nullif(btrim(coalesce(p_texto, '')), ''), 500);
  v_hora    timestamptz;
  v_at      public.atendimento;
  v_pet     public.pet;
begin
  if v_van is null and not v_admin then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_atendimento is null or p_pet is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if v_texto is null then
    raise exception 'Escreva a anotação' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());

  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  -- só pet de atendimento de hoje (do dia do toque, para a fila que chega depois da meia-noite) da própria van
  if v_at.id is null
     or (not v_admin and v_at.van_id is distinct from v_van)
     or v_at.data <> (v_hora at time zone 'America/Sao_Paulo')::date
     or v_at.data < priv.hoje() - 1
     or not exists (select 1 from public.atendimento_item i where i.atendimento_id = v_at.id and i.pet_id = p_pet) then
    raise exception 'Pet não encontrado no atendimento de hoje' using errcode = '22023';
  end if;

  select * into v_pet from public.pet where id = p_pet and empresa_id = v_empresa for update;
  -- reenvio da fila (mesma hora) ou anotação mais antiga que a gravada: não muda nada
  if v_pet.nota_equipe_em is not null and v_hora <= v_pet.nota_equipe_em then
    return 'repetido';
  end if;

  update public.pet set nota_equipe = v_texto, nota_equipe_em = v_hora where id = v_pet.id;
  insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
  values (v_empresa, 'nota_pet', v_at.id, v_at.van_id, v_at.data,
          format('%s anotou no pet %s (%s): %s', (select nome from public.van where id = v_at.van_id), v_pet.nome,
                 (select nome from public.cliente where id = v_pet.cliente_id), v_texto));
  return 'aplicado';
end $$;

revoke execute on function public.anotar_pet(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.anotar_pet(uuid, uuid, text, timestamptz) to authenticated;
