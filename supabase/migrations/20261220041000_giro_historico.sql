-- Histórico do giro (Tata 20/12): o giro de cada mês, um embaixo do outro, para o relatório.
-- O giro não é gravado: cada mês é recalculado pelas datas (mesma conta de giro_empresa, priv.giro_foto).
-- O que fica gravado é só o saldo da conta digitado (public.saldo_conta) e, quando há, o extrato importado.
-- - giro_historico(de, ate): uma foto por mês, de 'de' até 'ate' (no máximo 60 meses), do mais antigo ao mais novo,
--   com 'variacao' contra o mês anterior (nula se faltar o saldo de um dos dois). Só admin.

create function public.giro_historico(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_de      date := date_trunc('month', p_de)::date;
  v_ate     date := date_trunc('month', p_ate)::date;
  v_mes     date;
  v_foto    jsonb;
  v_ant     jsonb;
  v_lista   jsonb := '[]'::jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_de is null or v_ate is null or v_de > v_ate then
    raise exception 'Diga o período do histórico' using errcode = '22023';
  end if;
  if v_de < (v_ate - interval '59 months')::date then
    raise exception 'O histórico do giro vai até 60 meses' using errcode = '22023';
  end if;
  v_ant := priv.giro_foto(v_empresa, (v_de - interval '1 month')::date);
  v_mes := v_de;
  while v_mes <= v_ate loop
    v_foto := priv.giro_foto(v_empresa, v_mes);
    v_lista := v_lista || jsonb_build_array(v_foto || jsonb_build_object(
      'mes_terminou', (v_mes + interval '1 month')::date <= priv.hoje(),
      'variacao', ((v_foto ->> 'giro')::numeric - (v_ant ->> 'giro')::numeric)));
    v_ant := v_foto;
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  return v_lista;
end $$;

revoke execute on function public.giro_historico(date, date) from public, anon;
grant execute on function public.giro_historico(date, date) to authenticated;
