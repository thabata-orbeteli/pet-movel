-- 0094 · Fechar o caixa sem pedir o dinheiro contado (U06; Thábata 04/12, D-044)
-- "Conferir e fechar" mostra o saldo calculado e fecha. A tela manda p_saldo_conferido nulo: o banco guarda o saldo
-- calculado por ele mesmo como conferido (é o que passa para o dia seguinte, com a reposição). Saldo calculado
-- negativo (lançamento errado) fica 0, como já exigia o campo. Valor informado continua aceito.

create or replace function public.fechar_caixa(p_caixa uuid, p_saldo_conferido numeric, p_reposicao numeric default 0,
                                               p_observacao text default null)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_calculado numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_saldo_conferido < 0 or coalesce(p_reposicao, 0) < 0 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  perform 1 from public.caixa_van where id = p_caixa and fechado_em is null for update;
  if not found then
    raise exception 'Caixa não encontrado ou já fechado' using errcode = '22023';
  end if;
  v_calculado := public.saldo_caixa(p_caixa);
  update public.caixa_van set
    fechado_em = now(), fechado_por = auth.uid(),
    saldo_conferido = round(coalesce(p_saldo_conferido, greatest(v_calculado, 0)), 2),
    saldo_calculado = v_calculado,
    reposicao = round(coalesce(p_reposicao, 0), 2), observacao = nullif(btrim(coalesce(p_observacao, '')), '')
  where id = p_caixa;
end $$;
