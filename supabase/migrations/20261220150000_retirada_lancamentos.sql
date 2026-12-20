-- Retiradas dos sócios ao longo do mês (Tata 20/12).
-- O Carlos tira várias vezes no mês: cada retirada é lançada (data, tipo, valor) e depois confere com o extrato.
-- - retirada_lancamento: uma linha por retirada. Tipo 'pro_labore' (lançado pelo valor que cai na conta, o líquido)
--   ou 'distribuicao' (distribuição de lucros). Só admin.
-- - A soma do mês de cada sócio vira a retirada do mês (retirada_socio_mes: valor = soma, pró-labore = soma do tipo
--   pró-labore) e o total dos sócios vira retirada_mes. Capital Pet, recibo de distribuição, divisão pelas vans e
--   fluxo de caixa seguem lendo dessas tabelas, sem mudança. Sem lançamento no mês, a linha do mês sai.
-- - Saldo de cada sócio (retirada_saldo): direito do mês − retirado, acumulado.
--   Direito do mês = a retirada padrão enquanto o mês corre; depois que o mês termina, a sugestão pelo resultado
--   (a padrão, ou menos se o resultado não cobriu). O que passou do direito desconta do mês seguinte; o que sobrou
--   fica para ele. O saldo começa no primeiro mês com retirada do sócio no app.
-- - confirmar_retirada_socio (Peguei isso / Confirmar este valor) continua no banco, mas a tela passa a lançar.

create table public.retirada_lancamento (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  socio_id    uuid not null references public.socio(id),
  data        date not null,
  tipo        text not null check (tipo in ('pro_labore', 'distribuicao')),
  valor       numeric(12,2) not null check (valor > 0),
  observacao  text check (observacao is null or length(observacao) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index retirada_lancamento_socio_idx on public.retirada_lancamento (empresa_id, socio_id, data);
comment on table public.retirada_lancamento is 'Cada retirada de sócio no mês (pró-labore pelo valor que cai na conta, ou distribuição)';

select priv.preparar_tabela('public.retirada_lancamento'::regclass);
select priv.politica_admin('public.retirada_lancamento'::regclass);
select priv.fk_empresa('public.retirada_lancamento'::regclass, 'socio_id', 'public.socio'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('retirada_lancamento', 'Retirada de sócio (lançamento)', 57, true, false,
  $d$to_char(t.data, 'DD/MM/YYYY') || ' · ' || case t.tipo when 'pro_labore' then 'pró-labore' else 'distribuição' end
     || ' · ' || priv.mt_reais(t.valor)$d$);

-- ---------------------------------------------------------------- soma do mês → retirada_socio_mes / retirada_mes
create function priv.sincronizar_retirada(p_empresa uuid, p_mes date, p_socio uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ini  date := date_trunc('month', p_mes)::date;
  v_n    int;
  v_soma numeric;
  v_pl   numeric;
  v_sug  numeric;
begin
  select count(*), coalesce(sum(l.valor), 0), coalesce(sum(l.valor) filter (where l.tipo = 'pro_labore'), 0)
  into v_n, v_soma, v_pl
  from public.retirada_lancamento l
  where l.empresa_id = p_empresa and l.socio_id = p_socio
    and l.data >= v_ini and l.data < (v_ini + interval '1 month')::date;

  if v_n = 0 then
    delete from public.retirada_socio_mes where empresa_id = p_empresa and mes = v_ini and socio_id = p_socio;
  else
    select s.sugerida into v_sug
    from priv.retirada_socios(p_empresa, v_ini, (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric) s
    where s.socio_id = p_socio;
    insert into public.retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore, sugerida, confirmado_por, confirmado_em)
    values (p_empresa, v_ini, p_socio, v_soma, v_pl, v_sug, auth.uid(), now())
    on conflict (empresa_id, mes, socio_id) do update set
      valor = excluded.valor, pro_labore = excluded.pro_labore, sugerida = excluded.sugerida,
      confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  end if;

  if not exists (select 1 from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.mes = v_ini) then
    delete from public.retirada_mes where empresa_id = p_empresa and mes = v_ini;
  else
    insert into public.retirada_mes (empresa_id, mes, valor, pro_labore, sugerida, confirmado_por, confirmado_em)
    select p_empresa, v_ini, sum(r.valor), sum(r.pro_labore), sum(r.sugerida), auth.uid(), now()
    from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.mes = v_ini
    on conflict (empresa_id, mes) do update set
      valor = excluded.valor, pro_labore = excluded.pro_labore, sugerida = excluded.sugerida,
      confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  end if;
end $$;
revoke execute on function priv.sincronizar_retirada(uuid, date, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- lançar e apagar
create function public.lancar_retirada(p_socio uuid, p_data date, p_tipo text, p_valor numeric,
                                       p_observacao text default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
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
  insert into public.retirada_lancamento (empresa_id, socio_id, data, tipo, valor, observacao)
  values (v_empresa, p_socio, p_data, p_tipo, round(p_valor, 2), nullif(btrim(coalesce(p_observacao, '')), ''))
  returning id into v_id;
  perform priv.sincronizar_retirada(v_empresa, p_data, p_socio);
  return v_id;
end $$;
revoke execute on function public.lancar_retirada(uuid, date, text, numeric, text) from public, anon;
grant execute on function public.lancar_retirada(uuid, date, text, numeric, text) to authenticated;

create function public.apagar_retirada(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.retirada_lancamento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  delete from public.retirada_lancamento where id = p_id and empresa_id = v_empresa returning * into v_l;
  if v_l.id is null then
    raise exception 'Retirada não encontrada' using errcode = '22023';
  end if;
  perform priv.sincronizar_retirada(v_empresa, v_l.data, v_l.socio_id);
end $$;
revoke execute on function public.apagar_retirada(uuid) from public, anon;
grant execute on function public.apagar_retirada(uuid) to authenticated;

-- ---------------------------------------------------------------- saldo de cada sócio no mês
create function public.retirada_saldo(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_terminou boolean;
  v_saldo   jsonb := '{}'::jsonb;
  v_m       date;
  v_r       numeric;
  s         record;
  v_lista   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_terminou := v_fim <= priv.hoje();

  -- meses anteriores: direito pelo resultado − retirado, a partir do primeiro mês com retirada de cada sócio
  select min(r.mes) into v_m from public.retirada_socio_mes r where r.empresa_id = v_empresa and r.mes < v_ini;
  while v_m is not null and v_m < v_ini loop
    v_r := (public.resultado_mes(v_m) -> 'total' ->> 'resultado')::numeric;
    for s in
      select x.socio_id, coalesce(x.sugerida, 0) as direito, coalesce(rs.valor, 0) as retirado
      from priv.retirada_socios(v_empresa, v_m, v_r) x
      left join public.retirada_socio_mes rs on rs.empresa_id = v_empresa and rs.socio_id = x.socio_id and rs.mes = v_m
      where v_m >= (select min(r2.mes) from public.retirada_socio_mes r2
                    where r2.empresa_id = v_empresa and r2.socio_id = x.socio_id)
    loop
      v_saldo := jsonb_set(v_saldo, array[s.socio_id::text],
                           to_jsonb(coalesce((v_saldo ->> s.socio_id::text)::numeric, 0) + s.direito - s.retirado));
    end loop;
    v_m := (v_m + interval '1 month')::date;
  end loop;

  v_r := (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric;
  select coalesce(jsonb_agg(jsonb_build_object(
           'socio_id', x.socio_id, 'nome', x.nome, 'ativo', x.ativo,
           'retirada_padrao', x.retirada_padrao, 'sugerida', x.sugerida,
           'saldo_anterior', coalesce((v_saldo ->> x.socio_id::text)::numeric, 0),
           'direito', d.direito,
           'retirado', coalesce(l.retirado, 0), 'pro_labore', coalesce(l.pro_labore, 0),
           'distribuicao', coalesce(l.retirado, 0) - coalesce(l.pro_labore, 0),
           'pode_retirar', case when d.direito is not null then
             coalesce((v_saldo ->> x.socio_id::text)::numeric, 0) + d.direito - coalesce(l.retirado, 0) end,
           'lancamentos', coalesce(l.lista, '[]'::jsonb)) order by x.ordem), '[]'::jsonb)
  into v_lista
  from priv.retirada_socios(v_empresa, v_ini, v_r) x
  cross join lateral (select case when v_terminou then x.sugerida else x.retirada_padrao end as direito) d
  left join lateral (
    select sum(rl.valor) as retirado, sum(rl.valor) filter (where rl.tipo = 'pro_labore') as pro_labore,
           jsonb_agg(jsonb_build_object('id', rl.id, 'data', rl.data, 'tipo', rl.tipo, 'valor', rl.valor,
                                        'observacao', rl.observacao) order by rl.data, rl.created_at) as lista
    from public.retirada_lancamento rl
    where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.data >= v_ini and rl.data < v_fim
  ) l on true
  where x.ativo or l.retirado is not null;

  return jsonb_build_object('mes', v_ini, 'mes_terminou', v_terminou, 'socios', v_lista);
end $$;
revoke execute on function public.retirada_saldo(date) from public, anon;
grant execute on function public.retirada_saldo(date) to authenticated;
