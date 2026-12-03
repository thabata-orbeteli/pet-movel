-- 0068 · DAS rateado pelo faturamento (T69; requisito Financeiro: "DAS: entra no mês em que foi pago, rateado pela
-- proporção do faturamento de cada van no mês anterior. O faturamento de referência digitado pelo Carlos só vale
-- quando o mês anterior não tem faturamento no sistema.")
-- - Lançamento da categoria fixa DAS (categoria_gasto.codigo = 'das'): a divisão escolhida na tela é ignorada; o
--   valor é dividido entre as vans na proporção de priv.faturamento_van(mês anterior ao mês de referência).
--   Sem faturamento no mês anterior: usa o faturamento de referência do próprio mês do DAS (mes_financeiro_van,
--   como diz a 0004); sem os dois: "Digite o faturamento de referência de cada van". Fica gravado como 'por_van'
--   com os valores calculados (editar recalcula). Cada parte truncada nos centavos; a diferença na primeira van em
--   ordem de nome. Van com faturamento 0 fica de fora. DAS não se parcela.
-- - definir_faturamento_referencia(mes, van, valor): só admin; cria o mes_financeiro do mês se faltar; mês fechado
--   recusa. Valor 0 tira a van do rateio.
-- - DAS entra no mês em que foi pago: mês de referência diferente do mês da data é recusado.
-- - mes_financeiro_van só pela função (como mes_financeiro na 0042): a trava de mês fechado não tem atalho.
-- A função da 0067 vira priv.salvar_lancamento_parcelas (sem mudança).
-- PROVISÓRIA (D-097): ver docs/decisoes-pendentes.md.

alter function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int)
  rename to salvar_lancamento_parcelas;
alter function public.salvar_lancamento_parcelas(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int)
  set schema priv;
revoke execute on function priv.salvar_lancamento_parcelas(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int)
  from public, anon, authenticated;

-- Peso de cada van no rateio do DAS do mês p_mes (nulo/vazio = não há base)
create function priv.pesos_das(p_empresa uuid, p_mes date) returns table (van_id uuid, peso numeric)
language sql stable set search_path = '' as $$
  with real as (
    select f.van_id, f.valor from priv.faturamento_van(p_empresa, (date_trunc('month', p_mes) - interval '1 month')::date) f
    where f.valor > 0
  ),
  ref as (
    select v.van_id, v.faturamento_referencia as valor
    from public.mes_financeiro m join public.mes_financeiro_van v on v.mes_financeiro_id = m.id
    where m.empresa_id = p_empresa and m.mes = date_trunc('month', p_mes)::date and v.faturamento_referencia > 0
  )
  select van_id, valor from real
  union all
  select van_id, valor from ref where not exists (select 1 from real)
$$;

-- Divide p_valor pelos pesos: cada parte truncada; a diferença na primeira van em ordem de nome
create function priv.dividir_por_peso(p_valor numeric, p_empresa uuid, p_mes date) returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with p as (
    select w.van_id, trunc(p_valor * w.peso / sum(w.peso) over (), 2) as parte,
           row_number() over (order by vn.nome, vn.id) as ordem
    from priv.pesos_das(p_empresa, p_mes) w join public.van vn on vn.id = w.van_id
  )
  select van_id, case when ordem = 1 then parte + p_valor - (select sum(parte) from p) else parte end from p
$$;
revoke execute on function priv.pesos_das(uuid, date), priv.dividir_por_peso(numeric, uuid, date)
  from public, anon, authenticated;

create function public.salvar_lancamento(
  p_id uuid, p_data date, p_mes date, p_categoria uuid, p_descricao text, p_valor numeric,
  p_divisao text, p_vans uuid[] default null, p_valores numeric[] default null, p_tipo text default 'despesa',
  p_parcelas int default 1
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_vans    uuid[];
  v_vals    numeric[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.categoria_gasto c where c.id = p_categoria and c.empresa_id = v_empresa and c.codigo = 'das') then
    return priv.salvar_lancamento_parcelas(p_id, p_data, p_mes, p_categoria, p_descricao, p_valor, p_divisao,
                                           p_vans, p_valores, p_tipo, p_parcelas);
  end if;
  -- DAS
  if coalesce(p_tipo, 'despesa') <> 'despesa' then
    raise exception 'DAS é despesa' using errcode = '22023';
  end if;
  if coalesce(p_parcelas, 1) <> 1 then
    raise exception 'DAS não se parcela' using errcode = '22023';
  end if;
  if p_mes is null or p_data is null then
    raise exception 'Diga a data e o mês de referência' using errcode = '22023';
  end if;
  if date_trunc('month', p_mes) <> date_trunc('month', p_data) then
    raise exception 'O DAS entra no mês em que foi pago: o mês de referência é o mês da data' using errcode = '22023';
  end if;
  if p_id is not null and exists (select 1 from public.lancamento_financeiro where id = p_id and parcela_grupo is not null) then
    raise exception 'DAS não se parcela' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  select array_agg(d.van_id order by vn.nome, vn.id), array_agg(d.valor order by vn.nome, vn.id) into v_vans, v_vals
  from priv.dividir_por_peso(p_valor, v_empresa, p_mes) d join public.van vn on vn.id = d.van_id;
  if v_vans is null then
    raise exception 'Digite o faturamento de referência de cada van' using errcode = '22023';
  end if;
  return priv.salvar_lancamento_parcelas(p_id, p_data, p_mes, p_categoria, p_descricao, p_valor, 'por_van',
                                         v_vans, v_vals, 'despesa', 1);
end $$;
revoke execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int) from public, anon;
grant execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text, int) to authenticated;

create function public.definir_faturamento_referencia(p_mes date, p_van uuid, p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mes     date := date_trunc('month', p_mes)::date;
  v_mf      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if v_mes < date_trunc('month', priv.hoje())::date - interval '24 months'
     or v_mes > date_trunc('month', priv.hoje())::date + interval '12 months' then
    raise exception 'Confira o mês' using errcode = '22023';
  end if;
  if p_valor is null or p_valor < 0 or p_valor > 100000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = 'P0002';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_mes);
  insert into public.mes_financeiro (empresa_id, mes) values (v_empresa, v_mes)
  on conflict (empresa_id, mes) do nothing;
  select id into v_mf from public.mes_financeiro where empresa_id = v_empresa and mes = v_mes;
  insert into public.mes_financeiro_van (empresa_id, mes_financeiro_id, van_id, faturamento_referencia)
  values (v_empresa, v_mf, p_van, p_valor)
  on conflict (mes_financeiro_id, van_id) do update set faturamento_referencia = excluded.faturamento_referencia;
end $$;
revoke execute on function public.definir_faturamento_referencia(date, uuid, numeric) from public, anon;
grant execute on function public.definir_faturamento_referencia(date, uuid, numeric) to authenticated;

revoke insert, update, delete, truncate on public.mes_financeiro_van from authenticated, anon;
