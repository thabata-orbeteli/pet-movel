-- O mês termina quando não tem mais expediente nele (Tata 30/12: "não vai ter expediente no último dia, tem que deixar ele
-- inteligente pra já deixar o mês fechado"). Antes todas as telas esperavam o dia 1º.
-- Terminou = não sobra dia de trabalho depois de hoje no mês e, se hoje é dia de trabalho, ninguém mais está agendado ou em
-- atendimento hoje. Dia sem trabalho = Cadastros › Empresa (dias de trabalho) e feriados em que não se trabalha. Se marcarem
-- alguém depois, o mês volta a ficar em andamento. Não trava nada: fechar o mês continua sendo o botão da Cobrança.
create function priv.mes_terminou(p_empresa uuid, p_mes date, p_hoje date default null) returns boolean
language sql stable security definer set search_path = '' as $$
  with d as (
    select coalesce(p_hoje, priv.hoje()) as hoje, date_trunc('month', p_mes)::date as ini,
           (date_trunc('month', p_mes) + interval '1 month')::date as fim
  )
  select case when d.fim <= d.hoje then true
              when d.ini > d.hoje then false
              else not exists (select 1 from generate_series((d.hoje + 1)::timestamp, (d.fim - 1)::timestamp, interval '1 day') x
                               where priv.dia_sem_trabalho(p_empresa, x::date) is null)
                   and (priv.dia_sem_trabalho(p_empresa, d.hoje) is not null
                        or not exists (select 1 from public.atendimento a where a.empresa_id = p_empresa and a.data = d.hoje
                                         and a.situacao in ('agendado', 'em_andamento'))) end
  from d;
$$;
revoke execute on function priv.mes_terminou(uuid, date, date) from public, anon, authenticated;

create function public.mes_terminou(p_mes date) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return priv.mes_terminou(priv.empresa_id(), p_mes);
end $$;
revoke execute on function public.mes_terminou(date) from public, anon;
grant execute on function public.mes_terminou(date) to authenticated;

-- Daqui para baixo: os mesmos corpos de antes, trocando só a conta de "o mês terminou".
create or replace function public.retirada_saldo(p_mes date)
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
  v_terminou := priv.mes_terminou(v_empresa, v_ini);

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

create or replace function public.giro_empresa(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_atual   jsonb;
  v_ant     jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_atual := priv.giro_foto(v_empresa, v_ini);
  v_ant   := priv.giro_foto(v_empresa, (v_ini - interval '1 month')::date);
  return jsonb_build_object(
    'mes', v_ini,
    'mes_terminou', priv.mes_terminou(v_empresa, v_ini),
    'atual', v_atual,
    'anterior', v_ant,
    'variacao', ((v_atual ->> 'giro')::numeric - (v_ant ->> 'giro')::numeric));
end $$;

create or replace function public.giro_historico(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_de      date := date_trunc('month', p_de)::date;
  v_ate     date := date_trunc('month', p_ate)::date;
  v_mes     date;
  v_foto    jsonb;
  v_ant     jsonb;
  v_lista   jsonb := '[]'::jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_de is null or v_ate is null or v_de > v_ate then
    raise exception 'Diga o período do histórico' using errcode = '22023';
  end if;
  if v_de < (v_ate - interval '59 months')::date then
    raise exception 'O histórico do giro vai até 60 meses' using errcode = '22023';
  end if;
  v_ant := priv.giro_foto(v_empresa, (v_de - interval '1 month')::date);
  v_mes := v_de;
  while v_mes <= v_ate loop
    v_foto := priv.giro_foto(v_empresa, v_mes);
    v_lista := v_lista || jsonb_build_array(v_foto || jsonb_build_object(
      'mes_terminou', priv.mes_terminou(v_empresa, v_mes),
      'variacao', ((v_foto ->> 'giro')::numeric - (v_ant ->> 'giro')::numeric)));
    v_ant := v_foto;
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  return v_lista;
end $$;

create or replace function public.fechar_mes(p_mes date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_n       int;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if not priv.mes_terminou(v_empresa, v_ini) then
    raise exception 'O mês % ainda não terminou', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  -- ordem das travas: mês, depois faturas (a mesma dos recálculos adiados da 0044)
  perform pg_advisory_xact_lock(priv.chave_mes(v_empresa, v_ini));
  perform priv.travar_faturas();
  if priv.mes_fechado(v_empresa, v_ini) then
    raise exception 'O mês % já está fechado', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  select count(*) into v_n from public.atendimento a
  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao in ('agendado', 'em_andamento');
  if v_n > 0 then
    raise exception 'Não dá para fechar %: %. Finalize, cancele ou marque não atendido',
      to_char(v_ini, 'MM/YYYY'),
      case when v_n = 1 then '1 atendimento agendado ou em andamento' else v_n || ' atendimentos agendados ou em andamento' end
      using errcode = '22023';
  end if;
  select count(*) into v_n from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao = 'finalizado' and v.valor is null;
  if v_n > 0 then
    raise exception 'Não dá para fechar %: % sem preço. Preencha o valor antes de fechar', to_char(v_ini, 'MM/YYYY'),
      case when v_n = 1 then '1 serviço' else v_n || ' serviços' end using errcode = '22023';
  end if;
  perform public.gerar_faturas(v_ini);
  insert into public.mes_financeiro (empresa_id, mes, situacao, fechado_em, fechado_por)
  values (v_empresa, v_ini, 'fechado', now(), auth.uid())
  on conflict (empresa_id, mes) do update set situacao = 'fechado', fechado_em = now(), fechado_por = auth.uid();
end $$;

create or replace function public.relatorio_clientes_ritmo(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := priv.hoje();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_base    date;   -- primeiro mês com histórico
  v_pronto  date;   -- primeiro mês que já dá para comparar
  v_atual   boolean;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_atual := v_hoje >= v_ini and v_hoje < v_fim and not priv.mes_terminou(v_empresa, v_ini);

  select date_trunc('month', greatest(min(a.data), (select e.dados_reais_desde from public.empresa e where e.id = v_empresa)))::date
    into v_base
  from public.atendimento a
  where a.empresa_id = v_empresa and a.situacao = 'finalizado';
  v_pronto := (v_base + interval '2 months')::date;

  if v_pronto is null or v_ini < v_pronto or v_ini > v_hoje then
    return jsonb_build_object('mes', v_ini, 'atual', v_atual, 'pronto_em', v_pronto, 'menos', '[]'::jsonb, 'mais', '[]'::jsonb);
  end if;

  return (
    with visitas as (   -- um dia por cliente
      select distinct a.cliente_id, a.data, date_trunc('month', a.data)::date as mes
      from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_base and a.data < v_fim
    ),
    estreia as (
      select v.cliente_id, min(v.data) as primeira from visitas v group by v.cliente_id
    ),
    meses as (
      select m::date as mes
      from generate_series(greatest(v_base, (v_ini - interval '3 months')::date)::timestamp, (v_ini - interval '1 month')::timestamp, interval '1 month') m
    ),
    costume as (
      select e.cliente_id, avg((select count(*) from visitas v where v.cliente_id = e.cliente_id and v.mes = m.mes)) as media
      from estreia e
      join meses m on m.mes > date_trunc('month', e.primeira)::date
                   or (m.mes = date_trunc('month', e.primeira)::date and extract(day from e.primeira) <= 15)
      group by e.cliente_id
      having count(*) >= 2
    ),
    agora as (
      select x.cliente_id, count(distinct x.data)::int as n
      from (select v.cliente_id, v.data from visitas v where v.mes = v_ini
            union
            select a.cliente_id, a.data from public.atendimento a
            where v_atual and a.empresa_id = v_empresa and a.situacao in ('agendado', 'em_andamento')
              and a.data >= v_hoje and a.data < v_fim) x
      group by x.cliente_id
    ),
    comparado as (
      select c.id, c.nome, coalesce(g.n, 0) as n, round(k.media, 1) as media, coalesce(g.n, 0) - k.media as dif,
             exists (select 1 from public.recorrencia r
                     where r.cliente_id = c.id and r.vigencia_inicio < v_fim
                       and (r.vigencia_fim is null or r.vigencia_fim > greatest(v_hoje, v_ini))) as fixo
      from costume k
      join public.cliente c on c.id = k.cliente_id and c.ativo
      left join agora g on g.cliente_id = k.cliente_id
    )
    select jsonb_build_object(
      'mes', v_ini, 'atual', v_atual, 'pronto_em', v_pronto,
      'menos', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', x.id, 'nome', x.nome, 'n', x.n, 'media', x.media)
                                          order by x.dif, x.nome)
                         from comparado x
                         where x.dif <= -1 and x.dif <= -0.25 * (x.n - x.dif) and (x.fixo or not v_atual)), '[]'::jsonb),
      'mais', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', x.id, 'nome', x.nome, 'n', x.n, 'media', x.media)
                                         order by x.dif desc, x.nome)
                        from comparado x
                        where x.dif >= 1 and x.dif >= 0.6 * (x.n - x.dif)), '[]'::jsonb)
    )
  );
end $$;

create or replace function public.meta_mes_acompanhamento(p_mes date, p_hoje date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa   uuid := priv.empresa_id();
  v_ini       date := date_trunc('month', p_mes)::date;
  v_fim       date;
  v_hoje      date := coalesce(p_hoje, priv.hoje());
  v_dias      numeric;
  v_vans      int;
  v_cfg       public.meta_mes;
  v_custo_tot numeric := 0;
  v_dias_tot  numeric := 0;
  v_meses     int := 0;
  v_r         jsonb;
  m           record;
  v_sugerido  numeric;
  v_anterior  numeric;
  v_ret_soc   numeric;
  v_retirada  numeric;
  v_custo     numeric;
  v_calc      numeric;
  v_meta      numeric;
  v_meta_dia  numeric;
  v_meta_van  numeric;
  v_lista     jsonb;
  v_vans_lst  jsonb;
  v_acum      jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim  := (v_ini + interval '1 month')::date;
  -- mês sem mais expediente: conta como o mês inteiro passado (a projeção vira o faturado)
  if p_hoje is null and v_hoje < v_fim and priv.mes_terminou(v_empresa, v_ini) then
    v_hoje := v_fim;
  end if;
  v_dias := priv.dias_uteis(v_empresa, v_ini, v_fim);
  select count(*) into v_vans from public.van where empresa_id = v_empresa and ativa;
  select * into v_cfg from public.meta_mes where empresa_id = v_empresa and mes = v_ini;

  -- custo sugerido: meses fechados antes deste, até os 12 últimos
  for m in
    select mf.mes from public.mes_financeiro mf
    where mf.empresa_id = v_empresa and mf.situacao = 'fechado' and mf.mes < v_ini
    order by mf.mes desc limit 12
  loop
    v_r := public.resultado_mes(m.mes) -> 'total';
    v_custo_tot := v_custo_tot + (v_r ->> 'faturamento')::numeric - (v_r ->> 'resultado')::numeric + (v_r ->> 'receitas')::numeric;
    v_dias_tot  := v_dias_tot + priv.dias_uteis(v_empresa, m.mes, (m.mes + interval '1 month')::date);
    v_meses     := v_meses + 1;
  end loop;
  if v_dias_tot > 0 then
    v_sugerido := round(v_custo_tot / v_dias_tot, 2);
  end if;

  -- U50: sem mês fechado, o último custo digitado num mês anterior
  select mm.custo_dia_util into v_anterior from public.meta_mes mm
  where mm.empresa_id = v_empresa and mm.mes < v_ini and mm.custo_dia_util is not null
  order by mm.mes desc limit 1;
  -- U50: retirada vazia = soma da retirada padrão dos sócios ativos
  select sum(s.retirada_padrao) into v_ret_soc from public.socio s where s.empresa_id = v_empresa and s.ativo;
  v_retirada := coalesce(v_cfg.retirada_prevista, v_ret_soc);

  v_custo := coalesce(v_cfg.custo_dia_util, v_sugerido, v_anterior);
  if v_custo is not null then
    v_calc := round(v_custo * v_dias + coalesce(v_retirada, 0), 2);
  end if;
  v_meta := coalesce(v_cfg.meta_digitada, v_calc);
  if v_meta is not null and v_dias > 0 then
    v_meta_dia := round(v_meta / v_dias, 2);
    if v_vans > 0 then
      v_meta_van := round(v_meta / v_dias / v_vans, 2);
    end if;
  end if;

  with
  fat as (
    select a.data, a.van_id, sum(v.valor) as valor
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
    group by a.data, a.van_id
  ),
  vans as (
    select vn.id, vn.nome from public.van vn
    where vn.empresa_id = v_empresa and (vn.ativa or exists (select 1 from fat where fat.van_id = vn.id))
  ),
  dias0 as (
    select d::date as data, priv.fracao_util(v_empresa, d::date) as fr,
           (select string_agg(f.nome, ', ' order by f.nome) from public.feriado f
             where f.empresa_id = v_empresa and f.data = d::date and f.abrangencia <> 'municipal') as feriado
    from generate_series(v_ini, v_fim - 1, interval '1 day') d
  ),
  dias as (select dd.*, dd.fr > 0 as util from dias0 dd),
  cel as (
    select dd.data, dd.util, dd.fr, dd.feriado, vs.id as van_id, vs.nome, coalesce(fat.valor, 0) as faturado,
           case when dd.util and v_meta_van is not null then round(v_meta / v_dias / v_vans * dd.fr, 2) end as meta
    from dias dd cross join vans vs
    left join fat on fat.data = dd.data and fat.van_id = vs.id
  ),
  por_dia as (
    select c.data, c.util, c.fr, c.feriado, sum(c.faturado) as faturado,
           case when c.util and v_meta_dia is not null then round(v_meta / v_dias * c.fr, 2) end as meta,
           jsonb_agg(jsonb_build_object('van_id', c.van_id, 'faturado', c.faturado, 'meta', c.meta,
                                        'diferenca', c.faturado - coalesce(c.meta, 0)) order by c.nome, c.van_id) as vans
    from cel c group by c.data, c.util, c.fr, c.feriado
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'data', p.data, 'util', p.util, 'meio_expediente', p.fr = 0.5, 'feriado', p.feriado, 'faturado', p.faturado, 'meta', p.meta,
           'diferenca', p.faturado - coalesce(p.meta, 0), 'vans', p.vans) order by p.data), '[]'::jsonb),
         (select coalesce(jsonb_agg(jsonb_build_object('van_id', vs.id, 'nome', vs.nome) order by vs.nome, vs.id), '[]'::jsonb) from vans vs),
         jsonb_build_object(
           'faturado', coalesce(sum(p.faturado) filter (where p.data <= v_hoje), 0),
           'dias_uteis_ate_hoje', coalesce(sum(p.fr) filter (where p.data <= v_hoje), 0),
           'meta_ate_hoje', case when v_meta is not null and v_dias > 0
                              then round(v_meta / v_dias * coalesce(sum(p.fr) filter (where p.data <= v_hoje), 0), 2) end,
           'dias_uteis_passados', coalesce(sum(p.fr) filter (where p.data < v_hoje), 0),
           'projecao', case when coalesce(sum(p.fr) filter (where p.data < v_hoje), 0) > 0
                         then round(coalesce(sum(p.faturado) filter (where p.data < v_hoje), 0)
                                    / sum(p.fr) filter (where p.data < v_hoje) * v_dias, 2) end)
  into v_lista, v_vans_lst, v_acum
  from por_dia p;

  v_acum := v_acum || jsonb_build_object('diferenca',
    case when v_acum ->> 'meta_ate_hoje' is not null
         then (v_acum ->> 'faturado')::numeric - (v_acum ->> 'meta_ate_hoje')::numeric end);

  return jsonb_build_object(
    'mes', v_ini, 'dias_uteis', v_dias, 'vans_ativas', v_vans,
    'custo_sugerido', v_sugerido, 'meses_base', v_meses, 'custo_digitado', v_cfg.custo_dia_util,
    'custo_dia_util', v_custo, 'retirada_prevista', v_cfg.retirada_prevista,
    'custo_anterior', v_anterior,
    'custo_origem', case when v_cfg.custo_dia_util is not null then 'digitado' when v_sugerido is not null then 'media'
                         when v_anterior is not null then 'mes_anterior' end,
    'retirada_sugerida', v_ret_soc, 'retirada_usada', v_retirada,
    'retirada_origem', case when v_cfg.retirada_prevista is not null then 'digitada' when v_ret_soc is not null then 'socios' end,
    'meta_calculada', v_calc, 'meta_digitada', v_cfg.meta_digitada, 'meta', v_meta,
    'meta_dia', v_meta_dia, 'meta_van', v_meta_van,
    'vans', v_vans_lst, 'dias', v_lista, 'acumulado', v_acum);
end $$;
