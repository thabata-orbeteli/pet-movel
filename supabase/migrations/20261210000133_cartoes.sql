-- 0133 · Cartões da empresa (pedido da Thábata 10/12): mais de um cartão, cada um com o dia do vencimento, e
-- lembretes no sino para importar a fatura (antes e depois do vencimento) e para pagar.
-- - cartao: nome, final (opcional, ex.: "7335 e 9185" quando dois cartões vêm na mesma fatura), dia do vencimento
--   (o Carlos muda quando quiser), ativo. Só o admin (Fatura do cartão › Cartões). Cada empresa começa com um
--   "Cartão da empresa" que vence dia 15 (o que a Thábata disse).
-- - fatura_cartao ganha cartao_id (as que já existem ficam no cartão da empresa); "já importada" passa a ser por
--   cartão e mês. importar_fatura_cartao ganha p_cartao (sem ele: o único cartão ativo; com mais de um, recusa).
-- - Lembretes (gerar_avisos_contas, que o Planejamento e Contas a pagar chamam ao abrir):
--   . cartao_importar: 7 dias antes do vencimento do mês (dia do cartão; mês curto = último dia), se a fatura daquele
--     cartão e mês ainda não foi importada; cartao_importar_atrasada: no vencimento ou depois, se ainda não foi.
--     Olha o mês de hoje e o anterior, só vencimentos depois do cadastro do cartão. Importar resolve os dois.
--   . pagar: os de antes (3 dias e no dia), agora com o nome do cartão.
-- PROVISÓRIA (D-156): ver docs/decisoes-pendentes.md.

create table public.cartao (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  nome            text not null check (length(btrim(nome)) between 1 and 60),
  final           text check (length(final) <= 30),
  dia_vencimento  smallint not null check (dia_vencimento between 1 and 31),
  ativo           boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index cartao_nome_idx on public.cartao (empresa_id, lower(btrim(nome)));
select priv.preparar_tabela('public.cartao'::regclass);
select priv.politica_admin('public.cartao'::regclass);
revoke insert, update, delete, truncate on public.cartao from authenticated, anon;

insert into public.cartao (empresa_id, nome, dia_vencimento, created_at)
select e.id, 'Cartão da empresa', 15, '2026-11-01' from public.empresa e;

alter table public.fatura_cartao add column cartao_id uuid references public.cartao(id);
select priv.fk_empresa('public.fatura_cartao'::regclass, 'cartao_id', 'public.cartao'::regclass);
update public.fatura_cartao f set cartao_id = (select c.id from public.cartao c where c.empresa_id = f.empresa_id
                                               order by c.created_at limit 1);

alter table public.aviso add column cartao_id uuid references public.cartao(id);
select priv.fk_empresa('public.aviso'::regclass, 'cartao_id', 'public.cartao'::regclass);
create unique index aviso_cartao_marco_idx on public.aviso (cartao_id, tipo, data) where cartao_id is not null;

-- ---------------------------------------------------------------- cadastro
create function public.salvar_cartao(p_id uuid, p_nome text, p_final text, p_dia smallint, p_ativo boolean default true)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if nullif(btrim(p_nome), '') is null or length(btrim(p_nome)) > 60 then
    raise exception 'Diga o nome do cartão' using errcode = '22023';
  end if;
  if length(coalesce(p_final, '')) > 30 then
    raise exception 'Final do cartão longo demais' using errcode = '22023';
  end if;
  if p_dia is null or p_dia not between 1 and 31 then
    raise exception 'Dia do vencimento: de 1 a 31' using errcode = '22023';
  end if;
  if exists (select 1 from public.cartao c where c.empresa_id = v_empresa and lower(btrim(c.nome)) = lower(btrim(p_nome))
             and c.id is distinct from p_id) then
    raise exception 'Já existe um cartão com esse nome' using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.cartao (empresa_id, nome, final, dia_vencimento, ativo)
    values (v_empresa, btrim(p_nome), nullif(btrim(p_final), ''), p_dia, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.cartao set nome = btrim(p_nome), final = nullif(btrim(p_final), ''), dia_vencimento = p_dia,
                             ativo = coalesce(p_ativo, true)
    where id = p_id and empresa_id = v_empresa returning id into v_id;
    if v_id is null then
      raise exception 'Cartão não encontrado' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end $$;
revoke execute on function public.salvar_cartao(uuid, text, text, smallint, boolean) from public, anon;
grant execute on function public.salvar_cartao(uuid, text, text, smallint, boolean) to authenticated;

-- Vencimento de um cartão num mês (mês curto: o último dia)
create function priv.vencimento_cartao(p_dia smallint, p_mes date) returns date
language sql immutable set search_path = '' as $$
  select p_mes + (least(p_dia::int, extract(day from (p_mes + interval '1 month' - interval '1 day'))::int) - 1)
$$;
revoke execute on function priv.vencimento_cartao(smallint, date) from public, anon, authenticated;

-- ---------------------------------------------------------------- importar (por cartão)
drop function public.importar_fatura_cartao(date, date, jsonb, boolean);
create function public.importar_fatura_cartao(p_mes date, p_vencimento date, p_linhas jsonb,
                                              p_confirmar boolean default false, p_cartao uuid default null) returns uuid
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
  v_cartao  public.cartao;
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
  -- cartão: o escolhido; sem escolha, o único ativo
  if p_cartao is not null then
    select * into v_cartao from public.cartao where id = p_cartao and empresa_id = v_empresa and ativo;
  elsif (select count(*) from public.cartao where empresa_id = v_empresa and ativo) = 1 then
    select * into v_cartao from public.cartao where empresa_id = v_empresa and ativo;
  end if;
  if v_cartao.id is null then
    raise exception 'Escolha o cartão' using errcode = '22023';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_mes);
  -- uma importação por vez (duas abas ao mesmo tempo não duplicam sem aviso)
  perform pg_advisory_xact_lock(hashtext('fatura_cartao:' || v_empresa::text || v_mes::text));
  if not coalesce(p_confirmar, false) and exists (select 1 from public.fatura_cartao f
      where f.empresa_id = v_empresa and f.mes = v_mes and f.cartao_id = v_cartao.id and f.apagado_em is null) then
    raise exception 'A fatura do % de % já foi importada', v_cartao.nome, to_char(v_mes, 'MM/YYYY') using errcode = '23505';
  end if;
  select array_agg(vn.id) into v_ativas from public.van vn where vn.empresa_id = v_empresa and vn.ativa;
  if v_ativas is null then
    raise exception 'Nenhuma van ativa para dividir' using errcode = '22023';
  end if;

  insert into public.fatura_cartao (empresa_id, mes, vencimento, total, lancado_por, cartao_id)
  values (v_empresa, v_mes, p_vencimento, 0.01, auth.uid(), v_cartao.id) returning id into v_fatura;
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
  -- lembretes de importar deste cartão e mês saem do sino
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where cartao_id = v_cartao.id and tipo in ('cartao_importar', 'cartao_importar_atrasada')
    and date_trunc('month', data)::date = v_mes and resolvido_em is null;
  perform set_config('pet.fatura_cartao', '', true);
  return v_fatura;
end $$;
revoke execute on function public.importar_fatura_cartao(date, date, jsonb, boolean, uuid) from public, anon;
grant execute on function public.importar_fatura_cartao(date, date, jsonb, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------- lembretes
create or replace function priv.gerar_avisos_contas(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_n    integer;
  v_f    integer;
  v_c    integer;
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
    and not exists (select 1 from public.aviso a where a.lancamento_id = l.id and a.data = l.vencimento
                    and a.tipo in (m.tipo, 'conta_vence'))
  on conflict do nothing;
  get diagnostics v_n = row_count;

  insert into public.aviso (empresa_id, tipo, data, texto, fatura_cartao_id)
  select f.empresa_id, m.tipo, f.vencimento,
         'Pagar: Fatura do ' || coalesce(ct.nome, 'cartão') || ' ' || to_char(f.mes, 'MM/YYYY') || ' · '
         || priv.mt_reais(f.total) || ' · vence ' || to_char(f.vencimento, 'DD/MM'),
         f.id
  from public.fatura_cartao f
  left join public.cartao ct on ct.id = f.cartao_id
  cross join lateral (select case when f.vencimento <= v_hoje then 'conta_vence' else 'conta_tres_dias' end as tipo) m
  where f.pago_em is null and f.apagado_em is null and f.vencimento - v_hoje <= 3
    and (p_empresa is null or f.empresa_id = p_empresa)
    and not exists (select 1 from public.aviso a where a.fatura_cartao_id = f.id and a.data = f.vencimento
                    and a.tipo in (m.tipo, 'conta_vence'))
  on conflict do nothing;
  get diagnostics v_f = row_count;

  -- importar a fatura: 7 dias antes do vencimento e, se ainda faltar, no vencimento ou depois
  insert into public.aviso (empresa_id, tipo, data, texto, cartao_id)
  select ct.empresa_id, m.tipo, x.venc,
         case m.tipo when 'cartao_importar' then 'Importar a fatura do ' || ct.nome || ' de ' || to_char(x.mes, 'MM/YYYY')
                                                 || ' · vence ' || to_char(x.venc, 'DD/MM')
              else 'Fatura do ' || ct.nome || ' de ' || to_char(x.mes, 'MM/YYYY') || ' venceu em '
                   || to_char(x.venc, 'DD/MM') || ' e ainda não foi importada' end,
         ct.id
  from public.cartao ct
  cross join lateral (select g::date as mes, priv.vencimento_cartao(ct.dia_vencimento, g::date) as venc
                      from generate_series(date_trunc('month', v_hoje) - interval '1 month', date_trunc('month', v_hoje),
                                           interval '1 month') g) x
  cross join lateral (select case when x.venc <= v_hoje then 'cartao_importar_atrasada' else 'cartao_importar' end as tipo) m
  where ct.ativo and x.venc - v_hoje <= 7 and x.venc >= (ct.created_at at time zone 'America/Sao_Paulo')::date
    and (p_empresa is null or ct.empresa_id = p_empresa)
    and not exists (select 1 from public.fatura_cartao f where f.cartao_id = ct.id and f.mes = x.mes and f.apagado_em is null)
  on conflict do nothing;
  get diagnostics v_c = row_count;
  return v_n + v_f + v_c;
end $$;
revoke execute on function priv.gerar_avisos_contas(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- fase de testes (o teste 087 cobra)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('cartao', 'Cartão da empresa', 19, false, true, $d$t.nome || ' · vence dia ' || t.dia_vencimento$d$);
