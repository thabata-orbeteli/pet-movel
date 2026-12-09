-- 0108 · A equipe fecha o caixa quando bate; o Carlos só revisa as diferenças (U18; Thábata 09/12, D-138)
-- - "Conferi o caixa" → bateu: o caixa fecha na hora, com o saldo calculado (o que passa para o dia seguinte),
--   reposição 0 e "fechado por" = o login da van. Reposição da emergência vira suprimento no dia seguinte.
-- - Não bateu: o caixa continua aberto e o Carlos recebe o aviso (como na 0107). Ele revisa e fecha em Caixas do
--   dia, podendo fechar com o valor que a equipe contou.
-- - A equipe esqueceu: nada trava; o Carlos fecha como antes ("Conferir e fechar").
-- - Conferência com o caixa já fechado é só guardada (não reabre nem refecha).

create or replace function public.conferir_caixa_van(p_id uuid, p_contado numeric, p_hora_celular timestamptz)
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
    if v_cx.fechado_em is null then   -- bateu: a equipe fecha
      update public.caixa_van
         set fechado_em = now(), fechado_por = auth.uid(), saldo_calculado = public.saldo_caixa(v_cx.id),
             saldo_conferido = v_calculado, reposicao = 0
       where id = v_cx.id;
    end if;
    return 'bateu';
  end if;
  insert into public.aviso (empresa_id, tipo, van_id, data, texto)
  values (v_cx.empresa_id, 'caixa_diferenca', v_cx.van_id, v_cx.data,
    format('%s conferiu o caixa de %s às %s e o dinheiro não bateu: contou R$ %s, o sistema calculou R$ %s (%s de R$ %s). O caixa ficou aberto para você revisar e fechar.',
      (select nome from public.van where id = v_cx.van_id), to_char(v_cx.data, 'DD/MM'),
      to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI'),
      replace(to_char(v_contado, 'FM999999990.00'), '.', ','),
      replace(to_char(v_calculado, 'FM999999990.00'), '.', ','),
      case when v_contado > v_calculado then 'sobra' else 'falta' end,
      replace(to_char(abs(v_contado - v_calculado), 'FM999999990.00'), '.', ',')));
  return 'diferente';
end $$;
