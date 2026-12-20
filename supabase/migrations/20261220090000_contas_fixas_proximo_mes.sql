-- Contas fixas já aparecem em Contas a pagar no mês anterior (Thábata 20/12: "contas fixas já não deveriam aparecer
-- no contas a pagar? E com a possibilidade de incluir a NF").
--
-- 1. priv.gerar_contas_fixas cria a conta do mês atual E a do mês seguinte (antes, só a do mês atual, no dia 1º).
--    Assim a conta de janeiro já está em Contas a pagar em dezembro: dá para pagar adiantado e incluir a NF.
--    Não cria se já existe uma despesa lançada à mão para a mesma conta no mesmo mês (mesmo fornecedor; sem
--    fornecedor, mesma categoria e descrição): é o caso de dezembro, quando várias contas foram lançadas antes do
--    cadastro das contas fixas.
-- 2. Mudou a conta fixa (valor, dia, descrição, fornecedor, categoria, vans) ou desativou: a conta do mês seguinte
--    que já foi criada e ainda não foi paga acompanha (mês atual e contas pagas não mudam, como antes).
-- 3. public.definir_nf_despesa: inclui ou corrige só a NF de uma despesa (conta a pagar, conta paga, compra do
--    cartão), mesmo em mês fechado (a NF não mexe em valor nenhum).
-- 4. pagamentos_contador: cada linha leva o id (para "Incluir NF"/"Editar NF" em Relatórios) e se o fornecedor não
--    emite NF; compra sem fornecedor escolhido, mas com o CNPJ de um fornecedor que não emite NF, também não fica
--    destacada como "sem NF".

-- ---------------------------------------------------------------- 1. geração do mês atual e do seguinte
create or replace function priv.gerar_contas_fixas(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_mes   date;
  v_ult   int;
  r       public.conta_fixa;
  v_venc  date;
  v_vans  uuid[];
  v_id    uuid;
  v_n     integer := 0;
begin
  foreach v_mes in array array[v_atual, (v_atual + interval '1 month')::date] loop
    v_ult := extract(day from (v_mes + interval '1 month - 1 day'))::int;
    for r in
      select cf.* from public.conta_fixa cf
      join public.categoria_gasto c on c.id = cf.categoria_id
      where cf.ativa and (p_empresa is null or cf.empresa_id = p_empresa)
        -- categoria que virou só da van ou DAS: não gera (o erro derrubaria a rodada de todas as contas)
        and c.uso <> 'van' and c.codigo is distinct from 'das'
        -- van escolhida desativada: não gera (o Carlos ajusta a conta fixa)
        and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
        and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.conta_fixa_mes = v_mes)
        -- U55: "começa em" escolhido no cadastro; antes dele não gera
        and (cf.comeca_em is null or cf.comeca_em <= v_mes)
        and not exists (select 1 from public.mes_financeiro m
                        where m.empresa_id = cf.empresa_id and m.mes = v_mes and m.situacao = 'fechado')
        -- já lançada à mão neste mês (sem ser pela conta fixa): não duplica
        and not exists (
          select 1 from public.lancamento_financeiro l
          where l.empresa_id = cf.empresa_id and l.tipo = 'despesa' and l.apagado_em is null
            and l.conta_fixa_id is null and l.fatura_cartao_id is null
            and coalesce(l.vencimento, l.data) >= v_mes and coalesce(l.vencimento, l.data) < v_mes + interval '1 month'
            and case when cf.fornecedor_id is not null then l.fornecedor_id = cf.fornecedor_id
                     else l.categoria_id = cf.categoria_id
                          and lower(btrim(coalesce(l.descricao, ''))) = lower(btrim(cf.descricao)) end)
    loop
      v_venc := v_mes + (least(r.dia_vencimento, v_ult) - 1);
      -- cadastrada depois do vencimento deste mês: começa no mês seguinte
      continue when (r.created_at at time zone 'America/Sao_Paulo')::date > v_venc;
      v_vans := case r.divisao
        when 'todas' then (select array_agg(vn.id) from public.van vn where vn.empresa_id = r.empresa_id and vn.ativa)
        when 'uma' then array[r.van1_id]
        else array[r.van1_id, r.van2_id] end;
      continue when v_vans is null;
      v_id := null;
      insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo,
                                                vencimento, fornecedor_id, conta_fixa_id, conta_fixa_mes)
      values (r.empresa_id, v_venc, v_mes, r.categoria_id, r.descricao, r.valor, r.divisao, 'despesa',
              v_venc, r.fornecedor_id, r.id, v_mes)
      on conflict do nothing
      returning id into v_id;
      continue when v_id is null;
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      select r.empresa_id, v_id, d.van_id, d.valor from priv.dividir_igual(r.valor, v_vans) d;
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $$;
revoke execute on function priv.gerar_contas_fixas(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. conta do mês seguinte acompanha o cadastro
create or replace function priv.conta_fixa_atualiza_proximas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  l       public.lancamento_financeiro;
  v_ult   int;
  v_venc  date;
  v_vans  uuid[];
begin
  for l in
    select * from public.lancamento_financeiro x
    where x.conta_fixa_id = new.id and x.conta_fixa_mes > v_atual and x.pago_em is null and x.apagado_em is null
      and not priv.mes_fechado(x.empresa_id, x.mes)
    for update
  loop
    if not new.ativa or (new.comeca_em is not null and new.comeca_em > l.conta_fixa_mes) then
      -- desativada (ou "começa em" mais para frente): a conta que ainda não chegou sai de Contas a pagar.
      -- Solta da conta fixa para, se for reativada, a geração poder criar de novo.
      continue when auth.uid() is null;
      update public.lancamento_financeiro
      set apagado_em = now(), apagado_por = auth.uid(), conta_fixa_id = null,
          motivo_apagado = case when new.ativa then 'Conta fixa começa depois' else 'Conta fixa desativada' end
      where id = l.id;
      continue;
    end if;
    v_ult  := extract(day from (l.conta_fixa_mes + interval '1 month - 1 day'))::int;
    v_venc := l.conta_fixa_mes + (least(new.dia_vencimento, v_ult) - 1);
    update public.lancamento_financeiro
    set descricao = new.descricao, categoria_id = new.categoria_id, fornecedor_id = new.fornecedor_id,
        valor = new.valor, divisao = new.divisao, vencimento = v_venc, data = v_venc
    where id = l.id;
    if new.valor <> old.valor or new.divisao <> old.divisao or new.van1_id is distinct from old.van1_id
       or new.van2_id is distinct from old.van2_id then
      v_vans := case new.divisao
        when 'todas' then (select array_agg(vn.id) from public.van vn where vn.empresa_id = new.empresa_id and vn.ativa)
        when 'uma' then array[new.van1_id]
        else array[new.van1_id, new.van2_id] end;
      if v_vans is not null then
        delete from public.lancamento_rateio where lancamento_id = l.id;
        insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
        select new.empresa_id, l.id, d.van_id, d.valor from priv.dividir_igual(new.valor, v_vans) d;
      end if;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function priv.conta_fixa_atualiza_proximas() from public, anon, authenticated;
create trigger conta_fixa_atualiza_proximas after update on public.conta_fixa
  for each row when (old.* is distinct from new.*)
  execute function priv.conta_fixa_atualiza_proximas();

-- ---------------------------------------------------------------- 3. só a NF de uma despesa
create or replace function public.definir_nf_despesa(p_id uuid, p_nf text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_l public.lancamento_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if length(coalesce(p_nf, '')) > 200 then
    raise exception 'Número da NF longo demais' using errcode = '22023';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = priv.empresa_id() and apagado_em is null for update;
  if v_l.id is null then
    raise exception 'Despesa não encontrada ou apagada' using errcode = 'P0002';
  end if;
  if v_l.tipo <> 'despesa' then
    raise exception 'Só despesa tem NF' using errcode = '22023';
  end if;
  -- compra da fatura do cartão: a NF pode ser completada depois (não mexe no valor da fatura)
  if v_l.fatura_cartao_id is not null then
    perform set_config('pet.fatura_cartao', 'sim', true);
  end if;
  update public.lancamento_financeiro set nf = nullif(btrim(p_nf), '') where id = p_id;
end $$;
revoke execute on function public.definir_nf_despesa(uuid, text) from public, anon;
grant execute on function public.definir_nf_despesa(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 4. pagamentos para o contador (cópia da 20261216100001)
create or replace function public.pagamentos_contador(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_nf      jsonb;
  v_linhas  jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_nf  := public.nf_do_mes(v_ini) -> 'pessoas';

  with
  desp as (
    select l.id, l.pago_em as data, case when l.fatura_cartao_id is null then 'despesa' else 'cartao' end as origem,
           fo.nome as fornecedor, coalesce(l.cnpjs, fo.cnpj) as cnpj, l.descricao, cg.rotulo as categoria,
           case when l.fatura_cartao_id is null then l.forma_pagamento
                else 'cartão (fatura ' || to_char(fc.mes, 'MM/YYYY') || ')' end as forma,
           l.valor,
           coalesce(nullif(btrim(l.nf), ''),
                    case when coalesce(fo.usa_recibo, fc2.usa_recibo)
                         then coalesce(nullif(btrim(coalesce(fo.sem_nf_texto, fc2.sem_nf_texto)), ''), 'Relatório') end) as nf,
           null::numeric as valor_nf,
           coalesce(fo.usa_recibo, fc2.usa_recibo, false) as fornecedor_sem_nf
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    -- sem fornecedor escolhido: o fornecedor que tem o CNPJ da compra (só quando é um CNPJ só)
    left join lateral (
      select f2.usa_recibo, f2.sem_nf_texto from public.fornecedor f2
      where l.fornecedor_id is null and f2.empresa_id = l.empresa_id and f2.cnpj is not null
        and f2.cnpj = regexp_replace(coalesce(l.cnpjs, ''), '\D', '', 'g')
      order by f2.ativo desc limit 1
    ) fc2 on true
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select m.id, c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.rotulo, 'dinheiro',
           m.valor, coalesce(m.nf, 'Cupom (foto)'), null::numeric, false
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    join public.van vn on vn.id = c.van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
      -- só com comprovante (foto do cupom ou nota digitada); sem comprovante fica só no controle interno
      and (m.foto is not null or m.nf is not null)
  ),
  sem as (
    select (s.pago_em at time zone 'America/Sao_Paulo')::date as data, s.prestador_id, p.nome, s.semana,
           round((s.congelado ->> 'total')::numeric, 2) as valor,
           row_number() over (partition by s.prestador_id order by s.pago_em, s.semana) as k
    from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id
    where s.empresa_id = v_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
  ),
  prest as (
    select null::uuid, s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor, null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end,
           false
    from sem s
  ),
  vales as (
    select null::uuid, v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric, false
    from public.vale v join public.prestador p on p.id = v.prestador_id
    where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
  ),
  todas as (
    select * from desp union all select * from caixa union all select * from prest union all select * from vales
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'data', t.data, 'origem', t.origem, 'fornecedor', t.fornecedor, 'cnpj', t.cnpj, 'descricao', t.descricao,
           'categoria', t.categoria, 'forma', t.forma, 'valor', t.valor, 'nf', t.nf, 'valor_nf', t.valor_nf,
           'sem_nf', t.nf is null and t.origem in ('despesa', 'cartao', 'caixa'),
           'fornecedor_sem_nf', t.fornecedor_sem_nf)
           order by t.data, t.origem, t.fornecedor nulls last, t.descricao), '[]'::jsonb)
  into v_linhas from todas t;

  return jsonb_build_object('mes', v_ini, 'linhas', v_linhas,
    'total', (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(v_linhas) x));
end $$;
