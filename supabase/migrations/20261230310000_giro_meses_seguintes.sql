-- Giro da empresa: o a pagar passa a ter TODAS as despesas dos meses seguintes já conhecidas, separadas em boleto e cartão
-- (Tata 30/12: "deveria ser o total das despesas dos meses seguintes, pra contas boleto e as de cartão").
-- Antes entravam só as contas com data de lançamento até o fim do mês, um pedaço das parcelas.

-- [{mes, boleto, cartao}], um item por mês depois de p_mes que tem despesa.
-- Boleto: lançadas fora do cartão, com mês de referência depois do mês do giro, não pagas até o último dia dele. Só o que já
--   se conhecia no fim do mês (lançado ou datado até ali): a foto de um mês passado não muda com as despesas novas.
--   Fora: conta pessoal do sócio e a que já saiu da conta com uma retirada dele.
-- Cartão: a fatura que vence no mês seguinte (se já importada) e as parcelas que ainda vão cair, tiradas da última fatura de
--   cada cartão que vence até o mês seguinte (mesma conta de parcelasFuturas, em web/src/lib/contasPagar.ts).
create function priv.giro_meses_seguintes(p_empresa uuid, p_mes date) returns jsonb
language sql stable set search_path = '' as $$
  with d as (
    select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim,
           (date_trunc('month', p_mes) + interval '2 months')::date as fim2
  ), base as (
    select distinct on (fc.cartao_id) fc.* from public.fatura_cartao fc, d
    where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.vencimento < d.fim2
    order by fc.cartao_id, fc.mes desc
  ), compra as (
    select b.vencimento, l.valor,
           regexp_match(l.descricao, '(?<!\d)(\d{1,2})\s*(?:/|DE)\s*(\d{1,2})(?!\d)(?!\s*/)', 'i')::int[] as p
    from base b join public.lancamento_financeiro l on l.fatura_cartao_id = b.id
    where l.apagado_em is null and l.valor > 0
  ), tudo as (
    select l.mes, l.valor as boleto, 0::numeric as cartao
    from public.lancamento_financeiro l, d
    where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
      and l.mes > d.ini and (l.pago_em is null or l.pago_em >= d.fim) and l.acerto is distinct from 'do_socio'
      and (l.data < d.fim or (l.created_at at time zone 'America/Sao_Paulo')::date < d.fim)
      and not exists (select 1 from public.retirada_parte rp where rp.lancamento_id = l.id and rp.data < d.fim)
    union all
    select date_trunc('month', fc.vencimento)::date, 0, fc.total from public.fatura_cartao fc, d
    where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.vencimento >= d.fim and fc.vencimento < d.fim2
      and (fc.pago_em is null or fc.pago_em >= d.fim)
    union all
    select date_trunc('month', c.vencimento + make_interval(months => k))::date, 0, c.valor
    from compra c, d, generate_series(1, c.p[2] - c.p[1]) k
    where c.p[1] >= 1 and c.p[2] between 2 and 36 and c.vencimento + make_interval(months => k) >= d.fim
  )
  select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'boleto', m.boleto, 'cartao', m.cartao) order by m.mes), '[]'::jsonb)
  from (select mes, sum(boleto) as boleto, sum(cartao) as cartao from tudo group by mes) m;
$$;
revoke execute on function priv.giro_meses_seguintes(uuid, date) from public, anon, authenticated;

create or replace function priv.giro_foto(p_empresa uuid, p_mes date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_saldo   numeric;
  v_rec     numeric;
  v_cred    numeric;
  v_dev     int;
  v_sem_fat int;
  v_contas  numeric;
  v_cartao  numeric;
  v_seg     jsonb;
  v_seg_bol numeric;
  v_seg_car numeric;
  v_prest   numeric;
  v_multas  numeric;
  v_pagar   numeric;
  v_caixa   numeric;
  v_reserva numeric;
  v_ext     jsonb;
  v_dinh    numeric := priv.dinheiro_prestadores(p_empresa, (date_trunc('month', p_mes) + interval '1 month')::date);
begin
  select s.saldo into v_saldo from public.saldo_conta s where s.empresa_id = p_empresa and s.mes = v_ini;
  -- extrato do banco importado até o último dia: o saldo vem dele (U31)
  v_ext := priv.saldo_extrato(p_empresa, v_fim - 1);
  if v_ext is not null then
    v_saldo := (v_ext ->> 'saldo')::numeric;
  end if;

  with c as (
    select f.cliente_id,
           sum(f.total) - coalesce((select sum(p.valor) from public.pagamento p join public.fatura x on x.id = p.fatura_id
                                    where x.cliente_id = f.cliente_id and p.data < v_fim
                                      and (p.estornado_em is null or (p.estornado_em at time zone 'America/Sao_Paulo')::date >= v_fim)), 0) as aberto
    from public.fatura f
    where f.empresa_id = p_empresa and f.mes <= v_ini
    group by f.cliente_id
  )
  select coalesce(sum(aberto) filter (where aberto > 0), 0), coalesce(-sum(aberto) filter (where aberto < 0), 0),
         count(*) filter (where aberto > 0)
  into v_rec, v_cred, v_dev from c;

  select count(*) into v_sem_fat from public.atendimento a
  where a.empresa_id = p_empresa and a.data < v_fim and a.situacao = 'finalizado'
    and not exists (select 1 from public.fatura f where f.empresa_id = p_empresa and f.cliente_id = a.cliente_id
                    and f.mes = date_trunc('month', a.data)::date);

  -- contas vencidas: do mês ou de antes, sem pagar até o último dia. Fora: a conta pessoal do sócio (desconta dele) e a
  -- que já saiu da conta junto com uma retirada dele.
  select coalesce(sum(l.valor), 0) into v_contas from public.lancamento_financeiro l
  where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
    and l.mes <= v_ini and (l.pago_em is null or l.pago_em >= v_fim) and l.acerto is distinct from 'do_socio'
    and not exists (select 1 from public.retirada_parte rp where rp.lancamento_id = l.id and rp.data < v_fim);

  select coalesce(sum(fc.total), 0) into v_cartao from public.fatura_cartao fc
  where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.vencimento < v_fim
    and (fc.pago_em is null or fc.pago_em >= v_fim);

  v_seg := priv.giro_meses_seguintes(p_empresa, v_ini);
  select coalesce(sum((x ->> 'boleto')::numeric), 0), coalesce(sum((x ->> 'cartao')::numeric), 0)
  into v_seg_bol, v_seg_car from jsonb_array_elements(v_seg) x;

  v_prest := priv.giro_prestadores(p_empresa, v_fim);

  select coalesce(sum(m.valor), 0) into v_multas from public.multa_van m
  where m.empresa_id = p_empresa and (m.data_hora at time zone 'America/Sao_Paulo')::date < v_fim
    and (m.pago_em is null or m.pago_em >= v_fim);

  -- dinheiro nas vans: o último caixa de cada van até o último dia (fechado: o que o Carlos contou; aberto: o calculado)
  select coalesce(sum(case when c.fechado_em is not null then coalesce(c.saldo_conferido, c.saldo_calculado, 0)
                           else greatest(coalesce(public.saldo_caixa(c.id), 0), 0) end), 0)
  into v_caixa
  from (select distinct on (cv.van_id) cv.* from public.caixa_van cv
        where cv.empresa_id = p_empresa and cv.data < v_fim order by cv.van_id, cv.data desc) c;

  -- reservas dos prestadores (dinheiro guardado que é deles): saldo no último dia
  select coalesce(sum(r.saldo_inicial
           + coalesce((select sum(case m.tipo when 'guardado' then m.valor else -m.valor end) from public.reserva_movimento m
                       where m.reserva_id = r.id and case m.tipo when 'guardado' then m.mes <= v_ini else m.data < v_fim end), 0)), 0)
  into v_reserva
  from public.reserva r where r.empresa_id = p_empresa and r.mes_inicio <= v_ini;

  v_pagar := v_contas + v_cartao + v_seg_bol + v_seg_car + v_prest + v_multas + v_cred + v_reserva;

  return jsonb_build_object(
    'mes', v_ini,
    'saldo_conta', v_saldo,
    'saldo_extrato', v_ext,
    'caixa_vans', v_caixa,
    'dinheiro_socio', v_dinh,
    'dinheiro_socio_prestadores', priv.dinheiro_parte(p_empresa, v_fim, 'reserva'), 'dinheiro_socio_caixa', priv.dinheiro_parte(p_empresa, v_fim, 'caixa'),
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'atendimentos_sem_fatura', v_sem_fat,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'boleto_seguintes', v_seg_bol,
                                  'cartao_seguintes', v_seg_car, 'meses_seguintes', v_seg, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_caixa + v_dinh + v_rec - v_pagar end);
end $$;
