-- Retirada dos sócios (Tata 30/12): na lista "Contas da empresa que o sócio paga", cada conta diz de que mês é (a tela separa
-- as de meses anteriores) e a parcela sem fornecedor usa o de outra parcela da mesma compra. Resto igual à 20261230220000.
CREATE OR REPLACE FUNCTION public.retirada_saldo(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa  uuid := priv.empresa_id();
  v_ini      date := date_trunc('month', p_mes)::date;
  v_fim      date;
  v_terminou boolean;
  v_saldo    jsonb := '{}'::jsonb;
  v_m        date;
  v_r        numeric;
  s          record;
  v_lista    jsonb;
  v_semanas  jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_terminou := v_fim <= priv.hoje();

  select coalesce(jsonb_object_agg(so.id::text, so.saldo_inicial), '{}'::jsonb) into v_saldo
  from public.socio so where so.empresa_id = v_empresa and so.saldo_desde <= v_ini;

  -- meses anteriores: desde saldo_desde ou, sem ele, do primeiro mês com retirada do sócio
  select min(coalesce(so.saldo_desde, (select min(r.mes) from public.retirada_socio_mes r where r.socio_id = so.id)))
  into v_m from public.socio so where so.empresa_id = v_empresa;
  while v_m is not null and v_m < v_ini loop
    v_r := (public.resultado_mes(v_m) -> 'total' ->> 'resultado')::numeric;
    for s in
      select x.socio_id, coalesce(x.sugerida, 0) as direito, coalesce(ex.valor, 0) as extra,
             priv.contas_do_socio(v_empresa, x.socio_id, v_m) as contas,
             coalesce((select sum(rl.valor) - coalesce(sum((select sum(p.valor) from public.retirada_parte p where p.retirada_id = rl.id)), 0)
                       from public.retirada_lancamento rl
                       where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.data >= v_m
                         and rl.data < (v_m + interval '1 month')::date),
                      -- mês confirmado do jeito antigo, sem lançamento
                      (select r.valor from public.retirada_socio_mes r where r.empresa_id = v_empresa and r.socio_id = x.socio_id and r.mes = v_m and r.transferido is null),
                      0) as dele
      from priv.retirada_socios(v_empresa, v_m, v_r) x
      join public.socio so on so.id = x.socio_id
      left join public.retirada_extra ex on ex.empresa_id = v_empresa and ex.socio_id = x.socio_id and ex.mes = v_m
      where v_m >= coalesce(so.saldo_desde, (select min(r2.mes) from public.retirada_socio_mes r2
                                             where r2.empresa_id = v_empresa and r2.socio_id = x.socio_id))
    loop
      v_saldo := jsonb_set(v_saldo, array[s.socio_id::text],
        to_jsonb(coalesce((v_saldo ->> s.socio_id::text)::numeric, 0) + s.direito + s.extra - s.contas - s.dele));
    end loop;
    v_m := (v_m + interval '1 month')::date;
  end loop;

  v_r := (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric;
  select coalesce(jsonb_agg(jsonb_build_object(
           'socio_id', x.socio_id, 'nome', x.nome, 'ativo', x.ativo,
           'retirada_padrao', x.retirada_padrao, 'sugerida', x.sugerida,
           'saldo_desde', so.saldo_desde, 'saldo_inicial', so.saldo_inicial,
           'saldo_anterior', c.anterior,
           'direito', d.direito,
           'retirado', c.retirado, 'pro_labore', coalesce(l.pro_labore, 0),
           'distribuicao', c.retirado - coalesce(l.pro_labore, 0),
           'de_parceiro', coalesce(l.de_parceiro, 0),
           'da_empresa', c.partes, 'dele', c.retirado - c.partes,
           'contas_dele', c.contas, 'extra', c.extra,
           -- o do relatório do parceiro só desconta quando o mês fecha, junto com o direito do mês
           'a_receber', c.anterior - (c.retirado - c.partes) + coalesce(l.do_relatorio, 0),
           'pode_retirar', case when d.direito is not null then
             c.anterior + d.direito + c.extra - c.contas - (c.retirado - c.partes) end,
           'reserva', priv.reserva_do_socio(v_empresa, x.socio_id, v_fim),
           'reserva_usos', coalesce(ru.lista, '[]'::jsonb),
           'contas_empresa', coalesce(ce.lista, '[]'::jsonb),
           'contas_dele_lista', coalesce(cd.lista, '[]'::jsonb),
           'lancamentos', coalesce(l.lista, '[]'::jsonb),
           'no_extrato', coalesce(e.lista, '[]'::jsonb)) order by x.ordem), '[]'::jsonb)
  into v_lista
  from priv.retirada_socios(v_empresa, v_ini, v_r) x
  join public.socio so on so.id = x.socio_id
  cross join lateral (select case when v_terminou then x.sugerida else x.retirada_padrao end as direito) d
  left join lateral (
    select sum(rl.valor) as retirado, sum(rl.valor) filter (where rl.tipo = 'pro_labore') as pro_labore,
           sum(rl.valor) filter (where rl.parceiro_id is not null) as de_parceiro,
           sum(rl.valor) filter (where rl.mes_parceiro is not null) as do_relatorio,
           sum((select sum(p.valor) from public.retirada_parte p where p.retirada_id = rl.id)) as partes,
           jsonb_agg(jsonb_build_object('id', rl.id, 'data', rl.data, 'tipo', rl.tipo, 'valor', rl.valor, 'observacao', rl.observacao,
                       'parceiro', (select pa.nome from public.parceiro pa where pa.id = rl.parceiro_id),
                       'automatico', rl.mes_parceiro is not null,
                       'partes', coalesce((select jsonb_agg(jsonb_build_object('tipo', p.tipo, 'descricao', p.descricao, 'valor', p.valor,
                                             'lancamento_id', p.lancamento_id, 'semana_id', p.semana_pagamento_id) order by p.tipo, p.valor desc, p.id)
                                           from public.retirada_parte p where p.retirada_id = rl.id), '[]'::jsonb))
                     order by rl.data, rl.created_at) as lista
    from public.retirada_lancamento rl
    where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.data >= v_ini and rl.data < v_fim
  ) l on true
  cross join lateral (
    select coalesce((v_saldo ->> x.socio_id::text)::numeric, 0) as anterior, coalesce(l.retirado, 0) as retirado,
           coalesce(l.partes, 0) as partes, priv.contas_do_socio(v_empresa, x.socio_id, v_ini) as contas,
           coalesce((select ex.valor from public.retirada_extra ex
                     where ex.empresa_id = v_empresa and ex.socio_id = x.socio_id and ex.mes = v_ini), 0) as extra
  ) c
  -- pagamentos feitos com a reserva no mês
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', p.id, 'data', p.data, 'descricao', p.descricao, 'valor', p.valor) order by p.data, p.created_at) as lista
    from public.retirada_parte p
    where p.empresa_id = v_empresa and p.socio_id = x.socio_id and p.retirada_id is null and p.data >= v_ini and p.data < v_fim
  ) ru on true
  -- contas da empresa que o sócio paga: as do mês e as de antes que ele ainda não pegou
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', lf.id, 'descricao', coalesce(nullif(btrim(lf.descricao), ''), fo.nome,
               -- parcela sem fornecedor: o de outra parcela da mesma compra
               (select fi.nome from public.lancamento_financeiro ir join public.fornecedor fi on fi.id = ir.fornecedor_id
                where ir.empresa_id = v_empresa and ir.parcela_grupo = lf.parcela_grupo and ir.apagado_em is null order by ir.parcela_numero limit 1), cg.rotulo),
             'mes', lf.mes, 'valor', lf.valor, 'vencimento', coalesce(lf.vencimento, lf.data), 'parcela', case when lf.parcela_total is not null
               then lf.parcela_numero || '/' || lf.parcela_total end,
             'situacao', case when p.id is null then 'falta' when p.retirada_id is null then 'reserva' else 'pegou' end, 'pego_em', p.data)
             order by (p.id is not null), coalesce(lf.vencimento, lf.data), lf.created_at) as lista
    from public.lancamento_financeiro lf
    left join public.fornecedor fo on fo.id = lf.fornecedor_id
    left join public.categoria_gasto cg on cg.id = lf.categoria_id
    left join public.retirada_parte p on p.lancamento_id = lf.id
    where lf.empresa_id = v_empresa and lf.acerto_socio_id = x.socio_id and lf.acerto = 'socio_paga' and lf.apagado_em is null
      and (lf.mes = v_ini or (lf.mes < v_ini and p.id is null) or (p.data >= v_ini and p.data < v_fim))
  ) ce on true
  -- contas do sócio que a empresa paga (convênio), no mês
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', lf.id, 'descricao', coalesce(nullif(btrim(lf.descricao), ''), fo.nome, cg.rotulo), 'valor', lf.valor)
                     order by coalesce(lf.vencimento, lf.data), lf.created_at) as lista
    from public.lancamento_financeiro lf
    left join public.fornecedor fo on fo.id = lf.fornecedor_id
    left join public.categoria_gasto cg on cg.id = lf.categoria_id
    where lf.empresa_id = v_empresa and lf.acerto_socio_id = x.socio_id and lf.acerto = 'do_socio' and lf.apagado_em is null and lf.mes = v_ini
  ) cd on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', el.id, 'data', el.data_movimento, 'valor', -el.valor, 'nome', el.nome,
                                        'tipo', case when el.tipo = 'pro_labore' then 'pro_labore' else 'distribuicao' end)
                     order by el.data_movimento, el.ordem) as lista
    from public.extrato_linha el
    where el.empresa_id = v_empresa and el.mes = v_ini and el.tipo in ('pro_labore', 'retirada_socio')
      and priv.socio_da_linha(v_empresa, el.cpf_cnpj) = x.socio_id
      -- já lançada: por ela, à mão com o mesmo valor, ou em partes no mesmo dia (um Pix só)
      and priv.extrato_retirada(el.id) is null
  ) e on true
  where x.ativo or l.retirado is not null;

  -- semanas pagas de prestadores que podem ter saído pela conta do sócio
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome, 'semana', w.semana, 'livre', w.livre) order by w.semana desc, w.nome), '[]'::jsonb)
  into v_semanas
  from (select sp.id, pr.nome, sp.semana, priv.semana_livre(v_empresa, sp.id) as livre
        from public.semana_pagamento sp join public.prestador pr on pr.id = sp.prestador_id
        where sp.empresa_id = v_empresa and sp.pago_em is not null and sp.semana >= v_ini - 35 and sp.semana < v_fim) w
  where w.livre > 0;

  return jsonb_build_object('mes', v_ini, 'mes_terminou', v_terminou, 'socios', v_lista, 'semanas', v_semanas);
end $function$;
