-- 0073 · Trocar de van sem limite (R68; Thábata, 04/12, na D-034: "vai que algo acontece")
-- mover_atendimento(atendimento, van, posição, motivo):
-- - "No local" e "Iniciado" agora podem ir para outra van (ex.: a van quebrou). Os toques já feitos ficam
--   guardados; a van nova passa a ver o atendimento e a antiga deixa de ver (a leitura da van é pela van_id).
--   Toque atrasado da van antiga: guardado, sem efeito, com aviso (D-031, registrar_evento).
-- - Finalizado também, com motivo obrigatório: o registro vai para atendimento_correcao (só admin) e as
--   comissões automáticas são refeitas pela escala da van nova (as definidas à mão ficam, como na R35/T41).
--   O faturamento por van acompanha (é pela van do atendimento). Finalizado continua sem reordenar na mesma van.
-- - Mês fechado continua travando (gatilho atendimento_mes_fechado). Cancelado não muda de lugar.
-- - Agora security definer (precisa das travas e de refazer comissões): só admin, sempre filtrando a empresa.
-- PROVISÓRIA (D-106): ver docs/decisoes-pendentes.md.

drop function public.mover_atendimento(uuid, uuid, int);
create function public.mover_atendimento(p_atendimento uuid, p_van uuid, p_posicao int, p_motivo text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_at      public.atendimento;
  v_ids     uuid[];
  v_trava   uuid;
  v_antes   public.atendimento;
  v_manual  text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is null then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;

  -- mesma ordem de travas da finalização e da correção (toque, escala, linha), as vans em ordem fixa.
  -- A trava "toque" vale também para reordenar na mesma van (o toque da van renumera a parada).
  for v_trava in select distinct x from unnest(array[v_at.van_id, p_van]) x order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('toque:' || v_trava::text || ':' || v_at.data::text, 0));
  end loop;
  if v_at.van_id <> p_van then
    for v_trava in select x from unnest(array[v_at.van_id, p_van]) x order by x::text loop
      perform priv.travar_escala(v_trava, v_at.data);
    end loop;
  end if;
  v_antes := v_at;
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa for update;
  -- outra sessão mexeu entre a leitura e a trava: as travas podem ser das vans erradas
  if (v_at.van_id, v_at.data) is distinct from (v_antes.van_id, v_antes.data) then
    raise exception 'O atendimento acabou de mudar: recarregue e tente de novo' using errcode = '40001';
  end if;

  if v_at.situacao = 'cancelado' then
    raise exception 'Atendimento cancelado não muda de lugar' using errcode = '22023';
  end if;
  if v_at.situacao = 'finalizado' and v_at.van_id = p_van then
    raise exception 'Atendimento finalizado não muda de lugar na mesma van' using errcode = '22023';
  end if;
  if v_at.situacao = 'finalizado' and v_motivo is null then
    raise exception 'Diga o motivo para trocar de van um atendimento finalizado' using errcode = '22023';
  end if;

  if v_at.van_id <> p_van then
    update public.atendimento set van_id = p_van where id = p_atendimento;
    -- renumera a lista que ele deixou
    update public.atendimento a set ordem = x.n
    from (select id, row_number() over (order by ordem, id) as n from public.atendimento
           where empresa_id = v_empresa and data = v_at.data and van_id = v_at.van_id) x
    where a.id = x.id and a.ordem is distinct from x.n;

    if v_at.situacao = 'finalizado' then
      insert into public.atendimento_correcao (empresa_id, atendimento_id, usuario_id, motivo, itens_feitos, pets_g)
      select v_empresa, v_at.id, auth.uid(),
             left(format('Trocou de van (%s → %s): %s', (select nome from public.van where id = v_at.van_id),
                         (select nome from public.van where id = p_van), v_motivo), 300),
             coalesce(array_agg(i.id) filter (where i.feito is distinct from false), '{}'),
             coalesce(array_agg(distinct i.pet_id) filter (where i.g and i.feito is distinct from false), '{}')
      from public.atendimento_item i where i.atendimento_id = v_at.id;
      -- comissões automáticas pela escala da van nova (as definidas à mão ficam)
      delete from public.comissao c where c.atendimento_id = v_at.id and not c.definida_pelo_carlos
        and exists (select 1 from public.tipo_comissao t where t.id = c.tipo_comissao_id and t.ativo);
      update public.atendimento set comissoes_gravadas_em = null where id = v_at.id;
      perform priv.gravar_comissoes(v_at.id);

      -- comissão definida à mão fica com quem estava: o Carlos confere
      select string_agg(distinct t.nome, ', ') into v_manual
      from public.comissao c join public.tipo_comissao t on t.id = c.tipo_comissao_id
      where c.atendimento_id = v_at.id and c.definida_pelo_carlos;
      if v_manual is not null then
        insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
        values (v_empresa, 'comissao_conferir', v_at.id, p_van, v_at.data,
                format('Atendimento de %s em %s trocou de van: as comissões foram refeitas pela escala da van nova, mas a definida à mão (%s) ficou como estava. Confira.',
                       (select nome from public.cliente where id = v_at.cliente_id), to_char(v_at.data, 'DD/MM'), v_manual));
      end if;
      -- já recebido no caixa da van antiga: a van nova ainda pode mostrar o valor a receber
      if exists (select 1 from public.movimento_caixa m join public.caixa_van cx on cx.id = m.caixa_van_id
                 where m.empresa_id = v_empresa and m.tipo = 'recebimento' and cx.van_id = v_antes.van_id
                   and (m.atendimento_id = v_at.id or (m.cliente_id = v_at.cliente_id and cx.data = v_at.data))) then
        insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
        values (v_empresa, 'recebimento_outra_van', v_at.id, p_van, v_at.data,
                format('Atendimento de %s em %s trocou de van, mas já tem recebimento no caixa da %s. Confira para a van nova não cobrar de novo.',
                       (select nome from public.cliente where id = v_at.cliente_id), to_char(v_at.data, 'DD/MM'),
                       (select nome from public.van where id = v_antes.van_id)));
      end if;
    end if;
  end if;

  -- lista de destino sem ele, e ele inserido na posição pedida (1 = primeiro)
  select array_agg(id order by ordem, id) into v_ids from public.atendimento
  where empresa_id = v_empresa and data = v_at.data and van_id = p_van and id <> p_atendimento;
  v_ids := coalesce(v_ids, '{}');
  p_posicao := greatest(1, least(coalesce(p_posicao, 1), cardinality(v_ids) + 1));
  v_ids := v_ids[1:p_posicao - 1] || p_atendimento || v_ids[p_posicao:];

  update public.atendimento a set ordem = x.n
  from unnest(v_ids) with ordinality as x(id, n)
  where a.id = x.id and a.ordem is distinct from x.n;
end $$;

revoke execute on function public.mover_atendimento(uuid, uuid, int, text) from public, anon;
grant execute on function public.mover_atendimento(uuid, uuid, int, text) to authenticated;
