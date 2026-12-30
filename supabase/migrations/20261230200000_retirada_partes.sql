-- Retirada do sócio, etapa 1 (Tata 30/12): o que é do sócio e o que é da empresa dentro do mesmo Pix.
-- - acerto (em lancamento_financeiro e conta_fixa), com o sócio em acerto_socio_id:
--   'socio_paga' = conta da empresa que o sócio paga na conta pessoal (ex.: financiamento no CPF dele): continua despesa.
--   'do_socio'   = a empresa paga, mas é do sócio (ex.: convênio): vai para o contador e para Contas a pagar, fica fora
--                  dos relatórios e desconta do que ele tem a receber no mês da conta.
-- - retirada_parte: contas da empresa pagas com uma retirada ('conta', com ou sem lançamento/semana ligada) e dinheiro
--   que fica com o sócio para os próximos pagamentos ('reserva'). Sem retirada = conta paga com a reserva.
-- - retirada_socio_mes / retirada_mes: valor = o custo do sócio no mês (retirado − contas da empresa + contas dele que a
--   empresa pagou), lido por Capital Pet, relatórios e divisão pelas vans; transferido = o que saiu para ele (recibo).
-- - socio.saldo_desde / saldo_inicial: primeiro mês da conta e o que ele tinha a receber (ou negativo, já tinha pego).
-- - retirada_extra: o que passou do direito e não desconta do mês seguinte.
-- Só o administrador; a van não lê nem chama nada disso.

alter table public.lancamento_financeiro
  add column acerto text check (acerto in ('socio_paga', 'do_socio')),
  add column acerto_socio_id uuid references public.socio(id),
  add constraint lancamento_acerto_socio_check check ((acerto is null) = (acerto_socio_id is null) and (acerto is null or tipo = 'despesa'));
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'acerto_socio_id', 'public.socio'::regclass);
create index lancamento_acerto_idx on public.lancamento_financeiro (empresa_id, acerto_socio_id, mes) where acerto is not null;

alter table public.conta_fixa
  add column acerto text check (acerto in ('socio_paga', 'do_socio')),
  add column acerto_socio_id uuid references public.socio(id),
  add constraint conta_fixa_acerto_socio_check check ((acerto is null) = (acerto_socio_id is null));
select priv.fk_empresa('public.conta_fixa'::regclass, 'acerto_socio_id', 'public.socio'::regclass);

alter table public.socio
  add column saldo_desde date check (extract(day from saldo_desde) = 1),
  add column saldo_inicial numeric(12,2) not null default 0;
comment on column public.socio.saldo_inicial is 'O que o sócio tinha a receber no começo de saldo_desde (negativo = já tinha pego a mais)';

alter table public.retirada_socio_mes add column transferido numeric(12,2) check (transferido >= 0);
alter table public.retirada_mes add column transferido numeric(12,2) check (transferido >= 0);

create table public.retirada_parte (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null default priv.empresa_id() references public.empresa(id),
  socio_id            uuid not null references public.socio(id),
  retirada_id         uuid references public.retirada_lancamento(id) on delete cascade,
  tipo                text not null check (tipo in ('conta', 'reserva')),
  data                date not null,
  lancamento_id       uuid references public.lancamento_financeiro(id),
  semana_pagamento_id uuid references public.semana_pagamento(id),
  descricao           text not null check (btrim(descricao) <> '' and length(descricao) <= 200),
  valor               numeric(12,2) not null check (valor > 0),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (lancamento_id is null or semana_pagamento_id is null),
  check (tipo = 'conta' or (retirada_id is not null and lancamento_id is null and semana_pagamento_id is null)),
  -- paga com a reserva: sempre uma conta que já está no sistema (senão a despesa não apareceria em lugar nenhum)
  check (retirada_id is not null or lancamento_id is not null or semana_pagamento_id is not null)
);
create unique index retirada_parte_lancamento_uq on public.retirada_parte (lancamento_id) where lancamento_id is not null;
create index retirada_parte_retirada_idx on public.retirada_parte (retirada_id);
create index retirada_parte_socio_idx on public.retirada_parte (empresa_id, socio_id, data);
create index retirada_parte_semana_idx on public.retirada_parte (semana_pagamento_id) where semana_pagamento_id is not null;
comment on table public.retirada_parte is 'Contas da empresa pagas com o dinheiro da retirada do sócio (ou com a reserva que ficou com ele)';
select priv.preparar_tabela('public.retirada_parte'::regclass);
select priv.politica_admin('public.retirada_parte'::regclass);
select priv.fk_empresa('public.retirada_parte'::regclass, 'socio_id', 'public.socio'::regclass);
select priv.fk_empresa('public.retirada_parte'::regclass, 'retirada_id', 'public.retirada_lancamento'::regclass);
select priv.fk_empresa('public.retirada_parte'::regclass, 'lancamento_id', 'public.lancamento_financeiro'::regclass);
select priv.fk_empresa('public.retirada_parte'::regclass, 'semana_pagamento_id', 'public.semana_pagamento'::regclass);
revoke insert, update, delete, truncate on public.retirada_parte from authenticated, anon;

create table public.retirada_extra (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default priv.empresa_id() references public.empresa(id),
  socio_id   uuid not null references public.socio(id),
  mes        date not null check (extract(day from mes) = 1),
  valor      numeric(12,2) not null check (valor > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, socio_id, mes)
);
comment on table public.retirada_extra is 'Quanto o sócio pegou além do direito no mês e não desconta do seguinte (sobra menos para a empresa)';
select priv.preparar_tabela('public.retirada_extra'::regclass);
select priv.politica_admin('public.retirada_extra'::regclass);
select priv.fk_empresa('public.retirada_extra'::regclass, 'socio_id', 'public.socio'::regclass);
revoke insert, update, delete, truncate on public.retirada_extra from authenticated, anon;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('retirada_parte', 'Conta da empresa na retirada', 56, true, false,
  $d$to_char(t.data, 'DD/MM/YYYY') || ' · ' || t.descricao || ' · ' || priv.mt_reais(t.valor)$d$),
('retirada_extra', 'Retirada extra do sócio', 56, true, false,
  $d$to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.valor)$d$);

-- ---------------------------------------------------------------- relatórios sem o que é do sócio; contas fixas e recibo
-- As mesmas funções, só com o filtro do acerto (e o recibo pelo valor transferido).
CREATE OR REPLACE FUNCTION priv.categorias_mes(p_empresa uuid, p_ini date, p_res jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with
  base as (
    select cg.rotulo as categoria, l.valor
    from public.lancamento_financeiro l join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = p_ini and l.acerto is distinct from 'do_socio'
    union all
    select cg.rotulo, mv.valor
    from public.movimento_caixa mv
    join public.caixa_van c on c.id = mv.caixa_van_id
    join public.categoria_gasto cg on cg.id = mv.categoria_gasto_id
    where mv.empresa_id = p_empresa and mv.tipo = 'gasto'
      and c.data >= p_ini and c.data < (p_ini + interval '1 month')::date
    union all
    select 'Prestadores', (p_res -> 'total' ->> 'prestadores')::numeric
    union all
    select 'Reservas', (p_res -> 'total' ->> 'reservas')::numeric
  ),
  soma as (select b.categoria, sum(b.valor) as valor from base b group by b.categoria having sum(b.valor) <> 0)
  select coalesce(jsonb_agg(jsonb_build_object('categoria', s.categoria, 'valor', s.valor)
                            order by s.valor desc, s.categoria), '[]'::jsonb)
  from soma s
$function$;

CREATE OR REPLACE FUNCTION priv.saidas_mes(p_empresa uuid, p_ini date, p_res jsonb)
 RETURNS TABLE(grupo text, categoria text, valor numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with base as (
    select case when cg.codigo = 'das' or cg.grupo = 'Impostos' or (cg.grupo is null and cg.nome = 'Impostos') then 'Impostos'
                when l.fatura_cartao_id is not null then 'Cartão'
                else 'Contas e boletos' end as grupo,
           coalesce(cg.rotulo, 'Sem categoria') as categoria, l.valor
    from public.lancamento_financeiro l
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = p_ini and l.acerto is distinct from 'do_socio'
    union all
    select 'Caixa das vans', coalesce(cg.rotulo, 'Sem categoria'), mv.valor
    from public.movimento_caixa mv
    join public.caixa_van c on c.id = mv.caixa_van_id
    left join public.categoria_gasto cg on cg.id = mv.categoria_gasto_id
    where mv.empresa_id = p_empresa and mv.tipo = 'gasto'
      and c.data >= p_ini and c.data < (p_ini + interval '1 month')::date
    union all
    select 'Prestadores', 'Diárias, horas, comissões e extras', coalesce((p_res -> 'total' ->> 'prestadores')::numeric, 0)
  )
  select b.grupo, b.categoria, sum(b.valor) from base b group by b.grupo, b.categoria
$function$;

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
    union all
    select 'entrada', 'Outras receitas', l.valor
    from public.lancamento_financeiro l
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = p_ini and l.data < p_ate
    union all
    select 'saida', coalesce(cg.rotulo, 'Sem categoria'), l.valor
    from public.lancamento_financeiro l
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.acerto is distinct from 'do_socio' and l.pago_em >= p_ini and l.pago_em < p_ate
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
  v_rec     numeric; v_rav numeric; v_desp numeric; v_gasto numeric; v_prest numeric; v_vale numeric; v_ret numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  select coalesce(sum(p.valor), 0) into v_rec from public.pagamento p
  where p.empresa_id = v_empresa and p.estornado_em is null and p.data >= v_ini and p.data < v_fim;
  select coalesce(sum(l.valor), 0) into v_rav
  from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'receita' and l.mes = v_ini;
  -- despesa paga no mês (conta a pagar ainda não paga fica fora)
  select coalesce(sum(l.valor), 0) into v_desp
  from public.lancamento_financeiro l
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.acerto is distinct from 'do_socio'
    and l.pago_em >= v_ini and l.pago_em < v_fim;
  select coalesce(sum(m.valor), 0) into v_gasto from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
  where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim;
  select coalesce(sum(round((s.congelado ->> 'total')::numeric, 2)), 0) into v_prest from public.semana_pagamento s
  where s.empresa_id = v_empresa and s.pago_em is not null
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim;
  select coalesce(sum(v.valor), 0) into v_vale from public.vale v
  where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim;
  select coalesce(sum(r.valor), 0) into v_ret from public.retirada_mes r where r.empresa_id = v_empresa and r.mes = v_ini;
  return jsonb_build_object(
    'mes', v_ini, 'recebido', v_rec, 'receitas_avulsas', v_rav, 'despesas', v_desp, 'gastos_caixa', v_gasto,
    'prestadores', v_prest, 'vales', v_vale, 'retirada', v_ret,
    'entradas', v_rec + v_rav, 'saidas', v_desp + v_gasto + v_prest + v_vale + v_ret,
    'saldo', v_rec + v_rav - v_desp - v_gasto - v_prest - v_vale - v_ret);
end $function$;

CREATE OR REPLACE FUNCTION public.previsao_indicadores(p_mes date, p_hoje date DEFAULT NULL::date, p_meses integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_m       date;
  v_res     jsonb;
  v_ind     jsonb;
  v_cats    jsonb;
  v_atual   jsonb;
  v_cats_at jsonb;
  v_hist    jsonb := '[]'::jsonb;
  v_media   jsonb;
  v_cat_med jsonb;
  v_n       int;
  v_total   numeric;
  v_categ   jsonb;
  v_forn    jsonb;
  v_dsem    jsonb;
  t         jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if p_meses is null or p_meses < 1 or p_meses > 36 then
    raise exception 'O histórico vai de 1 a 36 meses' using errcode = '22023';
  end if;

  for i in reverse (p_meses - 1)..0 loop
    v_m    := (v_ini - make_interval(months => i))::date;
    v_res  := public.resultado_mes(v_m);
    v_ind  := priv.ind_mes(v_empresa, v_m, v_hoje, v_res);
    v_cats := priv.categorias_mes(v_empresa, v_m, v_res);
    t      := v_ind -> 'total';
    v_hist := v_hist || jsonb_build_array(jsonb_build_object(
      'mes', v_m, 'faturamento', t -> 'faturamento', 'custo', t -> 'custo', 'resultado', t -> 'resultado',
      'retirada', (select rm.valor from public.retirada_mes rm where rm.empresa_id = v_empresa and rm.mes = v_m),
      'capital_pet', (select (t ->> 'resultado')::numeric - rm.valor from public.retirada_mes rm
                      where rm.empresa_id = v_empresa and rm.mes = v_m),
      'dias_trabalhados', t -> 'dias_trabalhados', 'procedimentos', t -> 'procedimentos',
      'ticket_medio', t -> 'ticket_medio', 'lucro_procedimento', t -> 'lucro_procedimento',
      'movimento', (t ->> 'faturamento')::numeric <> 0 or (t ->> 'custo')::numeric <> 0,
      'categorias', coalesce((select jsonb_object_agg(c ->> 'categoria', (c ->> 'valor')::numeric)
                              from jsonb_array_elements(v_cats) c), '{}'::jsonb)));
    if i = 0 then
      v_atual := v_ind;
      v_cats_at := v_cats;
    end if;
  end loop;

  -- média dos meses com movimento
  select count(*) into v_n from jsonb_array_elements(v_hist) h where (h ->> 'movimento')::boolean;
  if v_n > 0 then
    select jsonb_object_agg(k, (select round(avg((h ->> k)::numeric), case when k in ('dias_trabalhados') then 1 else 2 end)
                                from jsonb_array_elements(v_hist) h where (h ->> 'movimento')::boolean))
    into v_media
    from unnest(array['faturamento', 'custo', 'resultado', 'retirada', 'capital_pet', 'dias_trabalhados',
                      'procedimentos', 'ticket_medio', 'lucro_procedimento']) k;
    select coalesce(jsonb_object_agg(x.cat, round(x.soma / v_n, 2)), '{}'::jsonb) into v_cat_med
    from (select c.key as cat, sum((c.value #>> '{}')::numeric) as soma
          from jsonb_array_elements(v_hist) h, jsonb_each(h -> 'categorias') c
          where (h ->> 'movimento')::boolean group by c.key) x;
    v_media := v_media || jsonb_build_object('meses', v_n, 'categorias', v_cat_med);
  end if;

  -- categorias do mês: %, média e variação; categorias só de outros meses entram com 0 no mês
  select sum((c ->> 'valor')::numeric) into v_total from jsonb_array_elements(v_cats_at) c;
  select coalesce(jsonb_agg(jsonb_build_object(
           'categoria', x.cat, 'valor', x.valor,
           'percentual', case when v_total > 0 then round(x.valor / v_total * 100, 1) end,
           'media', x.media, 'variacao', case when x.media is not null then x.valor - x.media end)
           order by x.valor desc, x.cat), '[]'::jsonb)
  into v_categ
  from (
    select coalesce(a.cat, m.key) as cat, coalesce(a.valor, 0) as valor, (m.value #>> '{}')::numeric as media
    from (select c ->> 'categoria' as cat, (c ->> 'valor')::numeric as valor from jsonb_array_elements(v_cats_at) c) a
    full join jsonb_each(coalesce(v_cat_med, '{}'::jsonb)) m on m.key = a.cat
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('fornecedor', f.nome, 'valor', f.valor) order by f.valor desc, f.nome), '[]'::jsonb)
  into v_forn
  from (
    select fo.nome, sum(l.valor) as valor
    from public.lancamento_financeiro l join public.fornecedor fo on fo.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = v_ini and l.acerto is distinct from 'do_socio'
    group by fo.nome having sum(l.valor) <> 0
    order by sum(l.valor) desc, fo.nome limit 10
  ) f;

  with
  dia as (
    select a.data, sum(v.valor) as valor
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where a.empresa_id = v_empresa and a.situacao = 'finalizado'
      and a.data >= v_ini and a.data < (v_ini + interval '1 month')::date
    group by a.data
  ),
  ds as (select extract(isodow from d.data)::int as dow, count(*)::int as dias, sum(d.valor) as fat from dia d group by 1)
  select jsonb_agg(jsonb_build_object(
           'dia_semana', s.dow,
           'nome', (array['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'])[s.dow],
           'dias', coalesce(ds.dias, 0), 'faturamento', coalesce(ds.fat, 0),
           'media', case when ds.dias > 0 then round(ds.fat / ds.dias, 2) end) order by s.dow)
  into v_dsem
  from generate_series(1, 7) s(dow) left join ds on ds.dow = s.dow
  where s.dow < 7 or ds.dias > 0;

  return jsonb_build_object('mes', v_ini, 'indicadores', v_atual, 'dia_semana', v_dsem,
    'historico', jsonb_build_object('meses', v_hist, 'media', v_media),
    'categorias', v_categ, 'fornecedores', v_forn);
end $function$;

CREATE OR REPLACE FUNCTION public.previsao_proximo_mes(p_mes date DEFAULT NULL::date, p_hoje date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_ini     date := coalesce(date_trunc('month', p_mes)::date, (date_trunc('month', v_hoje) + interval '1 month')::date);
  v_fim     date := (v_ini + interval '1 month')::date;
  v_ult     int  := extract(day from (v_fim - 1))::int;
  v_meta    jsonb;
  v_fat     jsonb;
  v_contas  jsonb;
  v_total   numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  v_meta := public.meta_mes_acompanhamento(v_ini, v_hoje);

  with
  agenda as (
    select a.data, a.van_id, a.cliente_id, i.pet_id, i.servico_id
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao <> 'cancelado'
  ),
  proj as (
    select r.id as rec, r.cliente_id, d::date as dia, r.van_id, r.posicao
    from public.recorrencia r
    join public.cliente c on c.id = r.cliente_id and c.ativo
    cross join generate_series(greatest(v_ini, v_hoje), v_fim - 1, interval '1 day') d
    where r.empresa_id = v_empresa and public.recorrencia_cai_em(r, d::date)
      and not exists (select 1 from public.atendimento a
                      where a.cliente_id = r.cliente_id
                        and (a.data_projetada = d::date or (a.data = d::date and a.situacao <> 'cancelado')))
  ),
  criador as (
    select distinct on (cliente_id, dia) cliente_id, dia, van_id from proj order by cliente_id, dia, posicao, rec
  ),
  projetado as (
    select distinct cr.dia as data, cr.van_id, cr.cliente_id, ri.pet_id, ri.servico_id
    from criador cr
    join proj p on p.cliente_id = cr.cliente_id and p.dia = cr.dia
    join public.recorrencia_item ri on ri.recorrencia_id = p.rec
  ),
  itens as (
    select t.*, public.preco_vigente(t.pet_id, t.servico_id, t.data) as preco
    from (select *, false as projecao from agenda union all select *, true from projetado) t
  ),
  vans as (
    select vn.id, vn.nome from public.van vn
    where vn.empresa_id = v_empresa and (vn.ativa or exists (select 1 from itens where itens.van_id = vn.id))
  )
  select jsonb_build_object(
    'total', coalesce((select sum(preco) from itens), 0),
    'atendimentos', (select count(distinct (cliente_id, data)) from itens),
    'atendimentos_projetados', (select count(distinct (cliente_id, data)) from itens where projecao),
    'itens', (select count(*) from itens),
    'sem_preco', (select count(*) from itens where preco is null),
    'vans', (select coalesce(jsonb_agg(jsonb_build_object(
               'van_id', vs.id, 'nome', vs.nome,
               'faturamento', coalesce((select sum(preco) from itens where itens.van_id = vs.id), 0),
               'atendimentos', (select count(distinct (cliente_id, data)) from itens where itens.van_id = vs.id))
             order by vs.nome, vs.id), '[]'::jsonb) from vans vs))
  into v_fat;

  with contas as (
    select 'despesa' as origem, l.vencimento, l.descricao, cg.rotulo as categoria, f.nome as fornecedor, l.valor,
           false as previsto
    from public.lancamento_financeiro l
    join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fornecedor f on f.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.acerto is distinct from 'do_socio' and l.pago_em is null
      and l.fatura_cartao_id is null and l.vencimento >= v_ini and l.vencimento < v_fim
    union all
    select 'fatura', fc.vencimento, 'Fatura do cartão ' || to_char(fc.mes, 'MM/YYYY'), 'Cartão', null, fc.total, false
    from public.fatura_cartao fc
    where fc.empresa_id = v_empresa and fc.apagado_em is null and fc.pago_em is null
      and fc.vencimento >= v_ini and fc.vencimento < v_fim
    union all
    select 'conta_fixa', v_ini + (least(cf.dia_vencimento, v_ult) - 1), cf.descricao, cg.rotulo, f.nome, cf.valor, true
    from public.conta_fixa cf
    join public.categoria_gasto cg on cg.id = cf.categoria_id
    left join public.fornecedor f on f.id = cf.fornecedor_id
    where cf.empresa_id = v_empresa and cf.ativa and cf.acerto is distinct from 'do_socio' and cg.uso <> 'van' and cg.codigo is distinct from 'das'
      and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
      and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.conta_fixa_mes = v_ini)
      and (cf.created_at at time zone 'America/Sao_Paulo')::date <= v_ini + (least(cf.dia_vencimento, v_ult) - 1)
      and (cf.comeca_em is null or cf.comeca_em <= v_ini)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'origem', origem, 'vencimento', vencimento, 'descricao', descricao, 'categoria', categoria,
           'fornecedor', fornecedor, 'valor', valor, 'previsto', previsto) order by vencimento, descricao), '[]'::jsonb),
         coalesce(sum(valor), 0)
  into v_contas, v_total
  from contas;

  return jsonb_build_object(
    'mes', v_ini,
    'dias_uteis', v_meta -> 'dias_uteis',
    'meta', v_meta -> 'meta',
    'meta_digitada', v_meta -> 'meta_digitada',
    'faturamento', v_fat,
    'diferenca_meta', case when v_meta ->> 'meta' is not null
                           then (v_fat ->> 'total')::numeric - (v_meta ->> 'meta')::numeric end,
    'contas', v_contas,
    'contas_total', v_total,
    'saldo', (v_fat ->> 'total')::numeric - v_total);
end $function$;

CREATE OR REPLACE FUNCTION public.resultado_mes(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_vans    jsonb;
  v_total   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  if v_ini <= date_trunc('month', priv.hoje())::date and exists (select 1 from public.reserva where empresa_id = v_empresa and ativa) then
    perform public.garantir_reservas(v_ini);
  end if;

  with
  fat as (select f.van_id, f.valor from priv.faturamento_van(v_empresa, v_ini) f),
  vis as (select v.van_id, v.visitas, v.atendimentos from priv.visitas_van(v_empresa, v_ini) v),
  ganho as (select p.van_id, p.valor from priv.ganho_van(v_empresa, v_ini) p),
  lanc as (
    select r.van_id,
           sum(r.valor) filter (where l.tipo = 'despesa' and not coalesce(cg.codigo = 'das', false) and l.divisao in ('uma', 'por_van')) as desp_van,
           sum(r.valor) filter (where l.tipo = 'despesa' and not coalesce(cg.codigo = 'das', false) and l.divisao in ('todas', 'duas')) as rateio,
           sum(r.valor) filter (where l.tipo = 'despesa' and cg.codigo = 'das') as das,
           sum(r.valor) filter (where l.tipo = 'receita') as receitas
    from public.lancamento_financeiro l
    join public.lancamento_rateio r on r.lancamento_id = l.id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.mes = v_ini and l.acerto is distinct from 'do_socio'
    group by r.van_id
  ),
  gasto as (
    select c.van_id, sum(mv.valor) as valor
    from public.movimento_caixa mv join public.caixa_van c on c.id = mv.caixa_van_id
    where mv.empresa_id = v_empresa and mv.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
    group by c.van_id
  ),
  res as (
    select (v.key)::uuid as van_id, sum((v.value #>> '{}')::numeric) as valor
    from public.reserva_movimento rm, jsonb_each(rm.vans) v
    where rm.empresa_id = v_empresa and rm.tipo = 'guardado' and rm.mes = v_ini
    group by (v.key)::uuid
  ),
  linhas as (
    select vn.id as van_id, vn.nome, vn.ativa,
           coalesce(vis.visitas, 0) as visitas, coalesce(vis.atendimentos, 0) as atendimentos,
           coalesce(fat.valor, 0) as faturamento,
           coalesce(lanc.desp_van, 0) as lancamentos_van, coalesce(gasto.valor, 0) as gastos_caixa,
           coalesce(ganho.valor, 0) as prestadores,
           coalesce(lanc.rateio, 0) as rateio, coalesce(lanc.das, 0) as das,
           coalesce(res.valor, 0) as reservas, coalesce(lanc.receitas, 0) as receitas
    from public.van vn
    left join fat on fat.van_id = vn.id left join vis on vis.van_id = vn.id
    left join ganho on ganho.van_id = vn.id
    left join lanc on lanc.van_id = vn.id left join gasto on gasto.van_id = vn.id
    left join res on res.van_id = vn.id
    where vn.empresa_id = v_empresa
  ),
  calc as (
    select l.*, l.lancamentos_van + l.gastos_caixa as despesas_van,
           l.faturamento - (l.lancamentos_van + l.gastos_caixa) - l.prestadores as margem
    from linhas l
    where l.ativa or l.visitas <> 0 or l.faturamento <> 0 or l.lancamentos_van <> 0 or l.gastos_caixa <> 0
       or l.prestadores <> 0 or l.rateio <> 0 or l.das <> 0 or l.reservas <> 0 or l.receitas <> 0
  ),
  fim as (select c.*, c.margem + c.receitas - c.rateio - c.das - c.reservas as resultado from calc c)
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'van_id', f.van_id, 'nome', f.nome, 'ativa', f.ativa, 'visitas', f.visitas, 'atendimentos', f.atendimentos,
      'faturamento', f.faturamento, 'despesas_van', f.despesas_van, 'lancamentos_van', f.lancamentos_van,
      'gastos_caixa', f.gastos_caixa, 'prestadores', f.prestadores, 'margem', f.margem, 'rateio', f.rateio, 'das', f.das, 'reservas', f.reservas,
      'receitas', f.receitas, 'resultado', f.resultado) order by f.nome, f.van_id), '[]'::jsonb),
    jsonb_build_object(
      'visitas', coalesce(sum(f.visitas), 0), 'atendimentos', coalesce(sum(f.atendimentos), 0),
      'faturamento', coalesce(sum(f.faturamento), 0), 'despesas_van', coalesce(sum(f.despesas_van), 0),
      'lancamentos_van', coalesce(sum(f.lancamentos_van), 0), 'gastos_caixa', coalesce(sum(f.gastos_caixa), 0),
      'prestadores', coalesce(sum(f.prestadores), 0), 'margem', coalesce(sum(f.margem), 0), 'rateio', coalesce(sum(f.rateio), 0),
      'das', coalesce(sum(f.das), 0), 'reservas', coalesce(sum(f.reservas), 0),
      'receitas', coalesce(sum(f.receitas), 0), 'resultado', coalesce(sum(f.resultado), 0))
  into v_vans, v_total
  from fim f;

  return jsonb_build_object('mes', v_ini, 'fechado', priv.mes_fechado(v_empresa, v_ini), 'vans', v_vans, 'total', v_total);
end $function$;

CREATE OR REPLACE FUNCTION public.retirada_mes_resumo(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_ret     public.retirada_mes;
  v_res     jsonb;
  v_result  numeric;
  v_vans    jsonb;
  v_socios  jsonb;
  v_padrao  numeric;
  v_pl      numeric;
  v_pend    int;
  v_acum    numeric := 0;
  v_meses   int := 0;
  m         record;
  r         jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  select * into v_ret from public.retirada_mes where empresa_id = v_empresa and mes = v_ini;
  v_res    := public.resultado_mes(v_ini);
  v_result := (v_res -> 'total' ->> 'resultado')::numeric;

  select coalesce(jsonb_agg(jsonb_build_object(
           'socio_id', s.socio_id, 'nome', s.nome, 'cpf', s.cpf, 'ativo', s.ativo,
           'pro_labore_padrao', s.pro_labore, 'retirada_padrao', s.retirada_padrao, 'sugerida', s.sugerida,
           'confirmada', case when rs.id is not null then jsonb_build_object(
             'valor', rs.valor, 'pro_labore', rs.pro_labore, 'distribuicao', coalesce(rs.transferido, rs.valor) - rs.pro_labore,
             'sugerida', rs.sugerida, 'confirmado_em', rs.confirmado_em) end) order by s.ordem), '[]'::jsonb),
         sum(s.retirada_padrao) filter (where s.ativo), sum(s.pro_labore) filter (where s.ativo),
         count(*) filter (where s.ativo and rs.id is null)
  into v_socios, v_padrao, v_pl, v_pend
  from priv.retirada_socios(v_empresa, v_ini, v_result) s
  left join public.retirada_socio_mes rs on rs.socio_id = s.socio_id and rs.mes = v_ini;

  -- por van: proporcional ao resultado positivo de cada van (D-150; igual a 0127)
  with l as (
    select (x ->> 'van_id')::uuid as van_id, x ->> 'nome' as nome, (x ->> 'ativa')::boolean as ativa,
           (x ->> 'resultado')::numeric as resultado, ord
    from jsonb_array_elements(v_res -> 'vans') with ordinality as t(x, ord)
  ),
  pos as (select coalesce(sum(greatest(l.resultado, 0)), 0) as soma, count(*) filter (where l.ativa) as ativas from l),
  pe as (
    select l.*, case when pos.soma > 0 then greatest(l.resultado, 0) / pos.soma
                     when l.ativa and pos.ativas > 0 then 1.0 / pos.ativas else 0 end as peso
    from l, pos
  ),
  a as (
    select pe.*, round(v_ret.valor * pe.peso, 2) as bruto,
           max(pe.ord) filter (where pe.peso > 0) over () as ultima
    from pe
  ),
  p as (
    select a.*, case when v_ret.id is null then null
                     when a.ord = a.ultima then v_ret.valor - coalesce(sum(a.bruto) filter (where a.ord <> a.ultima) over (), 0)
                     else a.bruto end as parte
    from a
  )
  select coalesce(jsonb_agg(jsonb_build_object('van_id', p.van_id, 'nome', p.nome, 'ativa', p.ativa,
           'resultado', p.resultado, 'retirada', p.parte, 'sobra', p.resultado - p.parte) order by p.ord), '[]'::jsonb)
  into v_vans from p;

  for m in select rm.mes, rm.valor from public.retirada_mes rm
           where rm.empresa_id = v_empresa and rm.mes <= v_ini order by rm.mes loop
    if m.mes = v_ini then
      r := v_res;
    else
      r := public.resultado_mes(m.mes);
    end if;
    v_acum  := v_acum + (r -> 'total' ->> 'resultado')::numeric - m.valor;
    v_meses := v_meses + 1;
  end loop;

  return jsonb_build_object(
    'mes', v_ini, 'fechado', v_res -> 'fechado',
    'retirada_padrao', v_padrao, 'pro_labore_padrao', v_pl,
    'resultado', v_result, 'sugerida', priv.retirada_sugerida(v_padrao, v_result),
    'socios', v_socios, 'socios_pendentes', v_pend,
    'confirmada', case when v_ret.id is not null then jsonb_build_object(
      'valor', v_ret.valor, 'pro_labore', v_ret.pro_labore, 'distribuicao', coalesce(v_ret.transferido, v_ret.valor) - v_ret.pro_labore,
      'sugerida', v_ret.sugerida, 'confirmado_em', v_ret.confirmado_em) end,
    'capital_pet', case when v_ret.id is not null then v_result - v_ret.valor end,
    'capital_acumulado', case when v_meses > 0 then v_acum end, 'meses_confirmados', v_meses,
    'vans', v_vans);
end $function$;

CREATE OR REPLACE FUNCTION public.gerar_recibo_distribuicao(p_mes date, p_socio uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_e       public.empresa;
  v_s       public.socio;
  v_dist    numeric;
  v_ant     public.recibo_distribuicao;
  v_rec     public.recibo_distribuicao;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  -- trava a empresa: dois recibos ao mesmo tempo não pegam o mesmo número
  select * into v_e from public.empresa where id = v_empresa for update;
  select * into v_s from public.socio where id = p_socio and empresa_id = v_empresa;
  if v_s.id is null then
    raise exception 'Sócio não encontrado' using errcode = '22023';
  end if;
  select coalesce(r.transferido, r.valor) - r.pro_labore into v_dist
  from public.retirada_socio_mes r
  where r.empresa_id = v_empresa and r.socio_id = p_socio and r.mes = v_ini;
  if v_dist is null then
    raise exception 'Confirme a retirada de % em %/% antes do recibo', v_s.nome,
      to_char(v_ini, 'MM'), to_char(v_ini, 'YYYY') using errcode = '22023';
  end if;
  if v_dist <= 0 then
    raise exception '% não teve distribuição de lucros em %/% (só pró-labore)', v_s.nome,
      to_char(v_ini, 'MM'), to_char(v_ini, 'YYYY') using errcode = '22023';
  end if;

  select * into v_ant from public.recibo_distribuicao
  where empresa_id = v_empresa and socio_id = p_socio and mes = v_ini
  order by numero desc limit 1;

  if v_ant.id is not null and v_ant.valor = v_dist then
    v_rec := v_ant;
    v_ant := null;
  else
    if not exists (select 1 from public.recibo_distribuicao where empresa_id = v_empresa)
       and v_e.recibo_numero_inicial is null then
      raise exception 'Digite o número do primeiro recibo em Configurações › Empresa (continua a numeração de papel)'
        using errcode = '22023';
    end if;
    insert into public.recibo_distribuicao (empresa_id, socio_id, mes, numero, valor, emitido_por)
    values (v_empresa, p_socio, v_ini,
            coalesce((select max(numero) + 1 from public.recibo_distribuicao where empresa_id = v_empresa),
                     v_e.recibo_numero_inicial),
            v_dist, auth.uid())
    returning * into v_rec;
  end if;

  return jsonb_build_object(
    'numero', v_rec.numero,
    'valor', v_rec.valor,
    'mes', v_rec.mes,
    'socio', jsonb_build_object('nome', v_s.nome, 'cpf', v_s.cpf),
    'empresa', jsonb_build_object('nome', v_e.nome, 'razao_social', v_e.razao_social, 'cnpj', v_e.cnpj,
                                  'endereco', v_e.endereco, 'cidade', v_e.cidade_recibo),
    'anterior', case when v_ant.id is null then null
                     else jsonb_build_object('numero', v_ant.numero, 'valor', v_ant.valor) end);
end $function$;

CREATE OR REPLACE FUNCTION priv.gerar_contas_fixas(p_empresa uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_mes   date;
  v_ult   int;
  r       public.conta_fixa;
  v_venc  date;
  v_vans  uuid[];
  v_id    uuid;
  v_n     integer := 0;
begin
  foreach v_mes in array array[v_atual, (v_atual + interval '1 month')::date] loop
    v_ult := extract(day from (v_mes + interval '1 month - 1 day'))::int;
    for r in
      select cf.* from public.conta_fixa cf
      join public.categoria_gasto c on c.id = cf.categoria_id
      where cf.ativa and (p_empresa is null or cf.empresa_id = p_empresa)
        -- categoria que virou só da van ou DAS: não gera (o erro derrubaria a rodada de todas as contas)
        and c.uso <> 'van' and c.codigo is distinct from 'das'
        -- van escolhida desativada: não gera (o Carlos ajusta a conta fixa)
        and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
        and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.conta_fixa_mes = v_mes)
        -- U55: "começa em" escolhido no cadastro; antes dele não gera
        and (cf.comeca_em is null or cf.comeca_em <= v_mes)
        and not exists (select 1 from public.mes_financeiro m
                        where m.empresa_id = cf.empresa_id and m.mes = v_mes and m.situacao = 'fechado')
        -- já lançada à mão neste mês (sem ser pela conta fixa): não duplica
        and not exists (
          select 1 from public.lancamento_financeiro l
          where l.empresa_id = cf.empresa_id and l.tipo = 'despesa' and l.apagado_em is null
            and l.conta_fixa_id is null and l.fatura_cartao_id is null
            and coalesce(l.vencimento, l.data) >= v_mes and coalesce(l.vencimento, l.data) < v_mes + interval '1 month'
            and case when cf.fornecedor_id is not null then l.fornecedor_id = cf.fornecedor_id
                     else l.categoria_id = cf.categoria_id
                          and lower(btrim(coalesce(l.descricao, ''))) = lower(btrim(cf.descricao)) end)
    loop
      v_venc := v_mes + (least(r.dia_vencimento, v_ult) - 1);
      -- cadastrada depois do vencimento deste mês: começa no mês seguinte
      continue when (r.created_at at time zone 'America/Sao_Paulo')::date > v_venc;
      v_vans := case r.divisao
        when 'todas' then (select array_agg(vn.id) from public.van vn where vn.empresa_id = r.empresa_id and vn.ativa)
        when 'uma' then array[r.van1_id]
        else array[r.van1_id, r.van2_id] end;
      continue when v_vans is null;
      v_id := null;
      insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo,
                                                vencimento, fornecedor_id, conta_fixa_id, conta_fixa_mes,
                                                acerto, acerto_socio_id)
      values (r.empresa_id, v_venc, v_mes, r.categoria_id, r.descricao, r.valor, r.divisao, 'despesa',
              v_venc, r.fornecedor_id, r.id, v_mes, r.acerto, r.acerto_socio_id)
      on conflict do nothing
      returning id into v_id;
      continue when v_id is null;
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      select r.empresa_id, v_id, d.van_id, d.valor from priv.dividir_igual(r.valor, v_vans) d;
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end $function$;

CREATE OR REPLACE FUNCTION priv.conta_fixa_atualiza_proximas()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_atual date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  l       public.lancamento_financeiro;
  v_ult   int;
  v_venc  date;
  v_vans  uuid[];
begin
  for l in
    select * from public.lancamento_financeiro x
    where x.conta_fixa_id = new.id and x.conta_fixa_mes > v_atual and x.pago_em is null and x.apagado_em is null
      and not priv.mes_fechado(x.empresa_id, x.mes)
    for update
  loop
    if not new.ativa or (new.comeca_em is not null and new.comeca_em > l.conta_fixa_mes) then
      -- desativada (ou "começa em" mais para frente): a conta que ainda não chegou sai de Contas a pagar.
      -- Solta da conta fixa para, se for reativada, a geração poder criar de novo.
      continue when auth.uid() is null;
      update public.lancamento_financeiro
      set apagado_em = now(), apagado_por = auth.uid(), conta_fixa_id = null,
          motivo_apagado = case when new.ativa then 'Conta fixa começa depois' else 'Conta fixa desativada' end
      where id = l.id;
      continue;
    end if;
    v_ult  := extract(day from (l.conta_fixa_mes + interval '1 month - 1 day'))::int;
    v_venc := l.conta_fixa_mes + (least(new.dia_vencimento, v_ult) - 1);
    update public.lancamento_financeiro
    set descricao = new.descricao, categoria_id = new.categoria_id, fornecedor_id = new.fornecedor_id,
        valor = new.valor, divisao = new.divisao, vencimento = v_venc, data = v_venc,
        acerto = new.acerto, acerto_socio_id = new.acerto_socio_id
    where id = l.id;
    if new.valor <> old.valor or new.divisao <> old.divisao or new.van1_id is distinct from old.van1_id
       or new.van2_id is distinct from old.van2_id then
      v_vans := case new.divisao
        when 'todas' then (select array_agg(vn.id) from public.van vn where vn.empresa_id = new.empresa_id and vn.ativa)
        when 'uma' then array[new.van1_id]
        else array[new.van1_id, new.van2_id] end;
      if v_vans is not null then
        delete from public.lancamento_rateio where lancamento_id = l.id;
        insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
        select new.empresa_id, l.id, d.van_id, d.valor from priv.dividir_igual(new.valor, v_vans) d;
      end if;
    end if;
  end loop;
  return new;
end $function$;


-- ---------------------------------------------------------------- contas do sócio no mês
create function priv.contas_do_socio(p_empresa uuid, p_socio uuid, p_mes date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(l.valor), 0) from public.lancamento_financeiro l
  where l.empresa_id = p_empresa and l.acerto_socio_id = p_socio and l.acerto = 'do_socio' and l.mes = p_mes and l.apagado_em is null
$$;
revoke execute on function priv.contas_do_socio(uuid, uuid, date) from public, anon, authenticated;

create function priv.reserva_do_socio(p_empresa uuid, p_socio uuid, p_ate date default null) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(case when p.tipo = 'reserva' then p.valor else -p.valor end), 0) from public.retirada_parte p
  where p.empresa_id = p_empresa and p.socio_id = p_socio and (p.tipo = 'reserva' or p.retirada_id is null)
    and (p_ate is null or p.data < p_ate)
$$;
revoke execute on function priv.reserva_do_socio(uuid, uuid, date) from public, anon, authenticated;

-- a soma do mês: valor = custo do sócio, transferido = o que saiu para ele
create or replace function priv.sincronizar_retirada(p_empresa uuid, p_mes date, p_socio uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ini  date := date_trunc('month', p_mes)::date;
  v_fim  date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_n    int;
  v_soma numeric;
  v_pl   numeric;
  v_part numeric;
  v_contas numeric;
  v_sug  numeric;
begin
  select count(*), coalesce(sum(l.valor), 0), coalesce(sum(l.valor) filter (where l.tipo = 'pro_labore'), 0)
  into v_n, v_soma, v_pl
  from public.retirada_lancamento l
  where l.empresa_id = p_empresa and l.socio_id = p_socio and l.data >= v_ini and l.data < v_fim;

  v_contas := priv.contas_do_socio(p_empresa, p_socio, v_ini);
  if v_n = 0 and v_contas = 0 then
    delete from public.retirada_socio_mes where empresa_id = p_empresa and mes = v_ini and socio_id = p_socio;
  else
    select coalesce(sum(p.valor), 0) into v_part
    from public.retirada_parte p join public.retirada_lancamento l on l.id = p.retirada_id
    where l.empresa_id = p_empresa and l.socio_id = p_socio and l.data >= v_ini and l.data < v_fim;
    -- sem administrador (conta fixa gerada pela rotina), a sugestão fica como estava
    if priv.is_admin() then
      select s.sugerida into v_sug
      from priv.retirada_socios(p_empresa, v_ini, (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric) s
      where s.socio_id = p_socio;
    else
      select r.sugerida into v_sug from public.retirada_socio_mes r
      where r.empresa_id = p_empresa and r.mes = v_ini and r.socio_id = p_socio;
    end if;
    insert into public.retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore, transferido, sugerida, confirmado_por, confirmado_em)
    values (p_empresa, v_ini, p_socio, v_soma - v_part + v_contas, v_pl, v_soma, v_sug, auth.uid(), now())
    on conflict (empresa_id, mes, socio_id) do update set
      valor = excluded.valor, pro_labore = excluded.pro_labore, transferido = excluded.transferido, sugerida = excluded.sugerida,
      confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  end if;

  if not exists (select 1 from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.mes = v_ini) then
    delete from public.retirada_mes where empresa_id = p_empresa and mes = v_ini;
  else
    insert into public.retirada_mes (empresa_id, mes, valor, pro_labore, transferido, sugerida, confirmado_por, confirmado_em)
    select p_empresa, v_ini, sum(r.valor), sum(r.pro_labore), sum(coalesce(r.transferido, r.valor)), sum(r.sugerida), auth.uid(), now()
    from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.mes = v_ini
    on conflict (empresa_id, mes) do update set
      valor = excluded.valor, pro_labore = excluded.pro_labore, transferido = excluded.transferido, sugerida = excluded.sugerida,
      confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  end if;
end $$;

-- conta do sócio criada, mudada ou apagada: a retirada do mês acompanha. Conta já paga com uma retirada (ou com a
-- reserva) não pode ser apagada nem deixar de ser "o sócio paga" sem antes sair de lá.
create function priv.lancamento_acerto_mudou() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if tg_op = 'UPDATE' and old.acerto = 'socio_paga'
     and (new.acerto is distinct from 'socio_paga' or new.acerto_socio_id is distinct from old.acerto_socio_id or new.valor <> old.valor
          or (old.apagado_em is null and new.apagado_em is not null))
     and exists (select 1 from public.retirada_parte p where p.lancamento_id = new.id) then
    raise exception 'Esta conta já está dentro de uma retirada. Tire de lá antes, em Financeiro › Retirada dos sócios'
      using errcode = '22023';
  end if;
  for r in
    select distinct x.socio, x.mes from (values
      (case when tg_op = 'UPDATE' and old.acerto = 'do_socio' then old.acerto_socio_id end, case when tg_op = 'UPDATE' then old.mes end),
      (case when new.acerto = 'do_socio' then new.acerto_socio_id end, new.mes)) x(socio, mes)
    where x.socio is not null
  loop
    perform priv.sincronizar_retirada(new.empresa_id, r.mes, r.socio);
  end loop;
  return null;
end $$;
revoke execute on function priv.lancamento_acerto_mudou() from public, anon, authenticated;
create trigger lancamento_acerto_mudou after insert or update of acerto, acerto_socio_id, valor, mes, apagado_em
  on public.lancamento_financeiro for each row execute function priv.lancamento_acerto_mudou();

-- ---------------------------------------------------------------- marcar a conta
-- Vale para a parcela e as outras do mesmo grupo (meses abertos) e, em conta fixa, para as próximas.
create function public.definir_acerto(p_lancamento uuid, p_acerto text, p_socio uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
  v_socio   uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_acerto is not null and p_acerto not in ('socio_paga', 'do_socio') then
    raise exception 'Acerto inválido' using errcode = '22023';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_lancamento and empresa_id = v_empresa and apagado_em is null and tipo = 'despesa' for update;
  if v_l.id is null then
    raise exception 'Despesa não encontrada' using errcode = 'P0002';
  end if;
  if v_l.fatura_cartao_id is not null then
    raise exception 'Compra do cartão da empresa não entra no acerto com o sócio' using errcode = '22023';
  end if;
  if p_acerto is not null then
    v_socio := coalesce(p_socio, (select (array_agg(s.id))[1] from public.socio s
                                  where s.empresa_id = v_empresa and s.ativo having count(*) = 1));
    if v_socio is null or not exists (select 1 from public.socio s where s.id = v_socio and s.empresa_id = v_empresa) then
      raise exception 'Escolha o sócio' using errcode = '22023';
    end if;
  end if;
  if v_l.acerto is not distinct from p_acerto and v_l.acerto_socio_id is not distinct from v_socio then
    return;
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  update public.lancamento_financeiro l set acerto = p_acerto, acerto_socio_id = v_socio
  where l.empresa_id = v_empresa and l.apagado_em is null
    and (l.id = p_lancamento
         or (v_l.parcela_grupo is not null and l.parcela_grupo = v_l.parcela_grupo and not priv.mes_fechado(v_empresa, l.mes)
             and not exists (select 1 from public.retirada_parte p where p.lancamento_id = l.id)));
  if v_l.conta_fixa_id is not null then
    update public.conta_fixa set acerto = p_acerto, acerto_socio_id = v_socio
    where id = v_l.conta_fixa_id and empresa_id = v_empresa;
  end if;
end $$;
revoke execute on function public.definir_acerto(uuid, text, uuid) from public, anon;
grant execute on function public.definir_acerto(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------- contas da empresa dentro da retirada
-- Quanto de uma semana paga ainda não está em nenhuma retirada
create function priv.semana_livre(p_empresa uuid, p_semana uuid) returns numeric
language sql stable set search_path = '' as $$
  select round((s.congelado ->> 'total')::numeric, 2)
         - coalesce((select sum(p.valor) from public.retirada_parte p where p.semana_pagamento_id = s.id), 0)
  from public.semana_pagamento s where s.id = p_semana and s.empresa_id = p_empresa and s.pago_em is not null
$$;
revoke execute on function priv.semana_livre(uuid, uuid) from public, anon, authenticated;

-- Uma conta ligada: confere o lançamento (marcado "o sócio paga") ou a semana paga, e devolve a descrição e o valor.
create function priv.conta_da_retirada(p_empresa uuid, p_socio uuid, p_lancamento uuid, p_semana uuid, p_valor numeric)
returns table (descricao text, valor numeric)
language plpgsql stable set search_path = '' as $$
declare
  v_l     public.lancamento_financeiro;
  v_livre numeric;
begin
  if p_lancamento is not null then
    select * into v_l from public.lancamento_financeiro l
    where l.id = p_lancamento and l.empresa_id = p_empresa and l.apagado_em is null and l.acerto = 'socio_paga' and l.acerto_socio_id = p_socio;
    if v_l.id is null then
      raise exception 'Conta não encontrada, ou não marcada como paga pelo sócio' using errcode = '22023';
    end if;
    if exists (select 1 from public.retirada_parte p where p.lancamento_id = p_lancamento) then
      raise exception '"%" já está em uma retirada', coalesce(v_l.descricao, 'Conta') using errcode = '22023';
    end if;
    return query select left(coalesce(nullif(btrim(v_l.descricao), ''), (select f.nome from public.fornecedor f where f.id = v_l.fornecedor_id),
                        (select c.rotulo from public.categoria_gasto c where c.id = v_l.categoria_id), 'Conta'), 200), v_l.valor::numeric;
    return;
  end if;
  v_livre := priv.semana_livre(p_empresa, p_semana);
  if v_livre is null then
    raise exception 'Semana não encontrada ou não paga' using errcode = '22023';
  end if;
  if coalesce(p_valor, v_livre) > v_livre or coalesce(p_valor, v_livre) <= 0 then
    raise exception 'O valor passa do que a semana tem livre (%)', priv.mt_reais(v_livre) using errcode = '22023';
  end if;
  return query select p.nome || ' · semana de ' || to_char(s.semana, 'DD/MM'), round(coalesce(p_valor, v_livre), 2)
               from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id where s.id = p_semana;
end $$;
revoke execute on function priv.conta_da_retirada(uuid, uuid, uuid, uuid, numeric) from public, anon, authenticated;

-- Troca todas as partes de uma retirada. p_partes: [{tipo: conta|reserva, lancamento_id?, semana_id?, descricao?, valor?}]
create function public.dividir_retirada(p_id uuid, p_partes jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_r       public.retirada_lancamento;
  x         jsonb;
  c         record;
  v_desc    text;
  v_valor   numeric;
  v_soma    numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_r from public.retirada_lancamento where id = p_id and empresa_id = v_empresa;
  if v_r.id is null then
    raise exception 'Retirada não encontrada' using errcode = '22023';
  end if;
  -- trava o sócio: a reserva não fica negativa com dois pedidos ao mesmo tempo
  perform 1 from public.socio where id = v_r.socio_id for update;
  if v_r.tipo = 'pro_labore' and jsonb_array_length(coalesce(p_partes, '[]'::jsonb)) > 0 then
    raise exception 'O pró-labore é só do sócio: marque as contas na distribuição de lucros' using errcode = '22023';
  end if;
  delete from public.retirada_parte where retirada_id = p_id;
  for x in select * from jsonb_array_elements(coalesce(p_partes, '[]'::jsonb)) loop
    if x ->> 'tipo' = 'reserva' then
      v_desc := coalesce(nullif(btrim(x ->> 'descricao'), ''), 'Reserva para prestadores sem NF');
      v_valor := round((x ->> 'valor')::numeric, 2);
    elsif x ->> 'lancamento_id' is not null or x ->> 'semana_id' is not null then
      select * into c from priv.conta_da_retirada(v_empresa, v_r.socio_id, (x ->> 'lancamento_id')::uuid, (x ->> 'semana_id')::uuid, (x ->> 'valor')::numeric);
      v_desc := c.descricao;
      v_valor := c.valor;
    else
      v_desc := nullif(btrim(x ->> 'descricao'), '');
      v_valor := round((x ->> 'valor')::numeric, 2);
    end if;
    if v_desc is null then
      raise exception 'Diga o que foi pago' using errcode = '22023';
    end if;
    if v_valor is null or v_valor <= 0 then
      raise exception 'Digite o valor de "%"', v_desc using errcode = '22023';
    end if;
    insert into public.retirada_parte (empresa_id, socio_id, retirada_id, tipo, data, lancamento_id, semana_pagamento_id, descricao, valor)
    values (v_empresa, v_r.socio_id, p_id, coalesce(x ->> 'tipo', 'conta'), v_r.data, (x ->> 'lancamento_id')::uuid, (x ->> 'semana_id')::uuid,
            left(v_desc, 200), v_valor);
  end loop;
  select coalesce(sum(valor), 0) into v_soma from public.retirada_parte where retirada_id = p_id;
  if v_soma > v_r.valor then
    raise exception 'As contas somam %, mais que a retirada de %', priv.mt_reais(v_soma), priv.mt_reais(v_r.valor) using errcode = '22023';
  end if;
  if priv.reserva_do_socio(v_empresa, v_r.socio_id) < 0 then
    raise exception 'Parte desta reserva já foi usada em pagamentos' using errcode = '22023';
  end if;
  perform priv.sincronizar_retirada(v_empresa, v_r.data, v_r.socio_id);
end $$;
revoke execute on function public.dividir_retirada(uuid, jsonb) from public, anon;
grant execute on function public.dividir_retirada(uuid, jsonb) to authenticated;

drop function public.lancar_retirada(uuid, date, text, numeric, text);
create function public.lancar_retirada(p_socio uuid, p_data date, p_tipo text, p_valor numeric,
                                       p_observacao text default null, p_partes jsonb default null) returns uuid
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
  if jsonb_array_length(coalesce(p_partes, '[]'::jsonb)) > 0 then
    perform public.dividir_retirada(v_id, p_partes);   -- já soma o mês
  else
    perform priv.sincronizar_retirada(v_empresa, p_data, p_socio);
  end if;
  return v_id;
end $$;
revoke execute on function public.lancar_retirada(uuid, date, text, numeric, text, jsonb) from public, anon;
grant execute on function public.lancar_retirada(uuid, date, text, numeric, text, jsonb) to authenticated;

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
  delete from public.retirada_lancamento where id = p_id and empresa_id = v_empresa returning * into v_l;
  if v_l.id is null then
    raise exception 'Retirada não encontrada' using errcode = '22023';
  end if;
  if priv.reserva_do_socio(v_empresa, v_l.socio_id) < 0 then
    raise exception 'A reserva desta retirada já foi usada em pagamentos: desfaça os pagamentos antes de apagar' using errcode = '22023';
  end if;
  perform priv.sincronizar_retirada(v_empresa, v_l.data, v_l.socio_id);
end $$;

-- ---------------------------------------------------------------- reserva e retirada extra
create function public.usar_reserva(p_socio uuid, p_data date, p_lancamento uuid default null, p_semana uuid default null,
                                    p_valor numeric default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  c         record;
  v_livre   numeric;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Diga a data do pagamento' using errcode = '22023';
  end if;
  if (p_lancamento is null) = (p_semana is null) then
    raise exception 'Escolha a conta paga com a reserva' using errcode = '22023';
  end if;
  perform 1 from public.socio where id = p_socio and empresa_id = v_empresa for update;
  if not found then
    raise exception 'Sócio não encontrado' using errcode = '22023';
  end if;
  select * into c from priv.conta_da_retirada(v_empresa, p_socio, p_lancamento, p_semana, p_valor);
  v_livre := priv.reserva_do_socio(v_empresa, p_socio);
  if c.valor > v_livre then
    raise exception 'A reserva tem %, menos que o pagamento de %', priv.mt_reais(v_livre), priv.mt_reais(c.valor) using errcode = '22023';
  end if;
  insert into public.retirada_parte (empresa_id, socio_id, tipo, data, lancamento_id, semana_pagamento_id, descricao, valor)
  values (v_empresa, p_socio, 'conta', p_data, p_lancamento, p_semana, c.descricao, c.valor) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.usar_reserva(uuid, date, uuid, uuid, numeric) from public, anon;
grant execute on function public.usar_reserva(uuid, date, uuid, uuid, numeric) to authenticated;

create function public.desfazer_uso_reserva(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  delete from public.retirada_parte where id = p_id and empresa_id = priv.empresa_id() and retirada_id is null;
  if not found then
    raise exception 'Pagamento da reserva não encontrado' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.desfazer_uso_reserva(uuid) from public, anon;
grant execute on function public.desfazer_uso_reserva(uuid) to authenticated;

-- Zero ou vazio tira a retirada extra do mês
create function public.definir_retirada_extra(p_socio uuid, p_mes date, p_valor numeric) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null or not exists (select 1 from public.socio s where s.id = p_socio and s.empresa_id = v_empresa) then
    raise exception 'Diga o sócio e o mês' using errcode = '22023';
  end if;
  if coalesce(p_valor, 0) < 0 then
    raise exception 'A retirada extra não pode ser negativa' using errcode = '22023';
  end if;
  if coalesce(p_valor, 0) = 0 then
    delete from public.retirada_extra where empresa_id = v_empresa and socio_id = p_socio and mes = v_ini;
  else
    insert into public.retirada_extra (empresa_id, socio_id, mes, valor) values (v_empresa, p_socio, v_ini, round(p_valor, 2))
    on conflict (empresa_id, socio_id, mes) do update set valor = excluded.valor;
  end if;
end $$;
revoke execute on function public.definir_retirada_extra(uuid, date, numeric) from public, anon;
grant execute on function public.definir_retirada_extra(uuid, date, numeric) to authenticated;

create function public.definir_saldo_inicial_socio(p_socio uuid, p_desde date, p_valor numeric) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_desde is null then
    raise exception 'Diga o mês em que a conta começa' using errcode = '22023';
  end if;
  update public.socio set saldo_desde = date_trunc('month', p_desde)::date, saldo_inicial = round(coalesce(p_valor, 0), 2)
  where id = p_socio and empresa_id = priv.empresa_id();
  if not found then
    raise exception 'Sócio não encontrado' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.definir_saldo_inicial_socio(uuid, date, numeric) from public, anon;
grant execute on function public.definir_saldo_inicial_socio(uuid, date, numeric) to authenticated;

-- ---------------------------------------------------------------- a conta do sócio no mês
-- saldo_anterior = saldo inicial + (direito + extra − contas dele − o que ficou com ele) dos meses que já passaram
-- a_receber      = saldo_anterior − o que ficou com ele no mês (negativo = adiantado): o direito do mês só entra no fim dele
-- pode_retirar   = como o mês termina: a_receber + direito + extra − contas dele que a empresa pagou
create or replace function public.retirada_saldo(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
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
           'da_empresa', c.partes, 'dele', c.retirado - c.partes,
           'contas_dele', c.contas, 'extra', c.extra,
           'a_receber', c.anterior - (c.retirado - c.partes),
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
           sum((select sum(p.valor) from public.retirada_parte p where p.retirada_id = rl.id)) as partes,
           jsonb_agg(jsonb_build_object('id', rl.id, 'data', rl.data, 'tipo', rl.tipo, 'valor', rl.valor, 'observacao', rl.observacao,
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
      and not exists (select 1 from public.retirada_lancamento rl where rl.extrato_linha_id = el.id)
      -- já lançada à mão: mesmo sócio, mesmo valor, até 3 dias de diferença, ainda sem linha do extrato
      and not exists (select 1 from public.retirada_lancamento rl
                      where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.extrato_linha_id is null
                        and rl.valor = -el.valor and abs(rl.data - el.data_movimento) <= 3)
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
end $$;
