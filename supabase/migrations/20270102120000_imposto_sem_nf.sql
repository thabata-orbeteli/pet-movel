-- Imposto nunca tem NF (Tata 02/01): DAS e INSS não têm fornecedor para marcar "não emite NF". Despesa com categoria do
-- grupo Impostos sai como "Imposto" no lugar da NF e não conta como pagamento sem NF. NF digitada continua valendo.
create function priv.categoria_imposto(p_categoria uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select c.codigo = 'das' or c.grupo = 'Impostos' or (c.grupo is null and c.nome = 'Impostos')
                   from public.categoria_gasto c where c.id = p_categoria), false)
$$;
revoke all on function priv.categoria_imposto(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pagamentos_contador(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                         then coalesce(nullif(btrim(coalesce(fo.sem_nf_texto, fc2.sem_nf_texto)), ''), 'Relatório') end,
                    case when priv.categoria_imposto(l.categoria_id) then 'Imposto' end) as nf,
           null::numeric as valor_nf,
           coalesce(fo.usa_recibo, fc2.usa_recibo, false) or priv.categoria_imposto(l.categoria_id) as fornecedor_sem_nf,
           case when l.acerto = 'socio_paga' then coalesce(so.nome, 'Sócio')
             || case when rp.id is null then '' when rp.retirada_id is null then ' · com a reserva'
                     else ' · dentro da retirada de ' || to_char(rp.data, 'DD/MM') end end as pago_por_socio,
           case when l.acerto = 'socio_paga' then l.valor else 0 end as valor_socio
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.socio so on so.id = l.acerto_socio_id
    left join public.retirada_parte rp on rp.lancamento_id = l.id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    -- sem fornecedor escolhido: o fornecedor que tem o CNPJ da compra (só quando é um CNPJ só)
    left join lateral (
      select f2.usa_recibo, f2.sem_nf_texto from public.fornecedor f2
      where l.fornecedor_id is null and f2.empresa_id = l.empresa_id and f2.cnpj is not null
        and f2.cnpj = regexp_replace(coalesce(l.cnpjs, ''), '\D', '', 'g')
      order by f2.ativo desc limit 1
    ) fc2 on true
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      -- conta da empresa que o sócio paga: só vai para o contador a que tem NF
      and (l.acerto is distinct from 'socio_paga' or nullif(btrim(l.nf), '') is not null)
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select m.id, c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.rotulo, 'dinheiro',
           m.valor, coalesce(m.nf, 'Cupom (foto)'), null::numeric, false, null::text, 0::numeric
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    join public.van vn on vn.id = c.van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
      -- só com comprovante (foto do cupom ou nota digitada); sem comprovante fica só no controle interno
      and (m.foto is not null or m.nf is not null)
  ),
  sem as (
    select s.id, (s.pago_em at time zone 'America/Sao_Paulo')::date as data, s.prestador_id, p.nome, s.semana,
           round((s.congelado ->> 'total')::numeric, 2) as valor,
           row_number() over (partition by s.prestador_id order by s.pago_em, s.semana) as k
    from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id and p.emite_nf
    where s.empresa_id = v_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
  ),
  prest as (
    select null::uuid, s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor - coalesce(ps.valor, 0), null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end,
           false,
           null::text, 0::numeric
    from sem s
    left join lateral (
      select sum(rp.valor) as valor from public.retirada_parte rp where rp.semana_pagamento_id = s.id
    ) ps on true
    where ps.valor is null or ps.valor < s.valor
  ),
  vales as (
    select null::uuid, v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric, false, null::text, 0::numeric
    from public.vale v join public.prestador p on p.id = v.prestador_id and p.emite_nf
    where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
  ),
  todas as (
    select * from desp union all select * from caixa union all select * from prest union all select * from vales
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'data', t.data, 'origem', t.origem, 'fornecedor', t.fornecedor, 'cnpj', t.cnpj, 'descricao', t.descricao,
           'categoria', t.categoria, 'forma', t.forma, 'valor', t.valor, 'nf', t.nf, 'valor_nf', t.valor_nf,
           'sem_nf', t.nf is null and t.origem in ('despesa', 'cartao', 'caixa'),
           'fornecedor_sem_nf', t.fornecedor_sem_nf, 'pago_por_socio', t.pago_por_socio, 'valor_socio', t.valor_socio)
           order by t.data, t.origem, t.fornecedor nulls last, t.descricao), '[]'::jsonb)
  into v_linhas from todas t;

  return jsonb_build_object('mes', v_ini, 'linhas', v_linhas,
    'total', (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(v_linhas) x),
    'total_socio', (select coalesce(sum((x ->> 'valor_socio')::numeric), 0) from jsonb_array_elements(v_linhas) x));
end $function$;

-- a mesma regra na linha do extrato ligada à despesa
create or replace function priv.extrato_nf(p_linha uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(l.nf), '') from public.extrato_linha l where l.id = p_linha),
    (select string_agg(distinct coalesce(nullif(btrim(lf.nf), ''), case when fo.usa_recibo then coalesce(nullif(btrim(fo.sem_nf_texto), ''), 'Relatório') end,
                                       case when priv.categoria_imposto(lf.categoria_id) then 'Imposto' end), ', ')
     from public.extrato_vinculo v
     join public.lancamento_financeiro lf on lf.id = v.lancamento_id
     left join public.fornecedor fo on fo.id = lf.fornecedor_id
     where v.linha_id = p_linha
       -- Pix do prestador com uma compra junto (a pilha): a NF é a do prestador, digitada
       and not exists (select 1 from public.extrato_vinculo p where p.linha_id = p_linha
                       and (p.semana_pagamento_id is not null or p.vale_id is not null))))
$$;
