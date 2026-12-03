-- 0053 · Revisão da R49: o que a van vê como "em aberto" de quem paga no dia
-- O pagamento avulso do mês em andamento (banho pago na hora) abatia a dívida dos meses terminados, e a van
-- deixava de ver o que o cliente ainda devia de novembro. Agora o avulso do mês paga primeiro os serviços do
-- mês (finalizados, pelo valor gravado); só a sobra abate os meses anteriores. O crédito geral usa os serviços
-- do mês em andamento (a fatura do mês pode ainda não estar gerada), então pagar o banho do dia no começo do
-- mês não aparece mais como crédito.
-- PROVISÓRIA (D-082): ver docs/decisoes-pendentes.md.

create or replace function priv.em_aberto_van(p_cliente uuid, p_dia date) returns numeric
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_dia)::date as ini),
  c as (
    select
      (select coalesce(sum(x.total), 0) from public.fatura x, m where x.cliente_id = p_cliente and x.mes < m.ini) as divida_terminada,
      (select coalesce(sum(v.valor), 0) from public.atendimento a
         join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
         join public.atendimento_item_valor v on v.atendimento_item_id = i.id, m
        where a.cliente_id = p_cliente and a.situacao = 'finalizado'
          and a.data >= m.ini and a.data < (m.ini + interval '1 month')::date) as servicos_mes,
      (select coalesce(sum(p.valor), 0) from public.pagamento p join public.fatura x on x.id = p.fatura_id
        where x.cliente_id = p_cliente and p.estornado_em is null) as pago,
      (select coalesce(sum(p.valor), 0) from public.pagamento p
         join public.fatura x on x.id = p.fatura_id
         join public.movimento_caixa mc on mc.id = p.movimento_caixa_id, m
        where x.cliente_id = p_cliente and p.estornado_em is null and mc.recebimento_de = 'avulso'
          and p.data >= m.ini) as avulso_mes
  )
  select case
    when divida_terminada + servicos_mes - pago < 0 then divida_terminada + servicos_mes - pago   -- crédito
    else greatest(divida_terminada - (pago - least(avulso_mes, servicos_mes)), 0)
  end from c
$$;
revoke execute on function priv.em_aberto_van(uuid, date) from public, anon, authenticated;
