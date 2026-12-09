-- 0107 · Caixa da van: "Conferi o caixa" pela equipe, nome "Suprimento" e teto de R$ 500 pela van (U17; Thábata 09/12, D-134, D-135)
-- - A equipe, no fim do dia, conta o dinheiro da van e confirma no celular. A tela manda o valor contado (no "Bate",
--   é o saldo que ela mostra). O banco guarda o saldo calculado na hora e o contado; se forem diferentes, o Carlos
--   recebe aviso no sino com a diferença. O "Conferir e fechar" do Carlos continua igual (D-127) e mostra a
--   confirmação da equipe.
-- - Pode conferir de novo (ex.: depois de um gasto esquecido): vale a última; cada conferência diferente gera aviso.
--   Reenvio do mesmo id (fila offline) não grava de novo nem repete o aviso.
-- - Caixa já fechado pelo Carlos: a conferência é guardada do mesmo jeito (com aviso, se não bater).
-- - "Carlos deixou" passa a se chamar "Suprimento" nas mensagens (o tipo no banco continua 'dinheiro_carlos').
-- - Teto da van: R$ 500 de suprimento no dia (era R$ 1.000; Thábata 09/12, D-134). O Carlos lança sem teto.

alter table public.caixa_van
  add column equipe_conferiu_em      timestamptz,
  add column equipe_conferiu_por     uuid references public.usuario(id),
  add column equipe_conferencia_id   uuid,
  add column equipe_saldo_calculado  numeric(10,2),
  add column equipe_contado          numeric(10,2) check (equipe_contado >= 0),
  add constraint caixa_van_equipe_conferiu_check
    check ((equipe_conferiu_em is null) = (equipe_contado is null)
       and (equipe_conferiu_em is null) = (equipe_saldo_calculado is null));

select priv.fk_empresa('public.caixa_van'::regclass, 'equipe_conferiu_por', 'public.usuario'::regclass);

-- Van: "Conferi o caixa". Devolve 'bateu', 'diferente' ou 'repetido'.
create function public.conferir_caixa_van(p_id uuid, p_contado numeric, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hora      timestamptz := least(p_hora_celular, now());
  v_cx        public.caixa_van;
  v_calculado numeric(10,2);
  v_contado   numeric(10,2) := round(p_contado, 2);
begin
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if p_contado is null or v_contado < 0 or v_contado > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  v_cx := priv.caixa_do_toque(v_hora);   -- só o caixa da própria van (trava o caixa)
  if v_cx.equipe_conferencia_id = p_id then
    return 'repetido';
  end if;
  v_calculado := greatest(public.saldo_caixa(v_cx.id), 0);
  update public.caixa_van
     set equipe_conferiu_em = v_hora, equipe_conferiu_por = auth.uid(), equipe_conferencia_id = p_id,
         equipe_saldo_calculado = v_calculado, equipe_contado = v_contado
   where id = v_cx.id;
  if v_contado = v_calculado then
    return 'bateu';
  end if;
  insert into public.aviso (empresa_id, tipo, van_id, data, texto)
  values (v_cx.empresa_id, 'caixa_diferenca', v_cx.van_id, v_cx.data,
    format('%s conferiu o caixa de %s às %s e o dinheiro não bateu: contou R$ %s, o sistema calculou R$ %s (%s de R$ %s).',
      (select nome from public.van where id = v_cx.van_id), to_char(v_cx.data, 'DD/MM'),
      to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI'),
      replace(to_char(v_contado, 'FM999999990.00'), '.', ','),
      replace(to_char(v_calculado, 'FM999999990.00'), '.', ','),
      case when v_contado > v_calculado then 'sobra' else 'falta' end,
      replace(to_char(abs(v_contado - v_calculado), 'FM999999990.00'), '.', ',')));
  return 'diferente';
end $$;

revoke execute on function public.conferir_caixa_van(uuid, numeric, timestamptz) from public, anon;
grant execute on function public.conferir_caixa_van(uuid, numeric, timestamptz) to authenticated;

-- Nome novo e teto de R$ 500 (o resto como na 0104).
create or replace function public.registrar_dinheiro_carlos(p_id uuid, p_valor numeric, p_hora_celular timestamptz,
                                                            p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hora timestamptz := least(p_hora_celular, now());
  v_cx   public.caixa_van;
  v_apos boolean;
begin
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if priv.movimento_repetido(p_id) then
    return 'repetido';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  v_cx := priv.caixa_do_toque(v_hora);
  v_apos := v_cx.fechado_em is not null;
  -- D-134 (Thábata 09/12): a van registra até R$ 500 no dia; o lançado pelo Carlos não conta
  if round(p_valor, 2) + (select coalesce(sum(m.valor), 0) from public.movimento_caixa m
                          where m.caixa_van_id = v_cx.id and m.tipo = 'dinheiro_carlos' and m.id <> p_id
                            and exists (select 1 from public.usuario u where u.id = m.usuario_id and u.van_id is not null)) > 500 then
    raise exception 'A van registra até R$ 500 de suprimento no dia; acima disso, o Carlos lança' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, descricao, hora_celular, usuario_id,
                                      apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'dinheiro_carlos', round(p_valor, 2),
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  if v_apos then
    perform priv.avisar_apos_fechamento(v_cx, 'suprimento', p_valor, v_hora);
    return 'apos_fechamento';
  end if;
  return 'aplicado';
end $$;
