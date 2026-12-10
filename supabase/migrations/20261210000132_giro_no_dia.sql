-- 0132 · Giro num dia escolhido (U30; Thábata 10/12: para a venda da empresa, o giro no dia exato da venda)
-- giro_no_dia(data, saldo, hoje): só o administrador; o saldo da conta naquele dia é digitado na hora e não fica gravado.
-- Como a foto do fim do mês (0130/0131), mas cortada no fim do dia escolhido:
-- - A receber, por cliente: faturas dos meses anteriores ao do dia + do mês do dia: os serviços finalizados até o dia
--   (pelo valor de cada serviço, com ou sem fatura gerada) e os ajustes lançados até o dia − pagamentos até o dia.
--   Crédito (pagou a mais) vai para o a pagar. Serviço finalizado sem preço é contado à parte (entra como 0).
-- - Contas: despesas com data até o dia, não pagas até o dia (compras do cartão contam pela fatura).
-- - Fatura do cartão: as importadas até o mês do dia, não pagas até o dia. Compra feita e ainda não importada não
--   entra (avisado na tela).
-- - Prestadores: como no mês, com os dias até o dia escolhido (priv.giro_prestadores).
-- - Multas com data até o dia; reservas: guardados até o mês do dia − usados até o dia; caixa das vans: o último
--   caixa de cada van até o dia.
-- PROVISÓRIA (D-155): ver docs/decisoes-pendentes.md.

create function public.giro_no_dia(p_data date, p_saldo numeric default null, p_hoje date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_fim     date := p_data + 1;
  v_mes     date := date_trunc('month', p_data)::date;
  v_rec     numeric;
  v_cred    numeric;
  v_dev     int;
  v_sem_pr  int;
  v_contas  numeric;
  v_cartao  numeric;
  v_prest   numeric;
  v_multas  numeric;
  v_caixa   numeric;
  v_reserva numeric;
  v_pagar   numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Diga o dia' using errcode = '22023';
  end if;
  if p_data > coalesce(p_hoje, priv.hoje()) then
    raise exception 'Escolha hoje ou um dia que já passou' using errcode = '22023';
  end if;

  with deve as (
    select f.cliente_id, f.total as valor from public.fatura f
    where f.empresa_id = v_empresa and f.mes < v_mes
    union all
    select a.cliente_id, coalesce(v.valor, 0) from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_mes and a.data < v_fim
    union all
    select f.cliente_id, aj.valor from public.fatura_ajuste aj join public.fatura f on f.id = aj.fatura_id
    where f.empresa_id = v_empresa and f.mes = v_mes and (aj.created_at at time zone 'America/Sao_Paulo')::date < v_fim
    union all
    select x.cliente_id, -p.valor from public.pagamento p join public.fatura x on x.id = p.fatura_id
    where x.empresa_id = v_empresa and p.data < v_fim
      and (p.estornado_em is null or (p.estornado_em at time zone 'America/Sao_Paulo')::date >= v_fim)
  ), c as (select cliente_id, sum(valor) as aberto from deve group by cliente_id)
  select coalesce(sum(aberto) filter (where aberto > 0), 0), coalesce(-sum(aberto) filter (where aberto < 0), 0),
         count(*) filter (where aberto > 0)
  into v_rec, v_cred, v_dev from c;

  select count(*) into v_sem_pr from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_mes and a.data < v_fim and v.valor is null;

  select coalesce(sum(l.valor), 0) into v_contas from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
    and l.data < v_fim and (l.pago_em is null or l.pago_em >= v_fim);

  select coalesce(sum(fc.total), 0) into v_cartao from public.fatura_cartao fc
  where fc.empresa_id = v_empresa and fc.apagado_em is null and fc.mes <= v_mes
    and (fc.pago_em is null or fc.pago_em >= v_fim);

  v_prest := priv.giro_prestadores(v_empresa, v_fim);

  select coalesce(sum(m.valor), 0) into v_multas from public.multa_van m
  where m.empresa_id = v_empresa and (m.data_hora at time zone 'America/Sao_Paulo')::date < v_fim
    and (m.pago_em is null or m.pago_em >= v_fim);

  select coalesce(sum(case when c.fechado_em is not null then coalesce(c.saldo_conferido, c.saldo_calculado, 0)
                           else greatest(coalesce(public.saldo_caixa(c.id), 0), 0) end), 0)
  into v_caixa
  from (select distinct on (cv.van_id) cv.* from public.caixa_van cv
        where cv.empresa_id = v_empresa and cv.data < v_fim order by cv.van_id, cv.data desc) c;

  select coalesce(sum(r.saldo_inicial
           + coalesce((select sum(case m.tipo when 'guardado' then m.valor else -m.valor end) from public.reserva_movimento m
                       where m.reserva_id = r.id and case m.tipo when 'guardado' then m.mes <= v_mes else m.data < v_fim end), 0)), 0)
  into v_reserva
  from public.reserva r where r.empresa_id = v_empresa and r.mes_inicio <= v_mes;

  v_pagar := v_contas + v_cartao + v_prest + v_multas + v_cred + v_reserva;

  return jsonb_build_object(
    'data', p_data,
    'saldo_conta', round(p_saldo, 2),
    'caixa_vans', v_caixa,
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'servicos_sem_preco', v_sem_pr,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when p_saldo is not null then round(p_saldo, 2) + v_caixa + v_rec - v_pagar end);
end $$;

revoke execute on function public.giro_no_dia(date, numeric, date) from public, anon;
grant execute on function public.giro_no_dia(date, numeric, date) to authenticated;
