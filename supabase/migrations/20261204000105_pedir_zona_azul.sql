-- 0105 · U13 · "Pedir zona azul" no app da van: um toque vira aviso no sino do Carlos.
-- pedir_zona_azul(id, atendimento, hora_celular) → 'aplicado' ou 'repetido'.
-- - Sem tabela nem tipo novo (D-136): o pedido é o próprio aviso (tipo 'zona_azul'), com o id gerado no
--   celular: reenvio do mesmo id = 'repetido'.
-- - Pedido do mesmo atendimento nos últimos 30 min (hora do servidor) = 'repetido', sem aviso novo.
-- - Só a van logada, só atendimento dela, de hoje e não cancelado. Devolve só o texto do resultado
--   (nenhum telefone ou valor). O Carlos marca como visto no sino (resolver_aviso).

create function public.pedir_zona_azul(p_id uuid, p_atendimento uuid, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_at      public.atendimento;
  v_av      public.aviso;
  v_hora    timestamptz;
  v_texto   text;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_atendimento is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());

  -- dois pedidos simultâneos do mesmo atendimento: o segundo espera e vira 'repetido'
  perform pg_advisory_xact_lock(hashtextextended('zona_azul:' || p_atendimento::text, 0));

  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;

  -- mesmo id já gravado: 'repetido' só se for da mesma empresa e do mesmo atendimento
  select * into v_av from public.aviso where id = p_id;
  if v_av.id is not null then
    if v_av.empresa_id = v_empresa and v_av.tipo = 'zona_azul' and v_av.atendimento_id = p_atendimento then
      return 'repetido';
    end if;
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;

  if v_at.id is null or v_at.van_id is distinct from v_van then
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;
  if v_at.data <> priv.hoje() then
    raise exception 'Pedido de zona azul só vale para os atendimentos de hoje' using errcode = '22023';
  end if;
  if v_at.situacao = 'cancelado' then
    raise exception 'Atendimento cancelado' using errcode = '22023';
  end if;

  if exists (select 1 from public.aviso a
             where a.empresa_id = v_empresa and a.tipo = 'zona_azul' and a.atendimento_id = v_at.id
               and a.created_at > now() - interval '30 minutes') then
    return 'repetido';
  end if;

  select format('%s pede zona azul · %s · %s · %s',
           v.nome,
           concat_ws(' · ', co.nome, c.nome),
           coalesce(nullif(concat_ws(' · ',
             nullif(concat_ws(', ', nullif(coalesce(co.rua, c.rua), ''), nullif(coalesce(co.numero, c.numero), '')), ''),
             nullif(coalesce(co.bairro, c.bairro), '')), ''), 'endereço não cadastrado'),
           to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI'))
    into v_texto
  from public.van v, public.cliente c
  left join public.condominio co on co.id = c.condominio_id
  where v.id = v_van and c.id = v_at.cliente_id;

  insert into public.aviso (id, empresa_id, tipo, atendimento_id, van_id, data, texto)
  values (p_id, v_empresa, 'zona_azul', v_at.id, v_van, v_at.data, v_texto);
  return 'aplicado';
end $$;

revoke execute on function public.pedir_zona_azul(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.pedir_zona_azul(uuid, uuid, timestamptz) to authenticated;
