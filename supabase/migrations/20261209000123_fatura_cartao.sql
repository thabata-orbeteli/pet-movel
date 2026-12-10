-- 0123 · Fatura do cartão (U24; requisitos Financeiro → "Contas a pagar, cartão e notas fiscais")
-- - fatura_cartao: uma por importação (mês da fatura, vencimento, total D − C, pago em, forma). Só o admin, só por
--   função. Fatura do mesmo mês já importada: a função recusa sem p_confirmar (a tela pergunta antes).
-- - importar_fatura_cartao(mês, vencimento, linhas, confirmar): numa transação, cada linha D vira despesa (forma
--   cartão, mês de referência = mês da fatura, data = data da compra, vencimento = o da fatura, ainda não paga) e
--   cada linha C vira despesa NEGATIVA na categoria escolhida. Van: uma van ou todas as ativas (divisão igual).
--   Fornecedor novo (nome + CNPJ opcional) é cadastrado na hora; nome igual a um que já existe usa o existente.
--   Parcela fica só na descrição (a próxima vem na próxima fatura; não usa o "parcelas mês a mês").
-- - A conta a pagar é a própria fatura (não é lançamento): pagar_fatura_cartao marca a fatura e as compras dela como
--   pagas na data (o fluxo de caixa conta as compras pela data do pagamento = o total uma vez só; nada é lançado de
--   novo). Livre em mês fechado, como as outras contas.
-- - Compra importada não se edita nem se apaga sozinha (o total deixaria de bater): apagar_fatura_cartao apaga a
--   fatura inteira (não paga, mês aberto) para importar de novo.
-- - Avisos no sino da fatura como os das contas (3 dias e no dia); as compras da fatura não geram aviso próprio.
-- PROVISÓRIA (D-145): ver docs/decisoes-pendentes.md.

create table public.fatura_cartao (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  mes              date not null check (extract(day from mes) = 1),
  vencimento       date not null,
  total            numeric(10,2) not null check (total > 0),
  pago_em          date,
  forma_pagamento  text check (forma_pagamento in ('pix', 'boleto', 'cartao', 'debito', 'dinheiro')),
  lancado_por      uuid references public.usuario(id),
  apagado_em       timestamptz,
  apagado_por      uuid references public.usuario(id),
  motivo_apagado   text check (length(motivo_apagado) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((pago_em is null) = (forma_pagamento is null)),
  check ((apagado_em is null) = (apagado_por is null))
);
create index fatura_cartao_mes_idx on public.fatura_cartao (empresa_id, mes);
select priv.preparar_tabela('public.fatura_cartao'::regclass);
select priv.politica_admin('public.fatura_cartao'::regclass);
select priv.fk_empresa('public.fatura_cartao'::regclass, 'lancado_por', 'public.usuario'::regclass);
select priv.fk_empresa('public.fatura_cartao'::regclass, 'apagado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.fatura_cartao from authenticated, anon;

-- ---------------------------------------------------------------- compras da fatura
alter table public.lancamento_financeiro add column fatura_cartao_id uuid references public.fatura_cartao(id);
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'fatura_cartao_id', 'public.fatura_cartao'::regclass);
create index lancamento_fatura_cartao_idx on public.lancamento_financeiro (fatura_cartao_id) where fatura_cartao_id is not null;
-- estorno (C) da fatura é despesa negativa; o resto continua positivo
alter table public.lancamento_financeiro drop constraint lancamento_financeiro_valor_check;
alter table public.lancamento_financeiro add constraint lancamento_financeiro_valor_check
  check (valor > 0 or (valor < 0 and fatura_cartao_id is not null));
alter table public.lancamento_rateio drop constraint lancamento_rateio_valor_check;
alter table public.lancamento_rateio add constraint lancamento_rateio_valor_check check (valor >= -1000000);

-- compra da fatura só muda pelas funções da fatura (editar ou apagar uma sozinha desfaria o total)
create function priv.fatura_cartao_travada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (old.fatura_cartao_id is not null or new.fatura_cartao_id is not null)
     and coalesce(current_setting('pet.fatura_cartao', true), '') <> 'sim' then
    raise exception 'Compra da fatura do cartão: para corrigir, apague a fatura em Fatura do cartão e importe de novo'
      using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.fatura_cartao_travada() from public, anon, authenticated;
create trigger fatura_cartao_travada before update on public.lancamento_financeiro
  for each row execute function priv.fatura_cartao_travada();

-- ---------------------------------------------------------------- avisos
alter table public.aviso add column fatura_cartao_id uuid references public.fatura_cartao(id);
select priv.fk_empresa('public.aviso'::regclass, 'fatura_cartao_id', 'public.fatura_cartao'::regclass);
create unique index aviso_fatura_marco_idx on public.aviso (fatura_cartao_id, tipo, data) where fatura_cartao_id is not null;

create or replace function priv.gerar_avisos_contas(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_n    integer;
  v_f    integer;
begin
  insert into public.aviso (empresa_id, tipo, data, texto, lancamento_id)
  select l.empresa_id, m.tipo, l.vencimento,
         'Pagar: ' || coalesce(l.descricao, c.nome) || ' · ' || priv.mt_reais(l.valor) || ' · vence '
         || to_char(l.vencimento, 'DD/MM'),
         l.id
  from public.lancamento_financeiro l
  join public.categoria_gasto c on c.id = l.categoria_id
  cross join lateral (select case when l.vencimento <= v_hoje then 'conta_vence' else 'conta_tres_dias' end as tipo) m
  where l.tipo = 'despesa' and l.pago_em is null and l.apagado_em is null and l.fatura_cartao_id is null
    and l.vencimento - v_hoje <= 3
    and (p_empresa is null or l.empresa_id = p_empresa)
    -- já passou do marco do dia: o de 3 dias não nasce depois
    and not exists (select 1 from public.aviso a where a.lancamento_id = l.id and a.data = l.vencimento
                    and a.tipo in (m.tipo, 'conta_vence'))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  insert into public.aviso (empresa_id, tipo, data, texto, fatura_cartao_id)
  select f.empresa_id, m.tipo, f.vencimento,
         'Pagar: Fatura do cartão ' || to_char(f.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(f.total) || ' · vence '
         || to_char(f.vencimento, 'DD/MM'),
         f.id
  from public.fatura_cartao f
  cross join lateral (select case when f.vencimento <= v_hoje then 'conta_vence' else 'conta_tres_dias' end as tipo) m
  where f.pago_em is null and f.apagado_em is null and f.vencimento - v_hoje <= 3
    and (p_empresa is null or f.empresa_id = p_empresa)
    and not exists (select 1 from public.aviso a where a.fatura_cartao_id = f.id and a.data = f.vencimento
                    and a.tipo in (m.tipo, 'conta_vence'))
  on conflict do nothing;
  get diagnostics v_f = row_count;
  return v_n + v_f;
end $$;
revoke execute on function priv.gerar_avisos_contas(uuid) from public, anon, authenticated;

create function priv.fatura_resolve_avisos(p_fatura uuid) returns void
language sql set search_path = '' as $$
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where fatura_cartao_id = p_fatura and resolvido_em is null and auth.uid() is not null;
$$;
revoke execute on function priv.fatura_resolve_avisos(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- importar
-- p_linhas: [{data, descricao, valor (> 0), cd ('C'|'D'), categoria_id, fornecedor_id | fornecedor_nome +
-- fornecedor_cnpj, nf, van_id (vazio = todas as vans ativas)}]. Devolve o id da fatura.
create function public.importar_fatura_cartao(p_mes date, p_vencimento date, p_linhas jsonb,
                                              p_confirmar boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mes     date := date_trunc('month', p_mes)::date;
  v_ativas  uuid[];
  v_fatura  uuid;
  v_total   numeric := 0;
  r         jsonb;
  v_data    date;
  v_valor   numeric;
  v_cd      text;
  v_cat     uuid;
  v_forn    uuid;
  v_van     uuid;
  v_nome    text;
  v_cnpj    text;
  v_nf      text;
  v_desc    text;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_mes is null or abs(v_mes - priv.hoje()) > 400 then
    raise exception 'Diga o mês da fatura' using errcode = '22023';
  end if;
  if p_vencimento is null or p_vencimento < v_mes - 31 or p_vencimento > v_mes + 100 then
    raise exception 'Confira o vencimento da fatura' using errcode = '22023';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0
     or jsonb_array_length(p_linhas) > 1000 then
    raise exception 'A fatura não tem compras' using errcode = '22023';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_mes);
  -- uma importação por vez (duas abas ao mesmo tempo não duplicam sem aviso)
  perform pg_advisory_xact_lock(hashtext('fatura_cartao:' || v_empresa::text || v_mes::text));
  if not coalesce(p_confirmar, false) and exists (select 1 from public.fatura_cartao f
      where f.empresa_id = v_empresa and f.mes = v_mes and f.apagado_em is null) then
    raise exception 'A fatura do cartão de % já foi importada', to_char(v_mes, 'MM/YYYY') using errcode = '23505';
  end if;
  select array_agg(vn.id) into v_ativas from public.van vn where vn.empresa_id = v_empresa and vn.ativa;
  if v_ativas is null then
    raise exception 'Nenhuma van ativa para dividir' using errcode = '22023';
  end if;

  insert into public.fatura_cartao (empresa_id, mes, vencimento, total, lancado_por)
  values (v_empresa, v_mes, p_vencimento, 0.01, auth.uid()) returning id into v_fatura;
  perform set_config('pet.fatura_cartao', 'sim', true);

  for r in select * from jsonb_array_elements(p_linhas) loop
    begin
      v_data  := (r ->> 'data')::date;
      v_valor := (r ->> 'valor')::numeric;
    exception when others then
      raise exception 'Linha com data ou valor inválido: %', left(coalesce(r ->> 'descricao', ''), 60) using errcode = '22023';
    end;
    v_desc := nullif(btrim(r ->> 'descricao'), '');
    v_cd   := upper(coalesce(r ->> 'cd', 'D'));
    if v_desc is null or length(v_desc) > 300 then
      raise exception 'Linha sem descrição (ou longa demais)' using errcode = '22023';
    end if;
    if v_data is null or v_data > p_vencimento or v_data < v_mes - 400 then
      raise exception 'Confira a data da compra: %', left(v_desc, 60) using errcode = '22023';
    end if;
    if v_valor is null or v_valor <= 0 or v_valor > 1000000 or v_valor <> round(v_valor, 2) then
      raise exception 'Valor inválido: %', left(v_desc, 60) using errcode = '22023';
    end if;
    if v_cd not in ('C', 'D') then
      raise exception 'C/D inválido: %', left(v_desc, 60) using errcode = '22023';
    end if;
    v_cat := nullif(r ->> 'categoria_id', '')::uuid;
    if v_cat is null or not exists (select 1 from public.categoria_gasto c where c.id = v_cat
        and c.empresa_id = v_empresa and c.ativa and c.uso <> 'van' and c.codigo is distinct from 'das') then
      raise exception 'Escolha a categoria: %', left(v_desc, 60) using errcode = '22023';
    end if;
    v_van := nullif(r ->> 'van_id', '')::uuid;
    if v_van is not null and not (v_van = any(v_ativas)) then
      raise exception 'Escolha uma van ativa: %', left(v_desc, 60) using errcode = '22023';
    end if;
    v_nf := nullif(btrim(r ->> 'nf'), '');
    if length(coalesce(v_nf, '')) > 60 then
      raise exception 'Número da NF longo demais: %', left(v_desc, 60) using errcode = '22023';
    end if;
    -- fornecedor: o escolhido ou um novo, cadastrado na hora (nome igual usa o que já existe)
    v_forn := nullif(r ->> 'fornecedor_id', '')::uuid;
    v_nome := nullif(btrim(r ->> 'fornecedor_nome'), '');
    if v_forn is not null then
      if not exists (select 1 from public.fornecedor f where f.id = v_forn and f.empresa_id = v_empresa and f.ativo) then
        raise exception 'Escolha o fornecedor: %', left(v_desc, 60) using errcode = '22023';
      end if;
    elsif v_nome is not null then
      v_cnpj := nullif(regexp_replace(coalesce(r ->> 'fornecedor_cnpj', ''), '[^0-9]', '', 'g'), '');
      if v_cnpj is not null and v_cnpj !~ '^([0-9]{11}|[0-9]{14})$' then
        raise exception 'CNPJ ou CPF inválido: %', v_nome using errcode = '22023';
      end if;
      select f.id into v_forn from public.fornecedor f
      where f.empresa_id = v_empresa and lower(btrim(f.nome)) = lower(v_nome);
      if v_forn is null then
        insert into public.fornecedor (empresa_id, nome, cnpj, categoria_id)
        values (v_empresa, left(v_nome, 120), v_cnpj, v_cat) returning id into v_forn;
      end if;
    end if;
    if v_cd = 'C' then
      v_valor := -v_valor;
    end if;
    insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo,
                                              lancado_por, vencimento, forma_pagamento, fornecedor_id, nf,
                                              fatura_cartao_id)
    values (v_empresa, v_data, v_mes, v_cat, v_desc, v_valor, case when v_van is null then 'todas' else 'uma' end,
            'despesa', auth.uid(), p_vencimento, 'cartao', v_forn, v_nf, v_fatura)
    returning id into v_id;
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, v_id, d.van_id, d.valor
    from priv.dividir_igual(v_valor, case when v_van is null then v_ativas else array[v_van] end) d;
    v_total := v_total + v_valor;
  end loop;

  if v_total <= 0 then
    raise exception 'O total da fatura (D − C) precisa ser maior que zero' using errcode = '22023';
  end if;
  update public.fatura_cartao set total = v_total where id = v_fatura;
  perform set_config('pet.fatura_cartao', '', true);
  return v_fatura;
end $$;
revoke execute on function public.importar_fatura_cartao(date, date, jsonb, boolean) from public, anon;
grant execute on function public.importar_fatura_cartao(date, date, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------- pagar (não lança despesa de novo)
create function public.pagar_fatura_cartao(p_id uuid, p_pago_em date, p_forma text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_f       public.fatura_cartao;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_pago_em is null or abs(p_pago_em - priv.hoje()) > 400 then
    raise exception 'Diga a data do pagamento' using errcode = '22023';
  end if;
  if p_forma is null or p_forma not in ('pix', 'boleto', 'debito', 'dinheiro') then
    raise exception 'Escolha a forma de pagamento' using errcode = '22023';
  end if;
  select * into v_f from public.fatura_cartao
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_f.id is null then
    raise exception 'Fatura não encontrada ou apagada' using errcode = 'P0002';
  end if;
  -- já paga: mudar a data mexe no fluxo de caixa; mês fechado não muda
  if v_f.pago_em is not null then
    perform priv.recusar_mes_fechado(v_empresa, v_f.mes);
  end if;
  perform set_config('pet.fatura_cartao', 'sim', true);
  update public.fatura_cartao set pago_em = p_pago_em, forma_pagamento = p_forma where id = p_id;
  update public.lancamento_financeiro set pago_em = p_pago_em
  where fatura_cartao_id = p_id and apagado_em is null;
  perform set_config('pet.fatura_cartao', '', true);
  perform priv.fatura_resolve_avisos(p_id);
end $$;
revoke execute on function public.pagar_fatura_cartao(uuid, date, text) from public, anon;
grant execute on function public.pagar_fatura_cartao(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------- apagar a fatura inteira (para importar de novo)
create function public.apagar_fatura_cartao(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_f       public.fatura_cartao;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if nullif(btrim(p_motivo), '') is null or length(p_motivo) > 300 then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  select * into v_f from public.fatura_cartao
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_f.id is null then
    raise exception 'Fatura não encontrada ou apagada' using errcode = 'P0002';
  end if;
  if v_f.pago_em is not null then
    raise exception 'Fatura já paga não se apaga' using errcode = '22023';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_f.mes);
  perform set_config('pet.fatura_cartao', 'sim', true);
  update public.fatura_cartao set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = btrim(p_motivo)
  where id = p_id;
  update public.lancamento_financeiro set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = btrim(p_motivo)
  where fatura_cartao_id = p_id and apagado_em is null;
  perform set_config('pet.fatura_cartao', '', true);
  perform priv.fatura_resolve_avisos(p_id);
end $$;
revoke execute on function public.apagar_fatura_cartao(uuid, text) from public, anon;
grant execute on function public.apagar_fatura_cartao(uuid, text) to authenticated;

-- ---------------------------------------------------------------- fase de testes (o teste 087 cobra)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('fatura_cartao', 'Fatura do cartão', 18, true, true,
 $d$'Fatura do cartão ' || to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.total)$d$);
