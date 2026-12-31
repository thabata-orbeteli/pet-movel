-- Parceiro que deposita direto para o sócio (Tata 31/12): conta como entrada E como saída do sócio em todos os relatórios
-- de dinheiro (Painel, Entradas e saídas, Capital Pet), quando o administrador marca pago na fatura do cliente, no dia do
-- pagamento. Até lá o valor está no "A receber". O faturado já incluía esses clientes.
-- A conta do sócio (lançamento sozinho pelo relatório do parceiro) e os documentos do contador não mudam: no dinheiro, a
-- baixa entra no lugar desse lançamento, senão a saída contaria sem a entrada ou duas vezes.
create function priv.fatura_do_parceiro(p_fatura uuid, p_automatico boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fatura f
                 join public.cliente_parceiro cp on cp.cliente_id = f.cliente_id
                 join public.retirada_lancamento l on l.parceiro_id = cp.parceiro_id and (l.mes_parceiro is not null) = p_automatico
                  and l.data >= f.mes and l.data < (f.mes + interval '1 month')::date
                 where f.id = p_fatura)
$$;
comment on function priv.fatura_do_parceiro(uuid, boolean) is
  'Cliente de parceiro com depósito para o sócio no mês da fatura: vindo do relatório (automático) ou lançado à mão';
revoke execute on function priv.fatura_do_parceiro(uuid, boolean) from public, anon, authenticated;

-- depósito de parceiro lançado à mão na retirada: entra no mesmo valor da saída (e a baixa desses clientes não soma de novo)
create function priv.parceiro_para_socio(p_empresa uuid, p_mes date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.valor), 0) from public.retirada_lancamento l
  where l.empresa_id = p_empresa and l.parceiro_id is not null and l.mes_parceiro is null
    and l.data >= p_mes and l.data < (p_mes + interval '1 month')::date
$$;
revoke execute on function priv.parceiro_para_socio(uuid, date) from public, anon, authenticated;

-- o que foi dos sócios no mês, pela data do dinheiro
create function priv.retirada_no_dinheiro(p_empresa uuid, p_mes date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.valor from public.retirada_mes r where r.empresa_id = p_empresa and r.mes = p_mes), 0)
       - coalesce((select sum(l.valor) from public.retirada_lancamento l
                   where l.empresa_id = p_empresa and l.mes_parceiro is not null
                     and l.data >= p_mes and l.data < (p_mes + interval '1 month')::date), 0)
       + coalesce((select sum(p.valor) from public.pagamento p
                   where p.empresa_id = p_empresa and p.estornado_em is null
                     and p.data >= p_mes and p.data < (p_mes + interval '1 month')::date
                     and priv.fatura_do_parceiro(p.fatura_id, true)), 0)
$$;
revoke execute on function priv.retirada_no_dinheiro(uuid, date) from public, anon, authenticated;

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
      and not priv.fatura_do_parceiro(p.fatura_id, false)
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
    and not priv.fatura_do_parceiro(p.fatura_id, false);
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
  v_ret := priv.retirada_no_dinheiro(v_empresa, v_ini);
  return jsonb_build_object(
    'mes', v_ini, 'recebido', v_rec, 'parceiro_socio', v_parc, 'recebido_antes', v_antes,
    'primeiro_mes', coalesce(v_ini = (select date_trunc('month', e.dados_reais_desde)::date from public.empresa e where e.id = v_empresa), false), 'receitas_avulsas', v_rav, 'despesas', v_desp, 'gastos_caixa', v_gasto,
    'prestadores', v_prest, 'vales', v_vale, 'retirada', v_ret,
    'entradas', v_rec + v_parc + v_antes + v_rav, 'saidas', v_desp + v_gasto + v_prest + v_vale + v_ret,
    'saldo', v_rec + v_parc + v_antes + v_rav - v_desp - v_gasto - v_prest - v_vale - v_ret);
end $function$;

notify pgrst, 'reload schema';
