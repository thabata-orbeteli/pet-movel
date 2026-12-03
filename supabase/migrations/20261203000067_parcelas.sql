-- 0067 · Parcelas de cartão (T68; requisito Financeiro: "Parcelas de cartão: aparecem mês a mês ('2/4'); os
-- centavos ficam na primeira; dá para apagar 'esta e as seguintes'.")
-- - lancamento_financeiro ganha parcela_grupo, parcela_numero e parcela_total (todos vazios = lançamento único).
-- - salvar_lancamento ganha p_parcelas (último, padrão 1). Lançamento novo com 2 a 24 parcelas cria uma linha por
--   mês seguido (mês de referência e data avançam um mês por parcela; dezembro → janeiro do ano seguinte), com o
--   mesmo grupo, a mesma categoria, descrição e divisão. Valor de cada parcela = total ÷ parcelas truncado nos
--   centavos; a diferença vai para a 1ª (R$ 100,01 em 4 → 25,01 + 25 + 25 + 25). Em 'por_van', cada van é
--   dividida do mesmo jeito (centavos de cada van na 1ª parcela) e o valor da parcela é a soma das vans.
--   Devolve o id da 1ª parcela. Qualquer mês fechado no caminho recusa tudo.
-- - Editar (p_id) mexe só naquela parcela (o "k/n" continua); mudar o número de parcelas: apagar e lançar de novo.
-- - apagar_lancamento ganha p_seguintes (padrão falso): verdadeiro apaga esta e as seguintes do grupo que ainda
--   estão em mês aberto; as de mês fechado ficam como estão (e a resposta diz quantas foram apagadas).
-- A função antiga vira priv.salvar_lancamento_um (o corpo da 0061, sem mudança).
-- PROVISÓRIA (D-096): ver docs/decisoes-pendentes.md.

alter table public.lancamento_financeiro
  add column parcela_grupo  uuid,
  add column parcela_numero int,
  add column parcela_total  int,
  add constraint lancamento_parcela_check check (
    (parcela_grupo is null and parcela_numero is null and parcela_total is null)
    or (parcela_grupo is not null and parcela_total between 2 and 24 and parcela_numero between 1 and parcela_total));
create index lancamento_financeiro_parcela_idx on public.lancamento_financeiro (parcela_grupo) where parcela_grupo is not null;

alter function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text)
  rename to salvar_lancamento_um;
alter function public.salvar_lancamento_um(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text)
  set schema priv;
revoke execute on function priv.salvar_lancamento_um(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text)
  from public, anon, authenticated;

create function public.salvar_lancamento(
  p_id uuid, p_data date, p_mes date, p_categoria uuid, p_descricao text, p_valor numeric,
  p_divisao text, p_vans uuid[] default null, p_valores numeric[] default null, p_tipo text default 'despesa',
  p_parcelas int default 1
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_n       int := coalesce(p_parcelas, 1);
  v_grupo   uuid := gen_random_uuid();
  v_mes     date := date_trunc('month', p_mes)::date;
  v_base    numeric;
  v_vbase   numeric[];
  v_vals    numeric[];
  v_valor   numeric;
  v_id      uuid;
  v_primeiro uuid;
  k         int;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_n < 1 or v_n > 24 then
    raise exception 'Parcelas: de 1 a 24' using errcode = '22023';
  end if;
  if v_n = 1 then
    return priv.salvar_lancamento_um(p_id, p_data, p_mes, p_categoria, p_descricao, p_valor, p_divisao, p_vans, p_valores, p_tipo);
  end if;
  if p_id is not null then
    raise exception 'Para mudar o número de parcelas, apague e lance de novo' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if v_mes + make_interval(months => v_n - 1) > date_trunc('month', priv.hoje())::date + interval '36 months' then
    raise exception 'A última parcela passa de 36 meses à frente' using errcode = '22023';
  end if;
  if p_valor < v_n * 0.01 then
    raise exception 'Valor pequeno demais para % parcelas', v_n using errcode = '22023';
  end if;
  if p_divisao = 'por_van' then
    if coalesce(cardinality(p_valores), 0) = 0
       or exists (select 1 from unnest(p_valores) x where x is null or x < 0 or x > 1000000 or x <> round(x, 2)) then
      raise exception 'Diga o valor de cada van' using errcode = '22023';
    end if;
    select array_agg(trunc(x / v_n, 2) order by o) into v_vbase from unnest(p_valores) with ordinality u(x, o);
    select sum(x) into v_base from unnest(v_vbase) x;
  else
    v_base := trunc(p_valor / v_n, 2);
  end if;

  for k in 1..v_n loop
    if k = 1 then
      v_valor := p_valor - v_base * (v_n - 1);
      if p_divisao = 'por_van' then
        select array_agg(x - b * (v_n - 1) order by o) into v_vals
        from unnest(p_valores, v_vbase) with ordinality u(x, b, o);
      end if;
    else
      v_valor := v_base;
      v_vals := v_vbase;
    end if;
    if v_valor <= 0 then
      raise exception 'Valor pequeno demais para % parcelas', v_n using errcode = '22023';
    end if;
    v_id := priv.salvar_lancamento_um(null, (p_data + make_interval(months => k - 1))::date,
                                      (v_mes + make_interval(months => k - 1))::date, p_categoria, p_descricao,
                                      v_valor, p_divisao, p_vans, case when p_divisao = 'por_van' then v_vals end, p_tipo);
    update public.lancamento_financeiro set parcela_grupo = v_grupo, parcela_numero = k, parcela_total = v_n
    where id = v_id;
    if k = 1 then
      v_primeiro := v_id;
    end if;
  end loop;
  return v_primeiro;
end $$;
revoke execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int) from public, anon;
grant execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int) to authenticated;

-- Apagar: só esta (padrão) ou esta e as seguintes do grupo (as de mês fechado ficam). Devolve quantas apagou.
drop function public.apagar_lancamento(uuid, text);
create function public.apagar_lancamento(p_id uuid, p_motivo text, p_seguintes boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_l       public.lancamento_financeiro;
  v_n       int;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_l.id is null then
    raise exception 'Lançamento não encontrado ou já apagado' using errcode = 'P0002';
  end if;
  if not coalesce(p_seguintes, false) or v_l.parcela_grupo is null then
    perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
    update public.lancamento_financeiro set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = v_motivo
    where id = p_id;
    return 1;
  end if;
  -- esta e as seguintes: trava cada mês (mesma trava do fechamento) e pula os fechados
  perform pg_advisory_xact_lock_shared(priv.chave_mes(v_empresa, l.mes))
  from public.lancamento_financeiro l
  where l.parcela_grupo = v_l.parcela_grupo and l.empresa_id = v_empresa and l.parcela_numero >= v_l.parcela_numero
  order by l.mes;
  update public.lancamento_financeiro l set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = v_motivo
  where l.parcela_grupo = v_l.parcela_grupo and l.empresa_id = v_empresa and l.parcela_numero >= v_l.parcela_numero
    and l.apagado_em is null and not priv.mes_fechado(v_empresa, l.mes);
  get diagnostics v_n = row_count;
  if v_n = 0 then
    perform priv.recusar_mes_fechado(v_empresa, v_l.mes);   -- todas em mês fechado: a mesma mensagem de sempre
  end if;
  return v_n;
end $$;
revoke execute on function public.apagar_lancamento(uuid, text, boolean) from public, anon;
grant execute on function public.apagar_lancamento(uuid, text, boolean) to authenticated;
