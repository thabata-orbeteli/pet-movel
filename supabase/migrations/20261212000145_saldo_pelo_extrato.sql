-- 0145 · Saldo do giro pelo extrato do banco (U31; requisitos Financeiro → Giro da empresa)
-- Quando o extrato da conta já foi importado até o dia da foto (fim do mês, ou o dia escolhido no giro do dia), o
-- saldo da conta vem da coluna Saldo da última linha até aquele dia, somando as contas; digitar continua valendo
-- quando não há extrato.
-- - priv.saldo_extrato(empresa, dia): para cada conta (as ativas e as que têm linha no mês), o Saldo da última linha
--   com data de lançamento até o dia (o Saldo da Caixa anda na ordem do lançamento). Só vale quando TODAS essas contas
--   têm extrato no mês do dia com lançamento até o dia e a linha tem Saldo; senão nulo (cai no digitado).
--   Devolve {saldo, data} (data = o último lançamento usado, para a tela mostrar "saldo do extrato de DD/MM").
-- - giro_foto e giro_no_dia: as mesmas de 0131/0132, usando esse saldo antes do digitado; devolvem 'saldo_extrato'.

create function priv.saldo_extrato(p_empresa uuid, p_dia date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_mes   date := date_trunc('month', p_dia)::date;
  v_saldo numeric := 0;
  v_data  date;
  r       record;
  v_s     numeric;
  v_d     date;
  v_n     integer := 0;
begin
  for r in
    select c.id from public.conta_bancaria c
    where c.empresa_id = p_empresa
      and (c.ativa or exists (select 1 from public.extrato_linha l where l.conta_id = c.id
                              and l.data_lancamento >= v_mes and l.data_lancamento <= p_dia))
  loop
    v_n := v_n + 1;
    v_s := null;
    select l.saldo, l.data_lancamento into v_s, v_d from public.extrato_linha l
    where l.conta_id = r.id and l.data_lancamento >= v_mes and l.data_lancamento <= p_dia
    order by l.data_lancamento desc, l.ordem desc, l.created_at desc
    limit 1;
    if v_s is null then
      return null;  -- sem extrato da conta no mês até o dia, ou a coluna Saldo veio vazia
    end if;
    v_saldo := v_saldo + v_s;
    v_data := greatest(v_data, v_d);
  end loop;
  if v_n = 0 then
    return null;
  end if;
  return jsonb_build_object('saldo', round(v_saldo, 2), 'data', v_data);
end $$;
revoke execute on function priv.saldo_extrato(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------- foto do fim do mês (0131 + extrato)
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

-- ---------------------------------------------------------------- giro no dia (0132 + extrato)
create or replace function public.giro_no_dia(p_data date, p_saldo numeric default null, p_hoje date default null) returns jsonb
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
  v_ext     jsonb;
  v_saldo   numeric;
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

  -- extrato do banco importado até o dia: o saldo vem dele (U31); senão o digitado
  v_ext := priv.saldo_extrato(v_empresa, p_data);
  v_saldo := coalesce((v_ext ->> 'saldo')::numeric, round(p_saldo, 2));

  v_pagar := v_contas + v_cartao + v_prest + v_multas + v_cred + v_reserva;

  return jsonb_build_object(
    'data', p_data,
    'saldo_conta', v_saldo,
    'saldo_extrato', v_ext,
    'caixa_vans', v_caixa,
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'servicos_sem_preco', v_sem_pr,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_caixa + v_rec - v_pagar end);
end $$;

