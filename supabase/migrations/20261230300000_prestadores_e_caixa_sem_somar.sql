-- Prestadores sem NF e dinheiro em caixa, cada um com o seu saldo (Tata 30/12: "o que é de cada um, tira as somas"): o que sobra
-- dos prestadores não vai mais para o caixa. O total, usado no giro, é o mesmo; o giro mostra as duas linhas.
create function priv.dinheiro_parte(p_empresa uuid, p_ate date, p_tipo text) returns numeric
language sql stable set search_path = '' as $$
  select coalesce((select sum(p.valor) from public.retirada_parte p where p.empresa_id = p_empresa and p.tipo = p_tipo and p.data < p_ate), 0)
    - case when p_tipo = 'reserva' then
        coalesce((select sum(p.valor) from public.retirada_parte p
                  where p.empresa_id = p_empresa and p.tipo = 'conta' and p.retirada_id is null and p.data < p_ate), 0)
      else
        coalesce((select sum(m.valor) from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
                  where m.empresa_id = p_empresa and m.tipo = 'dinheiro_carlos' and c.data < least(p_ate, priv.hoje() + 1)
                    and c.data >= priv.dinheiro_inicio(p_empresa)), 0) end
$$;
revoke execute on function priv.dinheiro_parte(uuid, date, text) from public, anon, authenticated;

create or replace function priv.dinheiro_prestadores(p_empresa uuid, p_ate date) returns numeric
language sql stable set search_path = '' as $$
  select priv.dinheiro_parte(p_empresa, p_ate, 'reserva') + priv.dinheiro_parte(p_empresa, p_ate, 'caixa')
$$;

create or replace function public.dinheiro_prestadores(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_desde   date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim   := (v_ini + interval '1 month')::date;
  v_desde := priv.dinheiro_inicio(v_empresa);
  return jsonb_build_object(
    'mes', v_ini, 'desde', v_desde,
    -- com quem está: o sócio da última retirada com dinheiro para prestadores
    'socio_id', (select p.socio_id from public.retirada_parte p where p.empresa_id = v_empresa and p.tipo in ('reserva', 'caixa') and p.data < v_fim order by p.data desc, p.created_at desc limit 1),
    'saldo_anterior', priv.dinheiro_prestadores(v_empresa, v_ini),
    'anterior_prestadores', priv.dinheiro_parte(v_empresa, v_ini, 'reserva'), 'anterior_caixa', priv.dinheiro_parte(v_empresa, v_ini, 'caixa'),
    'sobra_prestadores', priv.dinheiro_parte(v_empresa, v_fim, 'reserva'), 'sobra_caixa', priv.dinheiro_parte(v_empresa, v_fim, 'caixa'),
    'retirado', (select coalesce(sum(p.valor), 0) from public.retirada_parte p
                 where p.empresa_id = v_empresa and p.tipo = 'reserva' and p.data >= v_ini and p.data < v_fim),
    'retirado_caixa', (select coalesce(sum(p.valor), 0) from public.retirada_parte p
                       where p.empresa_id = v_empresa and p.tipo = 'caixa' and p.data >= v_ini and p.data < v_fim),
    'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'data', p.data, 'descricao', p.descricao, 'valor', p.valor)
                                             order by p.descricao, p.data, p.created_at), '[]'::jsonb)
                   from public.retirada_parte p
                   where p.empresa_id = v_empresa and p.tipo = 'conta' and p.retirada_id is null and p.data >= v_ini and p.data < v_fim),
    'suprimentos', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'data', c.data, 'van', vn.nome, 'valor', m.valor)
                                              order by c.data, vn.nome, m.id), '[]'::jsonb)
                    from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id join public.van vn on vn.id = c.van_id
                    where m.empresa_id = v_empresa and m.tipo = 'dinheiro_carlos' and c.data >= greatest(v_ini, v_desde)
                      and c.data < least(v_fim, priv.hoje() + 1) and v_desde is not null),
    'sobra', priv.dinheiro_prestadores(v_empresa, v_fim),
    -- semana paga de quem não emite NF, ainda sem dizer que foi deste dinheiro
    'faltam', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome, 'semana', w.semana, 'livre', w.livre) order by w.nome, w.semana), '[]'::jsonb)
               from (select sp.id, pr.nome, sp.semana, priv.semana_livre(v_empresa, sp.id) as livre
                     from public.semana_pagamento sp join public.prestador pr on pr.id = sp.prestador_id
                     where sp.empresa_id = v_empresa and not pr.emite_nf and sp.pago_em is not null
                       and (sp.pago_em at time zone 'America/Sao_Paulo')::date >= date_trunc('month', coalesce(least(v_desde, v_ini), v_ini))::date
                       and (sp.pago_em at time zone 'America/Sao_Paulo')::date < v_fim) w
               where w.livre > 0));
end $$;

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
    'dinheiro_socio', v_dinh,
    'dinheiro_socio_prestadores', priv.dinheiro_parte(p_empresa, v_fim, 'reserva'), 'dinheiro_socio_caixa', priv.dinheiro_parte(p_empresa, v_fim, 'caixa'),
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'atendimentos_sem_fatura', v_sem_fat,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_caixa + v_dinh + v_rec - v_pagar end);
end $$;
