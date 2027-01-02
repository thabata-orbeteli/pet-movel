-- Conta da empresa paga por Pix a um prestador (Tata 02/01): a despesa continua despesa e o valor soma na nota fiscal dele.
-- Não mexe no pagamento da semana, no custo de prestadores nem no valor da despesa.
alter table public.lancamento_financeiro add column prestador_nota_id uuid
  check (prestador_nota_id is null or (tipo = 'despesa' and fatura_cartao_id is null));
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'prestador_nota_id', 'public.prestador'::regclass);
create index lancamento_prestador_nota on public.lancamento_financeiro (prestador_nota_id) where prestador_nota_id is not null;
comment on column public.lancamento_financeiro.prestador_nota_id is 'Prestador que recebeu o Pix para pagar esta conta: soma na nota fiscal dele, no mês em que foi paga';

-- Só esta despesa (ou parcela). Nulo = tira da nota.
create function public.definir_prestador_nota(p_lancamento uuid, p_prestador uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_lancamento and empresa_id = v_empresa and apagado_em is null and tipo = 'despesa' for update;
  if v_l.id is null then
    raise exception 'Despesa não encontrada' using errcode = 'P0002';
  end if;
  if v_l.prestador_nota_id is not distinct from p_prestador then
    return;
  end if;
  if p_prestador is not null then
    if v_l.fatura_cartao_id is not null then
      raise exception 'Compra do cartão da empresa não entra na nota do prestador' using errcode = '22023';
    end if;
    if not exists (select 1 from public.prestador p where p.id = p_prestador and p.empresa_id = v_empresa and p.emite_nf) then
      raise exception 'Escolha um prestador que emite nota' using errcode = '22023';
    end if;
  end if;
  update public.lancamento_financeiro set prestador_nota_id = p_prestador where id = p_lancamento;
end $$;
revoke execute on function public.definir_prestador_nota(uuid, uuid) from public, anon;
grant execute on function public.definir_prestador_nota(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------- Nota Fiscal (cópia da 20261231040000, com as contas pagas por ele)
create or replace function public.nf_do_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  return (
    with pagas as (
      select sp.prestador_id, sp.semana, sp.congelado c
      from public.semana_pagamento sp
      where sp.empresa_id = v_empresa and sp.pago_em is not null
        and priv.mes_da_semana_paga(v_empresa, sp.semana, sp.pago_em) = v_ini
    ),
    valores as (
      select g.prestador_id, g.semana,
             coalesce((c ->> 'valor_diarias')::numeric, 0) + coalesce((c ->> 'valor_horas')::numeric, 0) as semana_valor,
             coalesce((c ->> 'comissoes')::numeric, 0) + coalesce((c ->> 'comissoes_g')::numeric, 0) as comissoes,
             coalesce((c ->> 'extra')::numeric, 0) as extra,
             -- correções de semanas pagas: só a parte de ganho (D-121)
             coalesce((select sum((e ->> 'ganho')::numeric)
                       from jsonb_array_elements(coalesce(c -> 'ajuste_semanas', '[]'::jsonb)) e where e ? 'ganho'), 0) as correcoes,
             coalesce((c ->> 'ajuste')::numeric, 0) as ajuste,
             round((c ->> 'total')::numeric, 2) as recebido   -- já sem os vales e o saldo que veio de outra semana
      from pagas g
    ),
    ferias as (   -- reserva usada: mês do sábado da semana (domingo a sábado) em que foi paga, como no extrato da semana
      select r.prestador_id, sum(m.valor) as valor
      from public.reserva_movimento m join public.reserva r on r.id = m.reserva_id and r.empresa_id = v_empresa
      where m.empresa_id = v_empresa and m.tipo = 'usado'
        and m.data + (6 - extract(dow from m.data)::int) >= v_ini and m.data + (6 - extract(dow from m.data)::int) < v_fim
      group by r.prestador_id
    ),
    vales as (   -- pelo dia em que a pessoa recebeu, desconte em que semana descontar
      select v.prestador_id, sum(v.valor) as valor from public.vale v
      where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
      group by v.prestador_id
    ),
    contas as (   -- conta da empresa paga por Pix a ele: no mês em que saiu
      select l.prestador_nota_id as prestador_id, sum(l.valor) as valor from public.lancamento_financeiro l
      where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.prestador_nota_id is not null
        and l.pago_em >= v_ini and l.pago_em < v_fim
      group by l.prestador_nota_id
    ),
    trabalho as (
      select v.prestador_id, sum(v.semana_valor) as semana, sum(v.comissoes) as comissoes, sum(v.extra) as extra,
             sum(v.correcoes) as correcoes, sum(v.ajuste) as ajuste,
             sum(coalesce(v.recebido, v.semana_valor + v.comissoes + v.extra + v.correcoes + v.ajuste)) as recebido, array_agg(v.semana order by v.semana) as semanas
      from valores v group by v.prestador_id
    ),
    pessoas as (
      select p.id as prestador_id, p.nome, p.funcao, p.forma_pagamento,
             coalesce(t.semana, 0) as semana, coalesce(t.comissoes, 0) as comissoes, coalesce(t.extra, 0) as extra,
             coalesce(t.correcoes, 0) as correcoes, coalesce(t.ajuste, 0) as ajuste, coalesce(f.valor, 0) as ferias, coalesce(ct.valor, 0) as contas,
             -- recebido nas semanas + vales do mês − o trabalho: vale (ou saldo negativo) que vai para outro mês ou veio de outro
             round(coalesce(t.recebido, 0) + coalesce(vl.valor, 0)
                   - coalesce(t.semana + t.comissoes + t.extra + t.correcoes + t.ajuste, 0), 2) as dif,
             coalesce(t.semanas, '{}'::date[]) as semanas
      from trabalho t full join ferias f on f.prestador_id = t.prestador_id
      full join vales vl on vl.prestador_id = coalesce(t.prestador_id, f.prestador_id)
      full join contas ct on ct.prestador_id = coalesce(t.prestador_id, f.prestador_id, vl.prestador_id)
      join public.prestador p on p.id = coalesce(t.prestador_id, f.prestador_id, vl.prestador_id, ct.prestador_id) and p.empresa_id = v_empresa and p.emite_nf
    ),
    semanas as (   -- segundas-feiras cujo sábado cai no mês
      select s::date as semana,
             (select count(*) from public.semana_pagamento sp   -- paga em qualquer mês: não é semana em aberto
              where sp.empresa_id = v_empresa and sp.semana = s::date and sp.pago_em is not null) as pagas
      from generate_series(v_ini - 5, v_fim - 6, interval '1 day') s
      where extract(isodow from s) = 1
    )
    select jsonb_build_object(
      'mes', v_ini,
      'semanas', coalesce((select jsonb_agg(jsonb_build_object('semana', s.semana, 'pagas', s.pagas) order by s.semana) from semanas s), '[]'::jsonb),
      'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
          'prestador_id', x.prestador_id, 'nome', x.nome, 'funcao', x.funcao, 'forma_pagamento', x.forma_pagamento,
          'semana', x.semana, 'comissoes', x.comissoes, 'extra', x.extra, 'correcoes', x.correcoes, 'ajuste', x.ajuste,
          'ferias', x.ferias, 'vale_adiantado', greatest(x.dif, 0), 'vale_anterior', greatest(-x.dif, 0), 'contas', x.contas,
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste + x.ferias + x.dif + x.contas, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;

-- ---------------------------------------------------------------- Pagamentos para o contador (cópia da 20261230270000): a nota é a do prestador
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
                    'Na nota de ' || pn.nome) as nf,
           null::numeric as valor_nf,
           coalesce(fo.usa_recibo, fc2.usa_recibo, false) as fornecedor_sem_nf,
           case when l.acerto = 'socio_paga' then coalesce(so.nome, 'Sócio')
             || case when rp.id is null then '' when rp.retirada_id is null then ' · com a reserva'
                     else ' · dentro da retirada de ' || to_char(rp.data, 'DD/MM') end end as pago_por_socio,
           case when l.acerto = 'socio_paga' then l.valor else 0 end as valor_socio
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.prestador pn on pn.id = l.prestador_nota_id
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

notify pgrst, 'reload schema';
