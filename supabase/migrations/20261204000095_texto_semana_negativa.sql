-- 0095 · Texto do aviso de semana negativa (U08, da revisão da U01): a semana também fica negativa por ajuste à mão
-- negativo ou por desconto de saldo, não só por vales. Só muda a frase; o resto igual à 0063.

create or replace function priv.pagar(p_empresa uuid, p_prestador uuid, p_semana date, p_linha jsonb default null) returns text
language plpgsql set search_path = '' as $$
declare
  v_linha jsonb;
  v_total numeric;
begin
  if exists (select 1 from public.semana_pagamento where empresa_id = p_empresa and prestador_id = p_prestador
             and semana = p_semana and pago_em is not null) then
    return null;
  end if;
  v_linha := coalesce(p_linha, priv.pessoa_semana(p_empresa, p_prestador, p_semana));
  if (v_linha ->> 'ponto_pendente')::boolean then
    return 'tem dia de ponto pendente: corrija o ponto antes de pagar';
  end if;
  if (v_linha ->> 'sem_valor')::boolean then
    return 'falta o valor da diária ou da hora no cadastro';
  end if;
  if (v_linha ->> 'trabalhando_hoje')::boolean then
    return 'ainda está trabalhando hoje (ponto sem saída)';
  end if;
  v_total := (v_linha ->> 'total')::numeric;
  if v_total < 0 and jsonb_array_length(v_linha -> 'dias') = 0 then
    -- nada trabalhado: não "paga" R$ 0 toda semana; o saldo segue sozinho para a semana atual
    return 'sem dias nesta semana: o saldo negativo continua para a próxima';
  end if;
  if jsonb_array_length(v_linha -> 'dias') = 0 and (v_linha ->> 'total')::numeric = 0
     and jsonb_array_length(v_linha -> 'ajuste_semanas') = 0 then
    return 'nada a pagar nesta semana';
  end if;
  if v_total < 0 then
    -- R58 (D-074): paga R$ 0 e o negativo vira desconto na semana seguinte da pessoa (priv.ajustes_empresa)
    v_linha := v_linha || jsonb_build_object('total', 0, 'saldo_seguinte', v_total,
                                             'van_saldo', priv.van_da_semana(p_empresa, p_prestador, p_semana));
    -- pagar de novo depois de desmarcar: o aviso antigo é resolvido e entra um novo, com o valor de agora
    update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
    where empresa_id = p_empresa and tipo = 'semana_negativa' and resolvido_em is null and data = p_semana + 5
      and texto like '% de ' || (select nome from public.prestador where id = p_prestador) || ' fechou negativa%';
    insert into public.aviso (empresa_id, tipo, data, texto)
    values (p_empresa, 'semana_negativa', p_semana + 5,
            format('A semana de %s de %s fechou negativa (descontos maiores que o ganho): marcada como paga com R$ 0 e − R$ %s entra como desconto na semana seguinte.',
                   to_char(p_semana - 1, 'DD/MM'),
                   (select nome from public.prestador where id = p_prestador),
                   replace(to_char(-v_total, 'FM999999990.00'), '.', ',')));
  end if;
  insert into public.semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values (p_empresa, p_prestador, p_semana, now(), auth.uid(), v_linha)
  on conflict (empresa_id, prestador_id, semana) do update
    set pago_em = now(), pago_por = auth.uid(), congelado = v_linha;
  return null;
end $$;
