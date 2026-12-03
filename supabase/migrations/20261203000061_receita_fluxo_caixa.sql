-- 0061 · Receita avulsa e fluxo de caixa do mês (R56; resposta da Thábata na D-080.1 e D-080.8, 03/12)
-- - lancamento_financeiro.tipo: 'despesa' (padrão) ou 'receita' (avulsa: Petlove, venda de produto…), com a mesma
--   divisão por van. Receita pode ficar sem categoria. salvar_lancamento ganha p_tipo (último, padrão 'despesa').
-- - fluxo_caixa(mes): dinheiro que entrou e saiu no mês, separado do resultado da van (que segue pelo faturado):
--   recebido = pagamentos de fatura não estornados pela data do recebimento (Carlos e van);
--   receitas avulsas e despesas = lançamentos do mês de referência; gastos do caixa das vans pelo dia do caixa;
--   prestadores = semanas pagas pelo dia do "Pago" (total congelado, já sem os vales); vales = vales do mês (o
--   dinheiro sai no dia do vale). Saldo = recebido + receitas − despesas − gastos do caixa − prestadores − vales.
-- Só admin.
-- PROVISÓRIA (D-090): ver docs/decisoes-pendentes.md.

alter table public.lancamento_financeiro
  add column tipo text not null default 'despesa' check (tipo in ('despesa', 'receita')),
  alter column categoria_id drop not null,
  add constraint lancamento_categoria_check check (tipo = 'receita' or categoria_id is not null);

drop function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[]);
create function public.salvar_lancamento(
  p_id uuid, p_data date, p_mes date, p_categoria uuid, p_descricao text, p_valor numeric,
  p_divisao text, p_vans uuid[] default null, p_valores numeric[] default null, p_tipo text default 'despesa'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mes     date := date_trunc('month', p_mes)::date;
  v_antigo  public.lancamento_financeiro;
  v_id      uuid;
  v_vans    uuid[];
  v_soma    numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('despesa', 'receita') then
    raise exception 'Diga se é despesa ou receita' using errcode = '22023';
  end if;
  if p_data is null or v_mes is null then
    raise exception 'Diga a data e o mês de referência' using errcode = '22023';
  end if;
  -- teto também recusa NaN e Infinity (NaN é maior que qualquer número no Postgres)
  if p_valor is null or p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if length(coalesce(p_descricao, '')) > 300 then
    raise exception 'Descrição longa demais (até 300 letras)' using errcode = '22023';
  end if;
  if v_mes < date_trunc('month', priv.hoje())::date - interval '24 months'
     or v_mes > date_trunc('month', priv.hoje())::date + interval '36 months'
     or abs(p_data - v_mes) > 400 then
    raise exception 'Confira a data e o mês de referência' using errcode = '22023';
  end if;
  -- categoria ativa; ao editar, a que o lançamento já tem vale mesmo se foi desativada depois.
  -- Receita avulsa pode ficar sem categoria (R56).
  if (p_tipo = 'despesa' or p_categoria is not null) and not exists (select 1 from public.categoria_gasto c where c.id = p_categoria and c.empresa_id = v_empresa
                 and (c.ativa or exists (select 1 from public.lancamento_financeiro l
                                         where l.id = p_id and l.empresa_id = v_empresa and l.categoria_id = c.id))) then
    raise exception 'Escolha a categoria' using errcode = '22023';
  end if;
  if p_divisao is null or p_divisao not in ('todas', 'uma', 'duas', 'por_van') then
    raise exception 'Escolha como dividir entre as vans' using errcode = '22023';
  end if;

  -- vans: da empresa, sem repetir
  select array_agg(distinct x) into v_vans from unnest(coalesce(p_vans, '{}'::uuid[])) x;
  if p_divisao <> 'todas' and (coalesce(cardinality(v_vans), 0) <> coalesce(cardinality(p_vans), 0)
      or exists (select 1 from unnest(v_vans) x where not exists
                   (select 1 from public.van vn where vn.id = x and vn.empresa_id = v_empresa))) then
    raise exception 'Escolha vans diferentes desta empresa' using errcode = '22023';
  end if;
  if p_divisao = 'todas' then
    select array_agg(id) into v_vans from public.van where empresa_id = v_empresa and ativa;
    if v_vans is null then
      raise exception 'Nenhuma van ativa para dividir' using errcode = '22023';
    end if;
  elsif p_divisao = 'uma' and coalesce(cardinality(v_vans), 0) <> 1 then
    raise exception 'Escolha uma van' using errcode = '22023';
  elsif p_divisao = 'duas' and coalesce(cardinality(v_vans), 0) <> 2 then
    raise exception 'Escolha duas vans' using errcode = '22023';
  elsif p_divisao = 'por_van' then
    if coalesce(cardinality(p_vans), 0) = 0 or coalesce(cardinality(p_valores), 0) <> cardinality(p_vans)
       or exists (select 1 from unnest(p_valores) x where x is null or x < 0 or x > 1000000 or x <> round(x, 2)) then
      raise exception 'Diga o valor de cada van' using errcode = '22023';
    end if;
    select sum(x) into v_soma from unnest(p_valores) x;
    if v_soma <> p_valor then
      raise exception 'Os valores por van somam R$ %, diferente do total R$ %',
        replace(to_char(v_soma, 'FM999999990.00'), '.', ','), replace(to_char(p_valor, 'FM999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
  end if;

  perform priv.recusar_mes_fechado(v_empresa, v_mes);
  if p_id is null then
    insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, lancado_por, tipo)
    values (v_empresa, p_data, v_mes, p_categoria, nullif(btrim(p_descricao), ''), p_valor, p_divisao, auth.uid(), p_tipo)
    returning id into v_id;
  else
    select * into v_antigo from public.lancamento_financeiro
    where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
    if v_antigo.id is null then
      raise exception 'Lançamento não encontrado ou apagado' using errcode = 'P0002';
    end if;
    perform priv.recusar_mes_fechado(v_empresa, v_antigo.mes);
    -- 'todas' continua com as vans de quando foi lançado (desativar uma van não muda meses passados)
    if p_divisao = 'todas' and v_antigo.divisao = 'todas' then
      select array_agg(van_id) into v_vans from public.lancamento_rateio where lancamento_id = p_id;
    end if;
    update public.lancamento_financeiro
    set data = p_data, mes = v_mes, categoria_id = p_categoria, descricao = nullif(btrim(p_descricao), ''),
        valor = p_valor, divisao = p_divisao, tipo = p_tipo
    where id = p_id;
    -- o rateio é derivado do lançamento: refeito (o log guarda o anterior)
    delete from public.lancamento_rateio where lancamento_id = p_id;
    v_id := p_id;
  end if;

  if p_divisao = 'por_van' then
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, v_id, x.van, x.valor from unnest(p_vans, p_valores) x(van, valor);
  else
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, v_id, d.van_id, d.valor from priv.dividir_igual(p_valor, v_vans) d;
  end if;
  return v_id;
end $$;
revoke execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text) from public, anon;
grant execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[], text) to authenticated;

create function public.fluxo_caixa(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_rec     numeric; v_rav numeric; v_desp numeric; v_gasto numeric; v_prest numeric; v_vale numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  select coalesce(sum(p.valor), 0) into v_rec from public.pagamento p
  where p.empresa_id = v_empresa and p.estornado_em is null and p.data >= v_ini and p.data < v_fim;
  select coalesce(sum(l.valor) filter (where l.tipo = 'receita'), 0), coalesce(sum(l.valor) filter (where l.tipo = 'despesa'), 0)
    into v_rav, v_desp
  from public.lancamento_financeiro l where l.empresa_id = v_empresa and l.apagado_em is null and l.mes = v_ini;
  select coalesce(sum(m.valor), 0) into v_gasto from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
  where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim;
  select coalesce(sum(round((s.congelado ->> 'total')::numeric, 2)), 0) into v_prest from public.semana_pagamento s
  where s.empresa_id = v_empresa and s.pago_em is not null
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim;
  select coalesce(sum(v.valor), 0) into v_vale from public.vale v
  where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim;
  return jsonb_build_object(
    'mes', v_ini, 'recebido', v_rec, 'receitas_avulsas', v_rav, 'despesas', v_desp, 'gastos_caixa', v_gasto,
    'prestadores', v_prest, 'vales', v_vale,
    'entradas', v_rec + v_rav, 'saidas', v_desp + v_gasto + v_prest + v_vale,
    'saldo', v_rec + v_rav - v_desp - v_gasto - v_prest - v_vale);
end $$;
revoke execute on function public.fluxo_caixa(date) from public, anon;
grant execute on function public.fluxo_caixa(date) to authenticated;
