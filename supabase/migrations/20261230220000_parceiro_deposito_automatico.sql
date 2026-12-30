-- Retirada do sócio (Tata 30/12): o que o parceiro (ex.: Adriano) deposita direto para o sócio vem sozinho do relatório dele.
-- - parceiro.recebe_socio_id: em qual sócio o parceiro deposita (vazio = deposita na conta da empresa).
-- - Um lançamento por parceiro e mês (retirada_lancamento.mes_parceiro), no último dia do mês, com o total do relatório
--   "Clientes <parceiro>": serviços finalizados do mês + ajustes da fatura. Gatilhos mantêm o valor igual ao do relatório.
-- - Desconta junto com o direito do mês: não entra em "Para transferir agora" enquanto o mês corre.
-- - Vale do mês em que o saldo do sócio começa (saldo_desde) em diante; sem ele, de dezembro/2026.

alter table public.parceiro add column recebe_socio_id uuid references public.socio(id),
  add constraint parceiro_recebe_check check (recebe_socio_id is null or tipo = 'clientes');
select priv.fk_empresa('public.parceiro'::regclass, 'recebe_socio_id', 'public.socio'::regclass);
create index parceiro_recebe_socio_idx on public.parceiro (recebe_socio_id) where recebe_socio_id is not null;
comment on column public.parceiro.recebe_socio_id is 'Sócio que recebe na conta pessoal o que o parceiro cobra dos clientes; vazio = conta da empresa';

alter table public.retirada_lancamento add column mes_parceiro date,
  add constraint retirada_mes_parceiro_check check (mes_parceiro is null or
    (parceiro_id is not null and extract(day from mes_parceiro) = 1 and data >= mes_parceiro and data < mes_parceiro + interval '1 month'));
create unique index retirada_mes_parceiro_idx on public.retirada_lancamento (parceiro_id, mes_parceiro) where mes_parceiro is not null;
comment on column public.retirada_lancamento.mes_parceiro is 'Preenchido = valor vindo sozinho do relatório do parceiro nesse mês';

-- total do relatório do parceiro no mês (mesma conta da tela: finalizados, sem o "não feito", mais os ajustes da fatura)
create function priv.total_parceiro(p_parceiro uuid, p_mes date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(v.valor) from public.cliente_parceiro cp
                   join public.atendimento a on a.cliente_id = cp.cliente_id and a.situacao = 'finalizado'
                                            and a.data >= p_mes and a.data < (p_mes + interval '1 month')::date
                   join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                   join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                   where cp.parceiro_id = p_parceiro), 0)
       + coalesce((select sum(fa.valor) from public.cliente_parceiro cp
                   join public.fatura f on f.cliente_id = cp.cliente_id and f.mes = p_mes
                   join public.fatura_ajuste fa on fa.fatura_id = f.id
                   where cp.parceiro_id = p_parceiro), 0)
$$;
revoke execute on function priv.total_parceiro(uuid, date) from public, anon, authenticated;

-- deixa o lançamento do mês igual ao relatório
create function priv.sincronizar_parceiro(p_parceiro uuid, p_mes date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_mes   date := date_trunc('month', p_mes)::date;
  v_p     public.parceiro;
  v_l     public.retirada_lancamento;
  v_valor numeric := 0;
begin
  select * into v_p from public.parceiro where id = p_parceiro for no key update;
  if v_p.id is null then
    return;
  end if;
  select * into v_l from public.retirada_lancamento where parceiro_id = p_parceiro and mes_parceiro = v_mes;
  if v_p.recebe_socio_id is not null and v_mes >= coalesce((select s.saldo_desde from public.socio s where s.id = v_p.recebe_socio_id), date '2026-12-01') then
    v_valor := priv.total_parceiro(p_parceiro, v_mes);
  end if;
  if v_l.id is not null and v_l.valor = v_valor and v_l.socio_id = v_p.recebe_socio_id then
    return;
  end if;
  if v_l.id is not null then
    delete from public.retirada_lancamento where id = v_l.id;
  end if;
  if v_valor > 0 then
    insert into public.retirada_lancamento (empresa_id, socio_id, data, tipo, valor, parceiro_id, mes_parceiro)
    values (v_p.empresa_id, v_p.recebe_socio_id, (v_mes + interval '1 month')::date - 1, 'distribuicao', v_valor, p_parceiro, v_mes);
    perform priv.sincronizar_retirada(v_p.empresa_id, v_mes, v_p.recebe_socio_id);
  end if;
  if v_l.id is not null and (v_valor <= 0 or v_l.socio_id is distinct from v_p.recebe_socio_id) then
    perform priv.sincronizar_retirada(v_p.empresa_id, v_mes, v_l.socio_id);
  end if;
end $$;
revoke execute on function priv.sincronizar_parceiro(uuid, date) from public, anon, authenticated;

-- todos os meses do parceiro: os que têm atendimento ou fatura dos clientes dele e os já lançados
create function priv.sincronizar_parceiro_meses(p_parceiro uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m date;
begin
  for v_m in
    select date_trunc('month', a.data)::date from public.atendimento a
    where a.situacao = 'finalizado' and a.cliente_id in (select cp.cliente_id from public.cliente_parceiro cp where cp.parceiro_id = p_parceiro)
      and a.data >= coalesce((select s.saldo_desde from public.parceiro p join public.socio s on s.id = p.recebe_socio_id where p.id = p_parceiro), date '2026-12-01')
    union
    select f.mes from public.fatura f join public.fatura_ajuste fa on fa.fatura_id = f.id
    where f.cliente_id in (select cp.cliente_id from public.cliente_parceiro cp where cp.parceiro_id = p_parceiro)
    union
    select l.mes_parceiro from public.retirada_lancamento l where l.parceiro_id = p_parceiro and l.mes_parceiro is not null
    order by 1
  loop
    perform priv.sincronizar_parceiro(p_parceiro, v_m);
  end loop;
end $$;
revoke execute on function priv.sincronizar_parceiro_meses(uuid) from public, anon, authenticated;

-- gatilhos: só fazem algo para cliente de parceiro que deposita para sócio
create function priv.parceiro_do_cliente(p_cliente uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.cliente_parceiro cp join public.parceiro p on p.id = cp.parceiro_id
  where cp.cliente_id = p_cliente and p.recebe_socio_id is not null
$$;
revoke execute on function priv.parceiro_do_cliente(uuid) from public, anon, authenticated;

create function priv.tg_parceiro_relatorio() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_novo jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_velho jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_l    jsonb;
  v_cliente uuid;
  v_dia  date;
  v_p    uuid;
begin
  foreach v_l in array array[v_velho, v_novo] loop
    continue when v_l is null;
    v_cliente := null;
    if tg_table_name = 'atendimento' then
      v_cliente := (v_l ->> 'cliente_id')::uuid; v_dia := (v_l ->> 'data')::date;
    elsif tg_table_name = 'atendimento_item' then
      select a.cliente_id, a.data into v_cliente, v_dia from public.atendimento a where a.id = (v_l ->> 'atendimento_id')::uuid;
    elsif tg_table_name = 'atendimento_item_valor' then
      select a.cliente_id, a.data into v_cliente, v_dia from public.atendimento_item i join public.atendimento a on a.id = i.atendimento_id
      where i.id = (v_l ->> 'atendimento_item_id')::uuid;
    else
      select f.cliente_id, f.mes into v_cliente, v_dia from public.fatura f where f.id = (v_l ->> 'fatura_id')::uuid;
    end if;
    v_p := case when v_cliente is not null then priv.parceiro_do_cliente(v_cliente) end;
    if v_p is not null then
      perform priv.sincronizar_parceiro(v_p, v_dia);
    end if;
  end loop;
  return null;
end $$;
revoke execute on function priv.tg_parceiro_relatorio() from public, anon, authenticated;
create trigger parceiro_relatorio after insert or delete or update of situacao, data, cliente_id on public.atendimento
  for each row execute function priv.tg_parceiro_relatorio();
create trigger parceiro_relatorio after delete or update of feito on public.atendimento_item
  for each row execute function priv.tg_parceiro_relatorio();
create trigger parceiro_relatorio after insert or delete or update of valor on public.atendimento_item_valor
  for each row execute function priv.tg_parceiro_relatorio();
create trigger parceiro_relatorio after insert or delete or update of valor on public.fatura_ajuste
  for each row execute function priv.tg_parceiro_relatorio();

create function priv.tg_parceiro_clientes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    perform priv.sincronizar_parceiro_meses(old.parceiro_id);
  end if;
  if tg_op <> 'DELETE' then
    perform priv.sincronizar_parceiro_meses(new.parceiro_id);
  end if;
  return null;
end $$;
revoke execute on function priv.tg_parceiro_clientes() from public, anon, authenticated;
create trigger parceiro_relatorio after insert or update or delete on public.cliente_parceiro
  for each row execute function priv.tg_parceiro_clientes();

create function priv.tg_parceiro_recebe() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.sincronizar_parceiro_meses(new.id);
  return null;
end $$;
revoke execute on function priv.tg_parceiro_recebe() from public, anon, authenticated;
create trigger parceiro_relatorio after update of recebe_socio_id on public.parceiro
  for each row when (old.recebe_socio_id is distinct from new.recebe_socio_id) execute function priv.tg_parceiro_recebe();

-- o saldo passou a começar em outro mês: refaz os meses dos parceiros que depositam para ele
create function priv.tg_socio_saldo_desde() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.sincronizar_parceiro_meses(p.id) from public.parceiro p where p.recebe_socio_id = new.id;
  return null;
end $$;
revoke execute on function priv.tg_socio_saldo_desde() from public, anon, authenticated;
create trigger parceiro_relatorio after update of saldo_desde on public.socio
  for each row when (old.saldo_desde is distinct from new.saldo_desde) execute function priv.tg_socio_saldo_desde();

-- iguais às da etapa 2, com o lançamento automático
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
    select jsonb_agg(jsonb_build_object('id', lf.id, 'descricao', coalesce(nullif(btrim(lf.descricao), ''), fo.nome, cg.rotulo),
             'valor', lf.valor, 'vencimento', coalesce(lf.vencimento, lf.data), 'parcela', case when lf.parcela_total is not null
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

CREATE OR REPLACE FUNCTION public.lancar_retirada(p_socio uuid, p_data date, p_tipo text, p_valor numeric, p_observacao text DEFAULT NULL::text, p_partes jsonb DEFAULT NULL::jsonb, p_parceiro uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Diga a data da retirada' using errcode = '22023';
  end if;
  if p_tipo is null or p_tipo not in ('pro_labore', 'distribuicao') then
    raise exception 'Diga se é pró-labore ou distribuição de lucros' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 then
    raise exception 'Digite o valor da retirada' using errcode = '22023';
  end if;
  if not exists (select 1 from public.socio s where s.id = p_socio and s.empresa_id = v_empresa and s.ativo) then
    raise exception 'Sócio não encontrado ou inativo' using errcode = '22023';
  end if;
  if p_parceiro is not null then
    if p_tipo <> 'distribuicao' then
      raise exception 'O que o parceiro deposita não é pró-labore' using errcode = '22023';
    end if;
    if not exists (select 1 from public.parceiro pa where pa.id = p_parceiro and pa.empresa_id = v_empresa and pa.tipo = 'clientes') then
      raise exception 'Parceiro não encontrado' using errcode = '22023';
    end if;
    if exists (select 1 from public.parceiro pa where pa.id = p_parceiro and pa.recebe_socio_id is not null) then
      raise exception 'O valor deste parceiro já entra sozinho, pelo relatório dele' using errcode = '22023';
    end if;
  end if;
  insert into public.retirada_lancamento (empresa_id, socio_id, data, tipo, valor, observacao, parceiro_id)
  values (v_empresa, p_socio, p_data, p_tipo, round(p_valor, 2), nullif(btrim(coalesce(p_observacao, '')), ''), p_parceiro)
  returning id into v_id;
  if jsonb_array_length(coalesce(p_partes, '[]'::jsonb)) > 0 then
    perform public.dividir_retirada(v_id, p_partes);   -- já soma o mês
  else
    perform priv.sincronizar_retirada(v_empresa, p_data, p_socio);
  end if;
  return v_id;
end $function$;

create or replace function public.apagar_retirada(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.retirada_lancamento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform 1 from public.socio s where s.id = (select r.socio_id from public.retirada_lancamento r where r.id = p_id and r.empresa_id = v_empresa) for update;
  if exists (select 1 from public.retirada_lancamento where id = p_id and empresa_id = v_empresa and mes_parceiro is not null) then
    raise exception 'Este valor vem do relatório do parceiro: para tirar, mude em Equipe › Parceiros' using errcode = '22023';
  end if;
  delete from public.retirada_lancamento where id = p_id and empresa_id = v_empresa returning * into v_l;
  if v_l.id is null then
    raise exception 'Retirada não encontrada' using errcode = '22023';
  end if;
  if priv.reserva_do_socio(v_empresa, v_l.socio_id) < 0 then
    raise exception 'A reserva desta retirada já foi usada em pagamentos: desfaça os pagamentos antes de apagar' using errcode = '22023';
  end if;
  perform priv.sincronizar_retirada(v_empresa, v_l.data, v_l.socio_id);
end $$;

-- o Adriano já deposita para o sócio: liga nele (o único ativo da empresa ou, havendo mais, o Carlos)
update public.parceiro p set recebe_socio_id = (
  select s.id from public.socio s where s.empresa_id = p.empresa_id and s.ativo
    and (s.nome ilike 'carlos%' or (select count(*) from public.socio x where x.empresa_id = p.empresa_id and x.ativo) = 1)
  order by s.nome ilike 'carlos%' desc, s.created_at limit 1)
where p.tipo = 'clientes' and lower(btrim(p.nome)) = 'adriano';
