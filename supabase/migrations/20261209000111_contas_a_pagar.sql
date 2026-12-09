-- 0111 · Contas a pagar (U23; requisitos Financeiro → "Contas a pagar, cartão e notas fiscais")
-- - fornecedor: cadastro simples (nome, CNPJ ou CPF só com números, categoria padrão, ativo). Só o admin; não se
--   apaga (desativar).
-- - conta_fixa: contas que se repetem (descrição, fornecedor, categoria, valor previsto, "valor varia", dia do
--   vencimento, divisão 'todas' / 'uma' / 'duas' vans, ativa). DAS não vira conta fixa (o rateio dele é outro).
--   Só o admin; não se apaga (desativar não mexe nas contas já criadas).
-- - lancamento_financeiro ganha vencimento, pago_em, forma_pagamento, fornecedor_id, nf e conta_fixa_id.
--   Sem vencimento e sem "paga em", a despesa nasce paga na data do lançamento (trigger); as antigas ficam pagas
--   na data delas. Despesa não paga precisa de vencimento.
-- - priv.gerar_contas_fixas: cria a conta do mês de cada conta fixa ativa, uma vez só (índice único conta + mês;
--   apagada não volta), vencimento no dia escolhido (dia 31 em mês curto = último dia), mês de referência = mês do
--   vencimento. Conta fixa cadastrada depois do vencimento deste mês começa no mês seguinte. Mês fechado: não cria.
--   Roda todo dia às 8h10 de Brasília (pg_cron) e quando o Carlos abre Planejamento ou Contas a pagar; por isso o
--   "dia 1" vale mesmo que o job falhe num dia.
-- - Avisos no sino: conta_tres_dias (faltam 3 dias ou menos) e conta_vence (no dia ou vencida), um por marco e por
--   vencimento, sem duplicar; marco atrasado não gera o anterior. Paga, apagada ou com vencimento trocado: os
--   avisos abertos dela saem do sino.
-- - marcar_conta_paga(id, data, forma, nf, valor): livre em mês fechado (a que ainda não estava paga); mudar o valor
--   só na conta fixa de valor variável, refaz a divisão entre as mesmas vans e é recusado em mês fechado.
-- - definir_pagamento_lancamento: vencimento, paga em, forma, fornecedor e NF de uma despesa (mês fechado recusa).
-- - fluxo_caixa: despesas pela data do pagamento (não pagas ficam fora); receitas avulsas como antes.
-- PROVISÓRIA (D-143, D-144): ver docs/decisoes-pendentes.md.

-- ---------------------------------------------------------------- fornecedor
create table public.fornecedor (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default priv.empresa_id() references public.empresa(id),
  nome          text not null check (btrim(nome) <> '' and length(nome) <= 120),
  cnpj          text check (cnpj ~ '^([0-9]{11}|[0-9]{14})$'),
  categoria_id  uuid references public.categoria_gasto(id),
  ativo         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index fornecedor_nome_idx on public.fornecedor (empresa_id, lower(btrim(nome)));
select priv.preparar_tabela('public.fornecedor'::regclass);
select priv.politica_admin('public.fornecedor'::regclass);
select priv.fk_empresa('public.fornecedor'::regclass, 'categoria_id', 'public.categoria_gasto'::regclass);
revoke delete, truncate on public.fornecedor from authenticated, anon;
create trigger conferir_uso_categoria before insert or update of categoria_id on public.fornecedor
  for each row execute function priv.conferir_uso_categoria();

-- ---------------------------------------------------------------- conta fixa
create table public.conta_fixa (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  descricao       text not null check (btrim(descricao) <> '' and length(descricao) <= 300),
  fornecedor_id   uuid references public.fornecedor(id),
  categoria_id    uuid not null references public.categoria_gasto(id),
  valor           numeric(10,2) not null check (valor > 0 and valor <= 1000000),
  valor_varia     boolean not null default false,
  dia_vencimento  int not null check (dia_vencimento between 1 and 31),
  divisao         text not null default 'todas' check (divisao in ('todas', 'uma', 'duas')),
  van1_id         uuid references public.van(id),
  van2_id         uuid references public.van(id),
  ativa           boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((divisao = 'todas' and van1_id is null and van2_id is null)
      or (divisao = 'uma' and van1_id is not null and van2_id is null)
      or (divisao = 'duas' and van1_id is not null and van2_id is not null and van1_id <> van2_id))
);
select priv.preparar_tabela('public.conta_fixa'::regclass);
select priv.politica_admin('public.conta_fixa'::regclass);
select priv.fk_empresa('public.conta_fixa'::regclass, 'fornecedor_id', 'public.fornecedor'::regclass);
select priv.fk_empresa('public.conta_fixa'::regclass, 'categoria_id', 'public.categoria_gasto'::regclass);
select priv.fk_empresa('public.conta_fixa'::regclass, 'van1_id', 'public.van'::regclass);
select priv.fk_empresa('public.conta_fixa'::regclass, 'van2_id', 'public.van'::regclass);
revoke delete, truncate on public.conta_fixa from authenticated, anon;
create trigger conferir_uso_categoria before insert or update of categoria_id on public.conta_fixa
  for each row execute function priv.conferir_uso_categoria();

create function priv.conta_fixa_sem_das() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.categoria_gasto c where c.id = new.categoria_id and c.codigo = 'das') then
    raise exception 'O DAS não vira conta fixa: lance em Despesas quando pagar' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.conta_fixa_sem_das() from public, anon, authenticated;
create trigger conta_fixa_sem_das before insert or update of categoria_id on public.conta_fixa
  for each row execute function priv.conta_fixa_sem_das();

-- ---------------------------------------------------------------- despesa com vencimento
alter table public.lancamento_financeiro
  add column vencimento      date,
  add column pago_em         date,
  add column forma_pagamento text check (forma_pagamento in ('pix', 'boleto', 'cartao', 'debito', 'dinheiro')),
  add column fornecedor_id   uuid references public.fornecedor(id),
  add column nf              text check (length(nf) <= 60),
  add column conta_fixa_id   uuid references public.conta_fixa(id);
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'fornecedor_id', 'public.fornecedor'::regclass);
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'conta_fixa_id', 'public.conta_fixa'::regclass);
-- a conta fixa gera a conta do mês uma vez só (mesmo apagada, não volta)
create unique index lancamento_conta_fixa_mes_idx on public.lancamento_financeiro (conta_fixa_id, mes)
  where conta_fixa_id is not null;
create index lancamento_a_pagar_idx on public.lancamento_financeiro (empresa_id, vencimento)
  where pago_em is null and apagado_em is null;
create index lancamento_pago_em_idx on public.lancamento_financeiro (empresa_id, pago_em);

-- as que já existem: pagas na data delas
update public.lancamento_financeiro set pago_em = data where pago_em is null;
alter table public.lancamento_financeiro
  add constraint lancamento_a_pagar_check check (pago_em is not null or vencimento is not null);

-- sem vencimento e sem "paga em": paga na data do lançamento (editar a data dela leva o "paga em" junto);
-- a conta gerada por conta fixa não muda de mês (o índice conta + mês a criaria de novo)
create function priv.lancamento_pago_padrao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.conta_fixa_id is not null and new.mes <> old.mes then
      raise exception 'Conta fixa: o mês de referência não muda (apague e lance de novo)' using errcode = '22023';
    end if;
    if old.vencimento is null and new.vencimento is null and old.pago_em = old.data and new.pago_em = old.pago_em
       and new.data <> old.data then
      new.pago_em := new.data;
    end if;
  end if;
  if new.pago_em is null and new.vencimento is null then
    new.pago_em := new.data;
  end if;
  return new;
end $$;
revoke execute on function priv.lancamento_pago_padrao() from public, anon, authenticated;
create trigger lancamento_pago_padrao before insert or update on public.lancamento_financeiro
  for each row execute function priv.lancamento_pago_padrao();

-- ---------------------------------------------------------------- avisos
alter table public.aviso add column lancamento_id uuid references public.lancamento_financeiro(id);
select priv.fk_empresa('public.aviso'::regclass, 'lancamento_id', 'public.lancamento_financeiro'::regclass);
create unique index aviso_conta_marco_idx on public.aviso (lancamento_id, tipo, data) where lancamento_id is not null;

-- paga, apagada ou vencimento trocado: os avisos abertos dela saem do sino
create function priv.conta_resolve_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where lancamento_id = new.id and resolvido_em is null and auth.uid() is not null;
  return new;
end $$;
revoke execute on function priv.conta_resolve_avisos() from public, anon, authenticated;
create trigger lancamento_resolve_avisos after update of pago_em, apagado_em, vencimento on public.lancamento_financeiro
  for each row when ((old.pago_em is null and new.pago_em is not null)
                  or (old.apagado_em is null and new.apagado_em is not null)
                  or (old.vencimento is distinct from new.vencimento))
  execute function priv.conta_resolve_avisos();

-- ---------------------------------------------------------------- geração (p_empresa nulo = todas, pg_cron)
create function priv.gerar_contas_fixas(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_mes  date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  v_ult  int  := extract(day from (date_trunc('month', (now() at time zone 'America/Sao_Paulo')) + interval '1 month - 1 day'))::int;
  r      public.conta_fixa;
  v_venc date;
  v_vans uuid[];
  v_id   uuid;
  v_n    integer := 0;
begin
  for r in
    select cf.* from public.conta_fixa cf
    join public.categoria_gasto c on c.id = cf.categoria_id
    where cf.ativa and (p_empresa is null or cf.empresa_id = p_empresa)
      -- categoria que virou só da van ou DAS: não gera (o erro derrubaria a rodada de todas as contas)
      and c.uso <> 'van' and c.codigo is distinct from 'das'
      -- van escolhida desativada: não gera (o Carlos ajusta a conta fixa)
      and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
      and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.mes = v_mes)
      and not exists (select 1 from public.mes_financeiro m
                      where m.empresa_id = cf.empresa_id and m.mes = v_mes and m.situacao = 'fechado')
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
                                              vencimento, fornecedor_id, conta_fixa_id)
    values (r.empresa_id, v_venc, v_mes, r.categoria_id, r.descricao, r.valor, r.divisao, 'despesa',
            v_venc, r.fornecedor_id, r.id)
    on conflict do nothing
    returning id into v_id;
    continue when v_id is null;
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select r.empresa_id, v_id, d.van_id, d.valor from priv.dividir_igual(r.valor, v_vans) d;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function priv.gerar_contas_fixas(uuid) from public, anon, authenticated;

create function priv.gerar_avisos_contas(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_n    integer;
begin
  insert into public.aviso (empresa_id, tipo, data, texto, lancamento_id)
  select l.empresa_id, m.tipo, l.vencimento,
         'Pagar: ' || coalesce(l.descricao, c.nome) || ' · ' || priv.mt_reais(l.valor) || ' · vence '
         || to_char(l.vencimento, 'DD/MM'),
         l.id
  from public.lancamento_financeiro l
  join public.categoria_gasto c on c.id = l.categoria_id
  cross join lateral (select case when l.vencimento <= v_hoje then 'conta_vence' else 'conta_tres_dias' end as tipo) m
  where l.tipo = 'despesa' and l.pago_em is null and l.apagado_em is null
    and l.vencimento - v_hoje <= 3
    and (p_empresa is null or l.empresa_id = p_empresa)
    -- já passou do marco do dia: o de 3 dias não nasce depois
    and not exists (select 1 from public.aviso a where a.lancamento_id = l.id and a.data = l.vencimento
                    and a.tipo in (m.tipo, 'conta_vence'))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function priv.gerar_avisos_contas(uuid) from public, anon, authenticated;

create function priv.rodar_contas_a_pagar(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
begin
  perform priv.gerar_contas_fixas(p_empresa);
  return priv.gerar_avisos_contas(p_empresa);
end $$;
revoke execute on function priv.rodar_contas_a_pagar(uuid) from public, anon, authenticated;

-- Planejamento e Contas a pagar chamam ao abrir; devolve quantos avisos nasceram
create function public.atualizar_contas_a_pagar() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return priv.rodar_contas_a_pagar(priv.empresa_id());
end $$;
revoke execute on function public.atualizar_contas_a_pagar() from public, anon;
grant execute on function public.atualizar_contas_a_pagar() to authenticated;

-- ---------------------------------------------------------------- pagar e dados do pagamento
create function public.marcar_conta_paga(p_id uuid, p_pago_em date, p_forma text, p_nf text default null,
                                         p_valor numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
  v_vans    uuid[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_pago_em is null or abs(p_pago_em - priv.hoje()) > 400 then
    raise exception 'Diga a data do pagamento' using errcode = '22023';
  end if;
  if p_forma is null or p_forma not in ('pix', 'boleto', 'cartao', 'debito', 'dinheiro') then
    raise exception 'Escolha a forma de pagamento' using errcode = '22023';
  end if;
  if length(coalesce(p_nf, '')) > 60 then
    raise exception 'Número da NF longo demais' using errcode = '22023';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null and tipo = 'despesa' for update;
  if v_l.id is null then
    raise exception 'Conta não encontrada ou apagada' using errcode = 'P0002';
  end if;
  -- já paga: mudar a data ou a forma mexe no fluxo de caixa; mês fechado não muda
  if v_l.pago_em is not null then
    perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  end if;
  if p_valor is not null and p_valor <> v_l.valor then
    -- só conta fixa de valor variável corrige o valor ao pagar
    if v_l.conta_fixa_id is null or v_l.parcela_grupo is not null
       or not exists (select 1 from public.conta_fixa cf where cf.id = v_l.conta_fixa_id and cf.valor_varia) then
      raise exception 'Só a conta de valor variável muda o valor ao pagar; para as outras, edite em Despesas'
        using errcode = '22023';
    end if;
    if p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
      raise exception 'Valor inválido' using errcode = '22023';
    end if;
    if v_l.divisao not in ('todas', 'uma', 'duas') then
      raise exception 'Para mudar o valor desta conta, apague e lance de novo em Despesas' using errcode = '22023';
    end if;
    -- o valor conta no resultado do mês de referência: mês fechado não muda
    perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
    select array_agg(van_id) into v_vans from public.lancamento_rateio where lancamento_id = p_id;
    update public.lancamento_financeiro set valor = p_valor where id = p_id;
    delete from public.lancamento_rateio where lancamento_id = p_id;
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, p_id, d.van_id, d.valor from priv.dividir_igual(p_valor, v_vans) d;
  end if;
  -- pagar é livre mesmo em mês fechado (como os pagamentos de clientes)
  update public.lancamento_financeiro
  set pago_em = p_pago_em, forma_pagamento = p_forma, nf = coalesce(nullif(btrim(p_nf), ''), nf)
  where id = p_id;
end $$;
revoke execute on function public.marcar_conta_paga(uuid, date, text, text, numeric) from public, anon;
grant execute on function public.marcar_conta_paga(uuid, date, text, text, numeric) to authenticated;

-- Vencimento, paga em, forma, fornecedor e NF de uma despesa (formulário de Despesas). Sem vencimento e sem
-- "paga em" = paga na data do lançamento.
create function public.definir_pagamento_lancamento(p_id uuid, p_vencimento date, p_pago_em date, p_forma text,
                                                    p_fornecedor uuid, p_nf text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_l.id is null then
    raise exception 'Lançamento não encontrado ou apagado' using errcode = 'P0002';
  end if;
  if v_l.tipo <> 'despesa' then
    raise exception 'Vencimento e pagamento são só de despesa' using errcode = '22023';
  end if;
  if (p_vencimento is not null and abs(p_vencimento - v_l.data) > 400)
     or (p_pago_em is not null and abs(p_pago_em - priv.hoje()) > 400) then
    raise exception 'Confira o vencimento e a data do pagamento' using errcode = '22023';
  end if;
  if p_forma is not null and p_forma not in ('pix', 'boleto', 'cartao', 'debito', 'dinheiro') then
    raise exception 'Escolha a forma de pagamento' using errcode = '22023';
  end if;
  if length(coalesce(p_nf, '')) > 60 then
    raise exception 'Número da NF longo demais' using errcode = '22023';
  end if;
  if p_fornecedor is not null and not exists (select 1 from public.fornecedor f where f.id = p_fornecedor
      and f.empresa_id = v_empresa and (f.ativo or f.id is not distinct from v_l.fornecedor_id)) then
    raise exception 'Escolha o fornecedor' using errcode = '22023';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  update public.lancamento_financeiro
  set vencimento = p_vencimento,
      pago_em = case when p_vencimento is null and p_pago_em is null then data else p_pago_em end,
      forma_pagamento = p_forma, fornecedor_id = p_fornecedor, nf = nullif(btrim(p_nf), '')
  where id = p_id;
end $$;
revoke execute on function public.definir_pagamento_lancamento(uuid, date, date, text, uuid, text) from public, anon;
grant execute on function public.definir_pagamento_lancamento(uuid, date, date, text, uuid, text) to authenticated;

-- ---------------------------------------------------------------- fluxo de caixa: despesas pela data do pagamento
create or replace function public.fluxo_caixa(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_rec     numeric; v_rav numeric; v_desp numeric; v_gasto numeric; v_prest numeric; v_vale numeric;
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
  where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
    and l.pago_em >= v_ini and l.pago_em < v_fim;
  select coalesce(sum(m.valor), 0) into v_gasto from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
  where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim;
  select coalesce(sum(round((s.congelado ->> 'total')::numeric, 2)), 0) into v_prest from public.semana_pagamento s
  where s.empresa_id = v_empresa and s.pago_em is not null
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim;
  select coalesce(sum(v.valor), 0) into v_vale from public.vale v
  where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim;
  return jsonb_build_object(
    'mes', v_ini, 'recebido', v_rec, 'receitas_avulsas', v_rav, 'despesas', v_desp, 'gastos_caixa', v_gasto,
    'prestadores', v_prest, 'vales', v_vale,
    'entradas', v_rec + v_rav, 'saidas', v_desp + v_gasto + v_prest + v_vale,
    'saldo', v_rec + v_rav - v_desp - v_gasto - v_prest - v_vale);
end $$;

-- ---------------------------------------------------------------- fase de testes (o teste 087 cobra)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('fornecedor', 'Fornecedor', 16, false, true, $d$t.nome || coalesce(' · ' || t.cnpj, '')$d$),
('conta_fixa', 'Conta fixa', 17, false, true, $d$t.descricao || ' · ' || priv.mt_reais(t.valor) || ' · dia ' || t.dia_vencimento$d$);

-- ---------------------------------------------------------------- todo dia às 8h10 de Brasília (11h10 UTC)
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron não disponível: contas fixas e avisos de contas só ao abrir o planejamento';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.unschedule(jobid) from cron.job where jobname = 'contas-a-pagar';
    perform cron.schedule('contas-a-pagar', '10 11 * * *', 'select priv.rodar_contas_a_pagar(null)');
  exception when others then
    raise notice 'não foi possível agendar com o pg_cron (%): contas fixas e avisos só ao abrir o planejamento', sqlerrm;
  end;
end $$;
