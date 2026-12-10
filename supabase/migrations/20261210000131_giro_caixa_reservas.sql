-- 0131 · Giro da empresa com o dinheiro das vans e as reservas (U30; Thábata 10/12 na D-154: "coloca tudo que faz parte
-- de um giro"; pensando na venda da empresa: o giro é o que é do dono no fim do mês, já tirado o que a empresa deve).
-- - Entra no lado do dinheiro: o caixa das vans no último dia (o último caixa de cada van até o fim do mês; fechado =
--   o que o Carlos contou, aberto = o saldo calculado, negativo conta 0).
-- - Entra no a pagar: as reservas dos prestadores (férias) no último dia: saldo inicial + guardados até o mês −
--   usados até o último dia. É dinheiro da empresa que já é deles.
-- giro = saldo da conta + caixa das vans + a receber − a pagar.
-- PROVISÓRIA (D-154): ver docs/decisoes-pendentes.md.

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
  v_prest   numeric;
  v_multas  numeric;
  v_pagar   numeric;
  v_caixa   numeric;
  v_reserva numeric;
begin
  select s.saldo into v_saldo from public.saldo_conta s where s.empresa_id = p_empresa and s.mes = v_ini;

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

  select coalesce(sum(l.valor), 0) into v_contas from public.lancamento_financeiro l
  where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
    and l.mes <= v_ini and (l.pago_em is null or l.pago_em >= v_fim);

  select coalesce(sum(fc.total), 0) into v_cartao from public.fatura_cartao fc
  where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.mes <= v_ini
    and (fc.pago_em is null or fc.pago_em >= v_fim);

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

  v_pagar := v_contas + v_cartao + v_prest + v_multas + v_cred + v_reserva;

  return jsonb_build_object(
    'mes', v_ini,
    'saldo_conta', v_saldo,
    'caixa_vans', v_caixa,
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'atendimentos_sem_fatura', v_sem_fat,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_caixa + v_rec - v_pagar end);
end $$;
revoke execute on function priv.giro_foto(uuid, date) from public, anon, authenticated;
