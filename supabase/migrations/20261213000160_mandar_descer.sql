-- U48 · "Pode mandar descer" (Thábata 13/12): botão próprio no card de hoje antes do "No local". Um toque grava
-- registrar_evento com o tipo novo mandar_descer: acende um alerta próprio no card do Planejamento
-- (atendimento.mandar_descer_em; não mexe em alerta_motivo, nas horas nem na situação) e cria um aviso no sino.
-- O mesmo atendimento não gera outro aviso por 15 minutos. Sem WhatsApp (o Carlos liga para o cliente).
-- cliente.demora_descer: marcado na ficha do cliente; a van lê e destaca o botão.

alter type public.tipo_evento add value if not exists 'mandar_descer';

alter table public.atendimento add column mandar_descer_em timestamptz;
alter table public.cliente add column demora_descer boolean not null default false;

-- registrar_evento (cópia da 20261203000029, com o ramo mandar_descer e o nome no aviso de conflito)
create or replace function public.registrar_evento(p_id uuid, p_atendimento uuid, p_tipo public.tipo_evento,
                                        p_hora_celular timestamptz, p_dados jsonb default '{}')
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa  uuid := priv.empresa_id();
  v_van      uuid := priv.van_id();
  v_admin    boolean := priv.is_admin();
  v_at       public.atendimento;
  v_hora     timestamptz;
  v_motivo   text;
  v_conflito text;
  v_ids      uuid[];
  v_parada   int;
  v_ev       public.atendimento_evento;
  v_aplica   boolean;
  v_aviso    boolean := false;
begin
  if v_van is null and not v_admin then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_atendimento is null or p_tipo is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if p_tipo = 'finalizado' then
    raise exception 'Use o Finalizado da tela de finalização' using errcode = '22023';
  end if;
  if p_tipo = 'avisar_carlos' then
    v_motivo := nullif(btrim(coalesce(p_dados ->> 'motivo', '')), '');
    if v_motivo is null then
      raise exception 'Diga o motivo do aviso' using errcode = '22023';
    end if;
    v_motivo := left(v_motivo, 200);
  end if;
  if octet_length(coalesce(p_dados, '{}')::text) > 2000 then
    raise exception 'Dados da ação grandes demais' using errcode = '22023';
  end if;

  -- toques da van não contam como mudança de plano, nem quando o admin usa esta função
  -- (desligado antes de sair, para não valer para o resto da transação)
  perform set_config('app.toque_van', 'sim', true);
  v_hora := least(p_hora_celular, now());

  -- trava a van e o dia antes da linha (No local mexe na parada: sem travas em ordem cruzada)
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is not null then
    perform pg_advisory_xact_lock(hashtextextended('toque:' || v_at.van_id::text || ':' || v_at.data::text, 0));
  end if;
  -- trava o atendimento: reenvios simultâneos do mesmo id esperam e viram 'repetido'
  select * into v_at from public.atendimento
  where id = p_atendimento and empresa_id = v_empresa
  for update;

  -- mesmo id já gravado: só é 'repetido' se for da mesma empresa e do mesmo atendimento
  select * into v_ev from public.atendimento_evento where id = p_id;
  if v_ev.id is not null then
    if v_at.id is not null and v_ev.empresa_id = v_empresa and v_ev.atendimento_id = v_at.id
       and (v_admin or v_ev.van_id = v_van) then
      perform set_config('app.toque_van', '', true);
      return 'repetido';
    end if;
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;

  -- a van só registra no que é (ou foi, antes de o Carlos mudar) dela
  if v_at.id is null
     or (not v_admin and v_at.van_id <> v_van
         and not exists (select 1 from public.log_alteracao l
                         where l.tabela = 'atendimento' and l.registro_id = v_at.id
                           and l.empresa_id = v_empresa and l.campo = 'van_id'
                           and l.valor_antigo = to_jsonb(v_van)
                           and l.quando > v_hora)) then   -- saiu da van depois do toque
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;
  if v_hora < now() - interval '7 days' or v_at.data < priv.hoje() - 7 then
    raise exception 'Toque com mais de 7 dias não é aceito' using errcode = '22023';
  end if;

  -- cruzou com o Carlos?
  v_conflito := case
    when v_at.situacao = 'cancelado' then 'o atendimento foi cancelado'
    when not v_admin and v_at.van_id <> v_van then 'o atendimento foi passado para outra van'
    when not v_admin and v_at.data <> (v_hora at time zone 'America/Sao_Paulo')::date then 'o atendimento é de outro dia'
    when v_at.plano_alterado_em > v_hora then 'o Carlos mudou o atendimento depois do toque'
  end;

  -- PROVISÓRIA (D-031): cancelado, outra van ou outro dia → só evento, aviso e conflito_conferir;
  -- horas e situação não mudam (a ação antiga não estraga o plano novo do Carlos).
  -- Plano alterado depois do toque (mesma van e dia) → aplica e avisa.
  v_aplica := v_conflito is null or v_conflito = 'o Carlos mudou o atendimento depois do toque';

  -- aplica (nunca sobrescreve hora; nunca desfaz cancelamento)
  if not v_aplica then
    null;
  elsif p_tipo = 'no_local' then
    -- vale para a parada: atendimentos seguidos do mesmo condomínio, não cancelados
    select parada into v_parada from priv.paradas(v_at.data, v_at.van_id) where atendimento_id = v_at.id;
    select array[v_at.id] || coalesce(array_agg(atendimento_id), '{}') into v_ids
    from priv.paradas(v_at.data, v_at.van_id) where parada = v_parada;
    update public.atendimento set
      hora_no_local = coalesce(hora_no_local, v_hora),
      situacao = case when situacao = 'agendado' then 'em_andamento' else situacao end
    where id = any (v_ids);
  elsif p_tipo = 'iniciado' then
    update public.atendimento set
      hora_iniciado = coalesce(hora_iniciado, v_hora),
      situacao = case when situacao = 'agendado' then 'em_andamento' else situacao end
    where id = v_at.id;
  elsif p_tipo = 'entregue' then
    update public.atendimento set
      hora_entregue = coalesce(hora_entregue, v_hora),
      situacao = case when situacao = 'agendado' then 'em_andamento' else situacao end
    where id = v_at.id;
    perform priv.marcar_a_caminho(v_at.id, v_hora);
  elsif p_tipo = 'avisar_carlos' then
    update public.atendimento set alerta_motivo = v_motivo, alerta_em = v_hora
    where id = v_at.id and (alerta_em is null or alerta_em <= v_hora);   -- aviso antigo não apaga o novo
  elsif p_tipo = 'mandar_descer' then
    -- U48: alerta próprio (não mexe em alerta_motivo, horas nem situação); o mesmo atendimento não gera outro
    -- aviso por 15 minutos
    if v_at.mandar_descer_em is null or v_hora >= v_at.mandar_descer_em + interval '15 minutes' then
      update public.atendimento set mandar_descer_em = v_hora where id = v_at.id;
      v_aviso := true;
    end if;
  end if;

  insert into public.atendimento_evento
    (id, empresa_id, atendimento_id, tipo, hora_celular, dados, usuario_id, van_id, resultado)
  values (p_id, v_empresa, v_at.id, p_tipo, p_hora_celular, coalesce(p_dados, '{}'), auth.uid(),
          coalesce(v_van, v_at.van_id), (case when v_conflito is null then 'aplicado' else 'conflito' end)::public.resultado_evento);

  if v_conflito is not null then
    update public.atendimento set conflito_conferir = true where id = v_at.id;
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_empresa, 'conflito', v_at.id, coalesce(v_van, v_at.van_id), v_at.data,
            format('%s registrou "%s" às %s em %s (%s), mas %s.',
                   (select nome from public.van where id = coalesce(v_van, v_at.van_id)),
                   case p_tipo when 'no_local' then 'No local' when 'iniciado' then 'Iniciado'
                               when 'entregue' then 'Entregue' when 'mandar_descer' then 'Pode mandar descer'
                               else 'Avisar o Carlos' end,
                   to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI'),
                   (select nome from public.cliente where id = v_at.cliente_id),
                   to_char(v_at.data, 'DD/MM'), v_conflito));
    perform set_config('app.toque_van', '', true);
    return 'conflito';
  end if;
  if v_aviso then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_empresa, 'mandar_descer', v_at.id, v_at.van_id, v_at.data,
            format('%s: pode mandar %s descer · %s', (select nome from public.van where id = v_at.van_id),
                   (select nome from public.cliente where id = v_at.cliente_id),
                   to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI')));
  end if;
  perform set_config('app.toque_van', '', true);
  return 'aplicado';
end $$;
