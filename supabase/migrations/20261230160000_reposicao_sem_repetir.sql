-- Reposição sem item repetido no dia (Tata 30/12): cada van pede o mesmo item uma vez por dia, também quando o nome é
-- escrito em "+ Outro" (maiúsculas e espaços não contam). Apagar o pedido libera o item. Reparos não muda.
-- Os repetidos já gravados ficam como estão.

create function priv.reposicao_ja_pedida(p_van uuid, p_dia date, p_texto text, p_menos uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pedido_equipe p
     where p.van_id = p_van and p.aba = 'reposicao' and p.id <> p_menos
       and (least(p.hora_celular, p.created_at) at time zone 'America/Sao_Paulo')::date = p_dia
       and lower(regexp_replace(btrim(p.texto), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(p_texto), '\s+', ' ', 'g')))
$$;
revoke execute on function priv.reposicao_ja_pedida(uuid, date, text, uuid) from public, anon, authenticated;

create or replace function public.registrar_pedido_equipe(p_id uuid, p_aba text, p_texto text, p_quem uuid, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_ped     public.pedido_equipe;
  v_texto   text;
  v_quem    uuid := p_quem;
  v_dia     date := (least(p_hora_celular, now()) at time zone 'America/Sao_Paulo')::date;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_ped from public.pedido_equipe where id = p_id;
  if v_ped.id is not null then
    if v_ped.empresa_id = v_empresa and v_ped.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Pedido não encontrado' using errcode = '22023';
  end if;
  if p_aba is null or p_aba not in ('reposicao', 'reparo') then
    raise exception 'Escolha Reposição ou Reparos' using errcode = '22023';
  end if;
  v_texto := priv.texto_pedido(p_texto);
  -- U111: a van não diz mais quem pediu; vem da escala do dia (Reposição = banhista, Reparos = motorista).
  -- Pedido antigo ainda na fila do celular pode trazer a pessoa: continua valendo.
  if p_quem is not null then
    perform priv.conferir_quem_pede(p_quem);
  else
    v_quem := priv.quem_da_escala(v_van, v_dia,
                                  case p_aba when 'reposicao' then 'banhista' else 'motorista' end);
  end if;

  -- O mesmo item de Reposição entra uma vez por dia em cada van. Dois celulares da van sem sinal podem mandar o
  -- mesmo item: o segundo é dado como entregue ('repetido') e a lista mostra só o primeiro.
  if p_aba = 'reposicao' then
    perform pg_advisory_xact_lock(hashtextextended('pedido_reposicao:' || v_van::text, 0));
    if priv.reposicao_ja_pedida(v_van, v_dia, v_texto, p_id) then
      return 'repetido';
    end if;
  end if;

  insert into public.pedido_equipe (id, empresa_id, van_id, aba, texto, quem_pediu, hora_celular)
  values (p_id, v_empresa, v_van, p_aba, v_texto, v_quem, p_hora_celular)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  insert into public.aviso (id, empresa_id, tipo, van_id, data, texto)
  select p_id, v_empresa, 'pedido_equipe', v_van, v_dia,
         format('%s · %s: %s%s', v.nome, case p_aba when 'reposicao' then 'Reposição' else 'Reparos' end, v_texto,
                coalesce(' (' || p.nome || ')', ''))
    from public.van v left join public.prestador p on p.id = v_quem
   where v.id = v_van
  on conflict (id) do nothing;
  return 'aplicado';
end $$;

create or replace function public.editar_pedido_equipe(p_pedido uuid, p_texto text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_ped   public.pedido_equipe := priv.pedido_da_van(p_pedido);
  v_texto text := priv.texto_pedido(p_texto);
begin
  if v_ped.resolvido_em is not null then
    raise exception 'Pedido já resolvido: não muda mais' using errcode = '22023';
  end if;
  if v_ped.aba = 'reposicao' then
    perform pg_advisory_xact_lock(hashtextextended('pedido_reposicao:' || v_ped.van_id::text, 0));
    if priv.reposicao_ja_pedida(v_ped.van_id, (least(v_ped.hora_celular, v_ped.created_at) at time zone 'America/Sao_Paulo')::date,
                                v_texto, v_ped.id) then
      raise exception 'Este item já foi pedido hoje' using errcode = '22023';
    end if;
  end if;
  update public.pedido_equipe set texto = v_texto where id = v_ped.id and texto is distinct from v_texto;
  return 'aplicado';
end $$;
