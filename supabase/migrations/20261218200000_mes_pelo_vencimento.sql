-- Despesa conta no mês em que vence; se for paga antes, no mês em que foi paga (Thábata 18/12/2026).
--
-- Mês de referência de uma despesa = mês do MENOR entre "paga em" e vencimento:
--   - a pagar (sem "paga em"): mês do vencimento;
--   - paga antes do vencimento: mês do pagamento;
--   - paga no dia ou depois do vencimento: continua no mês do vencimento (pagar atrasado não muda o mês);
--   - sem vencimento: mês do "paga em" (que, vazio, é a data do lançamento).
-- Fica de fora o que já tem regra própria: conta gerada por conta fixa (nasce no mês do vencimento e o índice
-- conta + mês não deixa mudar) e compra da fatura do cartão (mês da fatura). Receita avulsa não muda.
-- Mês fechado é respeitado nos dois sentidos: a despesa não sai de um mês fechado nem entra num.
-- Como todos os totais (Despesas do mês, resultado por van, fechamento, previsão, giro, pagamentos para o
-- contador) leem lancamento_financeiro.mes, a regra vale para todos eles.

create function priv.lancamento_mes_pelo_vencimento() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_alvo date;
begin
  if new.tipo <> 'despesa' or new.conta_fixa_id is not null or new.fatura_cartao_id is not null
     or new.apagado_em is not null then
    return new;
  end if;
  v_alvo := date_trunc('month', least(new.pago_em, new.vencimento))::date;
  if v_alvo is null or v_alvo = new.mes then
    return new;
  end if;
  if priv.mes_fechado(new.empresa_id, v_alvo) then
    return new;
  end if;
  if tg_op = 'UPDATE' and priv.mes_fechado(old.empresa_id, old.mes) then
    return new;
  end if;
  new.mes := v_alvo;
  return new;
end $$;
revoke execute on function priv.lancamento_mes_pelo_vencimento() from public, anon, authenticated;
-- depois de lancamento_pago_padrao (que preenche o "paga em"): gatilhos "before" rodam em ordem de nome
create trigger lancamento_vencimento_define_mes before insert or update on public.lancamento_financeiro
  for each row execute function priv.lancamento_mes_pelo_vencimento();

-- O DAS pode ser lançado num mês e vencer no outro: a recusa "mês de referência = mês da data" continua só na
-- hora de lançar (a divisão pelas vans usa o faturamento do mês anterior ao da data); depois o gatilho acima
-- leva o DAS para o mês do vencimento ou do pagamento, como as outras despesas.

-- As despesas que já existem passam para a regra nova (meses fechados ficam como estão).
update public.lancamento_financeiro l
set mes = date_trunc('month', least(l.pago_em, l.vencimento))::date
where l.tipo = 'despesa' and l.conta_fixa_id is null and l.fatura_cartao_id is null and l.apagado_em is null
  and least(l.pago_em, l.vencimento) is not null
  and l.mes <> date_trunc('month', least(l.pago_em, l.vencimento))::date
  and not priv.mes_fechado(l.empresa_id, l.mes)
  and not priv.mes_fechado(l.empresa_id, date_trunc('month', least(l.pago_em, l.vencimento))::date);

-- Giro do fim do mês: a conta a pagar é dívida desde o dia em que foi lançada, mesmo que só conte no resultado
-- do mês do vencimento (o giro no dia já olhava a data). Cópia da 20261212000145 com essa troca.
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
  v_ext     jsonb;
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

  select coalesce(sum(l.valor), 0) into v_contas from public.lancamento_financeiro l
  where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
    and l.data < v_fim and (l.pago_em is null or l.pago_em >= v_fim);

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
    'saldo_extrato', v_ext,
    'caixa_vans', v_caixa,
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'atendimentos_sem_fatura', v_sem_fat,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_caixa + v_rec - v_pagar end);
end $$;

