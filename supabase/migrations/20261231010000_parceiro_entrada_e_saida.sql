-- Parceiro que deposita direto para o sócio (Tata 31/12): conta como entrada E como saída do sócio em todos os relatórios
-- de dinheiro (Painel, Entradas e saídas, Capital Pet). Antes só a saída entrava. O faturado já incluía esses clientes.
-- A distinção continua só nos documentos do contador e na conta do sócio (nada muda ali).
-- - Baixa dada na fatura desses clientes não soma de novo: nos meses com o depósito lançado, vale o depósito.
-- - "A receber" do Painel sem esses clientes: quem recebe é o sócio.
create function priv.parceiro_para_socio(p_empresa uuid, p_mes date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.valor), 0) from public.retirada_lancamento l
  where l.empresa_id = p_empresa and l.parceiro_id is not null
    and l.data >= p_mes and l.data < (p_mes + interval '1 month')::date
$$;
revoke execute on function priv.parceiro_para_socio(uuid, date) from public, anon, authenticated;

create function priv.fatura_paga_ao_socio(p_fatura uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fatura f
                 join public.cliente_parceiro cp on cp.cliente_id = f.cliente_id
                 join public.retirada_lancamento l on l.parceiro_id = cp.parceiro_id
                  and l.data >= f.mes and l.data < (f.mes + interval '1 month')::date
                 where f.id = p_fatura)
$$;
revoke execute on function priv.fatura_paga_ao_socio(uuid) from public, anon, authenticated;

-- Recebido de antes do app (Tata 31/12): no primeiro mês (o de empresa.dados_reais_desde) entram pagamentos de serviços do mês
-- anterior, que o app não tem. Um valor só, lançado pelo administrador, para o saldo do mês chegar ao do banco. Conta só no
-- dinheiro (Painel, Entradas e saídas, Capital Pet): não é faturado, resultado, meta, nota nem fatura de cliente.
create table public.recebido_antes (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default priv.empresa_id() references public.empresa(id),
  mes        date not null check (extract(day from mes) = 1),
  valor      numeric(12,2) not null check (valor > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, mes)
);
comment on table public.recebido_antes is 'Dinheiro recebido no primeiro mês do app por serviços do mês anterior a ele';
select priv.preparar_tabela('public.recebido_antes'::regclass);
select priv.politica_admin('public.recebido_antes'::regclass);
revoke insert, update, delete, truncate on public.recebido_antes from authenticated, anon;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('recebido_antes', 'Recebido do mês anterior ao app', 58, true, true, $d$to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.valor)$d$);

create function priv.recebido_antes(p_empresa uuid, p_mes date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.valor from public.recebido_antes r where r.empresa_id = p_empresa and r.mes = p_mes), 0)
$$;
revoke execute on function priv.recebido_antes(uuid, date) from public, anon, authenticated;

-- nulo ou zero apaga
create function public.definir_recebido_antes(p_mes date, p_valor numeric) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is distinct from (select date_trunc('month', e.dados_reais_desde)::date from public.empresa e where e.id = v_empresa) then
    raise exception 'Só o primeiro mês do app tem esse lançamento' using errcode = '22023';
  end if;
  if p_valor < 0 then
    raise exception 'O valor não pode ser negativo' using errcode = '22023';
  end if;
  if coalesce(round(p_valor, 2), 0) = 0 then
    delete from public.recebido_antes where empresa_id = v_empresa and mes = v_ini;
  else
    insert into public.recebido_antes (empresa_id, mes, valor) values (v_empresa, v_ini, round(p_valor, 2))
    on conflict (empresa_id, mes) do update set valor = excluded.valor;
  end if;
end $$;
revoke execute on function public.definir_recebido_antes(date, numeric) from public, anon;
grant execute on function public.definir_recebido_antes(date, numeric) to authenticated;

-- iguais às anteriores, com o depósito do parceiro e o recebido de antes do app
CREATE OR REPLACE FUNCTION priv.movimento_ate(p_empresa uuid, p_ini date, p_ate date)
 RETURNS TABLE(tipo text, categoria text, valor numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with base as (
    select 'entrada' as tipo, 'Clientes' as categoria, p.valor
    from public.pagamento p
    where p.empresa_id = p_empresa and p.estornado_em is null and p.data >= p_ini and p.data < p_ate
      and not priv.fatura_paga_ao_socio(p.fatura_id)
    union all
    -- o mês inteiro, como a retirada do sócio (as duas pontas juntas)
    select 'entrada', 'Clientes de parceiro, direto para o sócio', x.valor
    from (select priv.parceiro_para_socio(p_empresa, p_ini) as valor) x where x.valor > 0
    union all
    select 'entrada', 'Recebido de antes do app', x.valor
    from (select priv.recebido_antes(p_empresa, p_ini) as valor) x where x.valor > 0
    union all
    select 'entrada', 'Outras receitas', l.valor
    from public.lancamento_financeiro l
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = p_ini and l.data < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), l.valor
    from public.lancamento_financeiro l
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.acerto is distinct from 'do_socio' and
      coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) >= p_ini
      and coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), m.valor
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = p_empresa and m.tipo = 'gasto' and c.data >= p_ini and c.data < p_ate
    union all
    select 'saida', 'Prestadores', round((s.congelado ->> 'total')::numeric, 2)
    from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= p_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < p_ate
    union all
    select 'saida', 'Prestadores', v.valor
    from public.vale v
    where v.empresa_id = p_empresa and v.apagado_em is null and v.data >= p_ini and v.data < p_ate
  )
  select b.tipo, b.categoria, sum(b.valor) from base b group by b.tipo, b.categoria
$function$;

CREATE OR REPLACE FUNCTION public.fluxo_caixa(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_rec     numeric; v_rav numeric; v_desp numeric; v_gasto numeric; v_prest numeric; v_vale numeric; v_ret numeric; v_parc numeric; v_antes numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  select coalesce(sum(p.valor), 0) into v_rec from public.pagamento p
  where p.empresa_id = v_empresa and p.estornado_em is null and p.data >= v_ini and p.data < v_fim
    and not priv.fatura_paga_ao_socio(p.fatura_id);
  v_parc := priv.parceiro_para_socio(v_empresa, v_ini);
  v_antes := priv.recebido_antes(v_empresa, v_ini);
  select coalesce(sum(l.valor), 0) into v_rav
  from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = v_ini;
  -- despesa paga no mês (conta a pagar ainda não paga fica fora)
  select coalesce(sum(l.valor), 0) into v_desp
  from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.acerto is distinct from 'do_socio'
    and coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) >= v_ini
    and coalesce(l.pago_em, (select rp.data from public.retirada_parte rp where rp.lancamento_id = l.id)) < v_fim;
  select coalesce(sum(m.valor), 0) into v_gasto from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
  where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim;
  select coalesce(sum(round((s.congelado ->> 'total')::numeric, 2)), 0) into v_prest from public.semana_pagamento s
  where s.empresa_id = v_empresa and s.pago_em is not null
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim;
  select coalesce(sum(v.valor), 0) into v_vale from public.vale v
  where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim;
  select coalesce(sum(r.valor), 0) into v_ret from public.retirada_mes r where r.empresa_id = v_empresa and r.mes = v_ini;
  return jsonb_build_object(
    'mes', v_ini, 'recebido', v_rec, 'parceiro_socio', v_parc, 'recebido_antes', v_antes,
    'primeiro_mes', coalesce(v_ini = (select date_trunc('month', e.dados_reais_desde)::date from public.empresa e where e.id = v_empresa), false), 'receitas_avulsas', v_rav, 'despesas', v_desp, 'gastos_caixa', v_gasto,
    'prestadores', v_prest, 'vales', v_vale, 'retirada', v_ret,
    'entradas', v_rec + v_parc + v_antes + v_rav, 'saidas', v_desp + v_gasto + v_prest + v_vale + v_ret,
    'saldo', v_rec + v_parc + v_antes + v_rav - v_desp - v_gasto - v_prest - v_vale - v_ret);
end $function$;

create or replace function public.painel_mes(p_hoje date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_ini     date := date_trunc('month', coalesce(p_hoje, priv.hoje()))::date;
  v_dia     int  := extract(day from coalesce(p_hoje, priv.hoje()))::int;
  v_mov     jsonb;
  v_cli     jsonb;
  v_receber jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  with meses as (
    -- mês atual (0) e os 3 anteriores, cada um até o mesmo dia (mês mais curto: até o último dia dele)
    select n, i.ini, least(i.ini + v_dia, (i.ini + interval '1 month')::date) as ate
    from generate_series(0, 3) n
    cross join lateral (select (v_ini - make_interval(months => n))::date as ini) i
  ),
  mov as (select m.n, x.* from meses m cross join lateral priv.movimento_ate(v_empresa, m.ini, m.ate) x),
  base as (select count(distinct n)::int as meses from mov where tipo = 'saida' and n > 0),
  cat as (
    select mov.categoria, coalesce(sum(mov.valor) filter (where n = 0), 0) as valor,
           round(sum(mov.valor) filter (where n > 0) / nullif((select meses from base), 0), 2) as media
    from mov where tipo = 'saida' group by mov.categoria
  )
  select jsonb_build_object(
    'entradas', (select coalesce(sum(valor), 0) from mov where tipo = 'entrada' and n = 0),
    'entradas_anterior', (select sum(valor) from mov where tipo = 'entrada' and n = 1),
    'saidas', (select coalesce(sum(valor), 0) from mov where tipo = 'saida' and n = 0),
    'saidas_anterior', (select sum(valor) from mov where tipo = 'saida' and n = 1),
    'meses_media', (select meses from base),
    'acima_da_media', coalesce((select jsonb_agg(jsonb_build_object('categoria', c.categoria, 'valor', c.valor, 'media', c.media)
                                                 order by c.valor - c.media desc, c.categoria)
                                from cat c where c.media > 0 and c.valor > c.media * 1.1), '[]'::jsonb))
  into v_mov;

  with fin as (
    select a.cliente_id, date_trunc('month', a.data)::date as mes, a.data
    from public.atendimento a
    where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data <= v_hoje
  ),
  por_mes as (
    select mes, count(distinct cliente_id)::int as n from fin
    where mes >= (v_ini - interval '3 months')::date and mes < v_ini group by mes
  )
  select jsonb_build_object(
    'atendidos', (select count(distinct cliente_id)::int from fin where mes = v_ini),
    -- sem nenhum atendimento antes deste mês não dá para saber quem é novo
    'novos', case when exists (select 1 from fin where mes < v_ini)
                  then (select count(*)::int from (select cliente_id from fin group by cliente_id having min(data) >= v_ini) x) end,
    'media', (select round(avg(n))::int from por_mes),
    'meses_media', (select count(*)::int from por_mes))
  into v_cli;

  with ult as (
    select distinct on (f.cliente_id) f.cliente_id, f.id from public.fatura f
    where f.empresa_id = v_empresa and f.mes <= v_ini and priv.parceiro_do_cliente(f.cliente_id) is null order by f.cliente_id, f.mes desc
  ),
  passada as (
    select distinct on (f.cliente_id) f.cliente_id, f.id from public.fatura f
    where f.empresa_id = v_empresa and f.mes < v_ini and priv.parceiro_do_cliente(f.cliente_id) is null order by f.cliente_id, f.mes desc
  )
  select jsonb_build_object(
    'total', (select sum(greatest(priv.em_aberto_fatura(u.id), 0)) from ult u),
    'atrasados', (select count(*)::int from passada p where priv.em_aberto_fatura(p.id) > 0))
  into v_receber;

  return jsonb_build_object('mes', v_ini, 'dia', v_dia, 'clientes', v_cli, 'a_receber', v_receber) || v_mov;
end $$;

notify pgrst, 'reload schema';
