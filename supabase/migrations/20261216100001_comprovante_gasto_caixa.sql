-- 1001 · Comprovante do gasto da van (Thábata 16/12, item 7): a van grava o gasto sem perguntar; o administrador
-- completa depois com o número da nota (campo novo, opcional) em Caixas do dia, mesmo com o caixa fechado (não mexe
-- no saldo). Para o contador (pagamentos_contador) só vai gasto em dinheiro com comprovante: foto do cupom ou nota
-- digitada. Sem comprovante, o gasto continua no caixa e no resultado da van, mas fica fora do relatório do contador.

alter table public.movimento_caixa
  add column nf text check (nf is null or length(nf) <= 200),
  add constraint movimento_nf_so_gasto check (nf is null or tipo = 'gasto');

create function public.nota_gasto_caixa(p_movimento uuid, p_nf text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tipo public.tipo_movimento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select tipo into v_tipo from public.movimento_caixa where id = p_movimento and empresa_id = priv.empresa_id() for update;
  if v_tipo is null then
    raise exception 'Gasto não encontrado' using errcode = '22023';
  end if;
  if v_tipo <> 'gasto' then
    raise exception 'Só gasto tem nota' using errcode = '22023';
  end if;
  update public.movimento_caixa set nf = nullif(btrim(p_nf), '') where id = p_movimento;
end $$;
revoke execute on function public.nota_gasto_caixa(uuid, text) from public, anon;
grant execute on function public.nota_gasto_caixa(uuid, text) to authenticated;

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
           fo.nome as fornecedor, coalesce(l.cnpjs, fo.cnpj) as cnpj, l.descricao, cg.rotulo as categoria,
           case when l.fatura_cartao_id is null then l.forma_pagamento
                else 'cartão (fatura ' || to_char(fc.mes, 'MM/YYYY') || ')' end as forma,
           l.valor, coalesce(nullif(btrim(l.nf), ''), case when fo.usa_recibo then coalesce(nullif(btrim(fo.sem_nf_texto), ''), 'Relatório') end) as nf, null::numeric as valor_nf
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.rotulo, 'dinheiro',
           m.valor, coalesce(m.nf, 'Cupom (foto)'), null::numeric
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
