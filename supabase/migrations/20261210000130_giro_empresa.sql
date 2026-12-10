-- 0130 · Giro da empresa (U30; Relatórios → aba "Previsão"; requisitos Financeiro → "Meta, retirada e capital de giro")
-- Foto do fim do mês, só do administrador:
--   giro = saldo da conta (o Carlos digita no fechamento) + a receber dos clientes − a pagar.
-- A foto é calculada "como estava no último dia do mês", pelas datas de cada coisa (não fica congelada): o que foi
-- pago depois do fim do mês ainda conta como em aberto naquele mês; pagamento lançado depois com data antiga corrige
-- a foto antiga. Assim o Carlos pode digitar o saldo do extrato dias depois e a conta continua batendo.
-- - saldo_conta: saldo da conta no último dia do mês (um por mês; pode ser negativo; só pelas funções).
-- - A receber: por cliente, faturas até o mês (serviços + ajustes) − pagamentos com data até o fim do mês (estorno
--   feito depois do mês ainda contava). Cliente que pagou a mais (crédito) não abate de quem deve: o crédito entra no
--   a pagar. Atendimento finalizado até o mês sem fatura gerada é avisado (não entra: gere as faturas).
-- - A pagar:
--   . contas: despesas até o mês (pelo mês de referência) não pagas até o fim do mês (compras da fatura do cartão
--     ficam de fora: conta a fatura);
--   . fatura do cartão até o mês, não paga até o fim do mês;
--   . semanas de prestadores (das 9 semanas anteriores) que tocam o mês e não estavam pagas no fim do mês: o valor
--     congelado de quem já foi pago depois, ou o calculado agora; semana que atravessa a virada do mês conta só os dias
--     até o último dia (extra e ajuste ficam para o mês do sábado); semana negativa (vale maior) conta 0;
--   . multas das vans com data até o mês, não pagas até o fim do mês;
--   . crédito de clientes (pagaram a mais).
-- - giro_empresa(mes): a foto do mês e a do mês anterior e a variação ("a empresa cresceu / diminuiu R$ X"). Sem saldo
--   digitado, o giro fica nulo (mostra o resto e pede o saldo).
-- - definir_saldo_conta(mes, saldo): grava ou corrige (nulo apaga). Mês que ainda não começou: recusa.
-- PROVISÓRIA (D-154): ver docs/decisoes-pendentes.md.

create table public.saldo_conta (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  mes         date not null check (extract(day from mes) = 1),
  saldo       numeric(12,2) not null,
  digitado_por uuid references public.usuario(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, mes)
);
select priv.preparar_tabela('public.saldo_conta'::regclass);
select priv.politica_admin('public.saldo_conta'::regclass);
select priv.fk_empresa('public.saldo_conta'::regclass, 'digitado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.saldo_conta from authenticated, anon;

-- Prestadores: quanto estava em aberto no fim do mês [.., p_fim)
create function priv.giro_prestadores(p_empresa uuid, p_fim date) returns numeric
language plpgsql stable set search_path = '' as $$
declare
  v_semana date;
  v_total  numeric := 0;
  v_ult    date := priv.semana_de(p_fim - 1);
begin
  for v_semana in select generate_series(v_ult - 63, v_ult, interval '7 days')::date loop
    select v_total + coalesce(sum(greatest(
             case when v_semana + 5 < p_fim then (l.linha ->> 'total')::numeric
                  else coalesce((select sum(coalesce((d ->> 'diaria')::numeric, 0) + coalesce((d ->> 'valor_horas')::numeric, 0)
                                            + coalesce((d ->> 'comissoes')::numeric, 0) + coalesce((d ->> 'comissoes_g')::numeric, 0)
                                            - coalesce((d ->> 'vales')::numeric, 0))
                                 from jsonb_array_elements(coalesce(l.linha -> 'dias', '[]'::jsonb)) d
                                 where (d ->> 'data')::date < p_fim), 0) end, 0)), 0)
    into v_total
    from (
      select case when sp.pago_em is not null then sp.congelado
                  else priv.pessoa_semana(p_empresa, pe.prestador_id, v_semana) end as linha
      from (select prestador_id from priv.dias_semana(p_empresa, v_semana)
            union select s.prestador_id from public.semana_pagamento s where s.empresa_id = p_empresa and s.semana = v_semana) pe
      join public.prestador p on p.id = pe.prestador_id and p.empresa_id = p_empresa
      left join public.semana_pagamento sp on sp.empresa_id = p_empresa and sp.prestador_id = pe.prestador_id and sp.semana = v_semana
      where sp.pago_em is null or (sp.pago_em at time zone 'America/Sao_Paulo')::date >= p_fim
    ) l;
  end loop;
  return v_total;
end $$;

create function priv.giro_foto(p_empresa uuid, p_mes date) returns jsonb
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

  v_pagar := v_contas + v_cartao + v_prest + v_multas + v_cred;

  return jsonb_build_object(
    'mes', v_ini,
    'saldo_conta', v_saldo,
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'atendimentos_sem_fatura', v_sem_fat,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_rec - v_pagar end);
end $$;
revoke execute on function priv.giro_prestadores(uuid, date), priv.giro_foto(uuid, date) from public, anon, authenticated;

create function public.giro_empresa(p_mes date) returns jsonb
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
    'mes_terminou', (v_ini + interval '1 month')::date <= priv.hoje(),
    'atual', v_atual,
    'anterior', v_ant,
    'variacao', ((v_atual ->> 'giro')::numeric - (v_ant ->> 'giro')::numeric));
end $$;

create function public.definir_saldo_conta(p_mes date, p_saldo numeric) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if v_ini > date_trunc('month', priv.hoje())::date then
    raise exception 'Esse mês ainda não começou' using errcode = '22023';
  end if;
  if p_saldo is null then
    delete from public.saldo_conta where empresa_id = v_empresa and mes = v_ini;
  else
    insert into public.saldo_conta (empresa_id, mes, saldo, digitado_por)
    values (v_empresa, v_ini, round(p_saldo, 2), auth.uid())
    on conflict (empresa_id, mes) do update set saldo = excluded.saldo, digitado_por = excluded.digitado_por;
  end if;
  return public.giro_empresa(v_ini);
end $$;

-- fase de testes: o saldo digitado é lançamento (sai junto com os testes)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('saldo_conta', 'Saldo da conta no fim do mês', 58, true, true, $d$to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.saldo)$d$);

revoke execute on function public.giro_empresa(date), public.definir_saldo_conta(date, numeric) from public, anon;
grant execute on function public.giro_empresa(date), public.definir_saldo_conta(date, numeric) to authenticated;
