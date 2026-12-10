-- 0140 · Fornecedor sem NF (Uber, Zul): no lugar da NF sai "Relatório", não "Recibo" (Thábata 10/12: "ao invés de
-- 'recibo', coloca Relatório"). Só o texto muda; a coluna continua fornecedor.usa_recibo (D-157).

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
    select l.pago_em as data, case when l.fatura_cartao_id is null then 'despesa' else 'cartao' end as origem,
           fo.nome as fornecedor, fo.cnpj, l.descricao, cg.nome as categoria,
           case when l.fatura_cartao_id is null then l.forma_pagamento
                else 'cartão (fatura ' || to_char(fc.mes, 'MM/YYYY') || ')' end as forma,
           l.valor, coalesce(nullif(btrim(l.nf), ''), case when fo.usa_recibo then 'Relatório' end) as nf, null::numeric as valor_nf
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.nome, 'dinheiro',
           m.valor, null::text, null::numeric
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    join public.van vn on vn.id = c.van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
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
    select s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor, null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end
    from sem s
  ),
  vales as (
    select v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric
    from public.vale v join public.prestador p on p.id = v.prestador_id
    where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
  ),
  todas as (
    select * from desp union all select * from caixa union all select * from prest union all select * from vales
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'data', t.data, 'origem', t.origem, 'fornecedor', t.fornecedor, 'cnpj', t.cnpj, 'descricao', t.descricao,
           'categoria', t.categoria, 'forma', t.forma, 'valor', t.valor, 'nf', t.nf, 'valor_nf', t.valor_nf,
           'sem_nf', t.nf is null and t.origem in ('despesa', 'cartao', 'caixa'))
           order by t.data, t.origem, t.fornecedor nulls last, t.descricao), '[]'::jsonb)
  into v_linhas from todas t;

  return jsonb_build_object('mes', v_ini, 'linhas', v_linhas,
    'total', (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(v_linhas) x));
end $$;

create or replace function priv.extrato_nf(p_linha uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(l.nf), '') from public.extrato_linha l where l.id = p_linha),
    (select string_agg(distinct coalesce(nullif(btrim(lf.nf), ''), case when fo.usa_recibo then 'Relatório' end), ', ')
     from public.extrato_vinculo v
     join public.lancamento_financeiro lf on lf.id = v.lancamento_id
     left join public.fornecedor fo on fo.id = lf.fornecedor_id
     where v.linha_id = p_linha
       -- Pix do prestador com uma compra junto (a pilha): a NF é a do prestador, digitada
       and not exists (select 1 from public.extrato_vinculo p where p.linha_id = p_linha
                       and (p.semana_pagamento_id is not null or p.vale_id is not null))))
$$;
