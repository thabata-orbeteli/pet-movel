-- 0056 · Despesas do mês (T66, etapa 5)
-- Requisito Financeiro: "Despesas: lançadas pelo Carlos em 'Despesas do mês'. Em cada lançamento: dividir pelas
-- 3 vans igualmente, uma van, duas vans igualmente, ou valor específico por van."
-- - lancamento_financeiro: data, mês de referência (dia 1), categoria, descrição, valor, divisão, quem lançou;
--   nunca se apaga a linha: "apagar" marca apagado_em/por e o motivo (como o vale).
-- - lancamento_rateio: quanto do lançamento fica em cada van (a soma = o valor do lançamento).
-- - divisao: 'todas' (todas as vans ativas, igual), 'uma', 'duas' (igual entre as duas), 'por_van' (valores
--   digitados, que precisam somar o total). Centavo da divisão igual na primeira van em ordem de nome.
-- - salvar_lancamento / apagar_lancamento: só admin, numa transação; mês fechado recusa (reabrir libera).
-- Só pelas funções; van e anon não leem nada.
-- Limites: valor até R$ 1.000.000; mês de referência de 24 meses atrás a 36 à frente; data até 400 dias do mês.
-- Van inativa pode ser escolhida em 'uma', 'duas' e 'por_van' (despesa de van que saiu); 'todas' = ativas no
-- lançamento e, ao editar, as mesmas vans de antes. O rateio é refeito ao editar (o log guarda o anterior).
-- PROVISÓRIA (D-086): ver docs/decisoes-pendentes.md.

create table public.lancamento_financeiro (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  data            date not null,
  mes             date not null check (extract(day from mes) = 1),
  categoria_id    uuid not null references public.categoria_gasto(id),
  descricao       text check (length(descricao) <= 300),
  valor           numeric(10,2) not null check (valor > 0),
  divisao         text not null check (divisao in ('todas', 'uma', 'duas', 'por_van')),
  lancado_por     uuid references public.usuario(id),
  apagado_em      timestamptz,
  apagado_por     uuid references public.usuario(id),
  motivo_apagado  text check (length(motivo_apagado) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((apagado_em is null) = (apagado_por is null)),
  check (apagado_em is null or nullif(btrim(motivo_apagado), '') is not null)
);
create index lancamento_financeiro_mes_idx on public.lancamento_financeiro (empresa_id, mes);
select priv.preparar_tabela('public.lancamento_financeiro'::regclass);
select priv.politica_admin('public.lancamento_financeiro'::regclass);
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'categoria_id', 'public.categoria_gasto'::regclass);
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'lancado_por', 'public.usuario'::regclass);
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'apagado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.lancamento_financeiro from authenticated, anon;

create table public.lancamento_rateio (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  lancamento_id   uuid not null references public.lancamento_financeiro(id),
  van_id          uuid not null references public.van(id),
  valor           numeric(10,2) not null check (valor >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (lancamento_id, van_id)
);
select priv.preparar_tabela('public.lancamento_rateio'::regclass);
select priv.politica_admin('public.lancamento_rateio'::regclass);
select priv.fk_empresa('public.lancamento_rateio'::regclass, 'lancamento_id', 'public.lancamento_financeiro'::regclass);
select priv.fk_empresa('public.lancamento_rateio'::regclass, 'van_id', 'public.van'::regclass);
revoke insert, update, delete, truncate on public.lancamento_rateio from authenticated, anon;

-- Divide p_valor igualmente entre as vans (centavo na primeira em ordem de nome)
create function priv.dividir_igual(p_valor numeric, p_vans uuid[]) returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with v as (
    select vn.id, row_number() over (order by vn.nome, vn.id) as ordem, count(*) over () as n
    from public.van vn where vn.id = any(p_vans)
  )
  select id, case when ordem = 1 then p_valor - trunc(p_valor / n, 2) * (n - 1) else trunc(p_valor / n, 2) end
  from v
$$;

-- Salva (p_id nulo = novo) e refaz o rateio. p_vans: as vans escolhidas ('uma', 'duas', 'por_van');
-- p_valores: o valor de cada van, na mesma ordem (só 'por_van'). Devolve o id.
create function public.salvar_lancamento(
  p_id uuid, p_data date, p_mes date, p_categoria uuid, p_descricao text, p_valor numeric,
  p_divisao text, p_vans uuid[] default null, p_valores numeric[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mes     date := date_trunc('month', p_mes)::date;
  v_antigo  public.lancamento_financeiro;
  v_id      uuid;
  v_vans    uuid[];
  v_soma    numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_data is null or v_mes is null then
    raise exception 'Diga a data e o mês de referência' using errcode = '22023';
  end if;
  -- teto também recusa NaN e Infinity (NaN é maior que qualquer número no Postgres)
  if p_valor is null or p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if length(coalesce(p_descricao, '')) > 300 then
    raise exception 'Descrição longa demais (até 300 letras)' using errcode = '22023';
  end if;
  if v_mes < date_trunc('month', priv.hoje())::date - interval '24 months'
     or v_mes > date_trunc('month', priv.hoje())::date + interval '36 months'
     or abs(p_data - v_mes) > 400 then
    raise exception 'Confira a data e o mês de referência' using errcode = '22023';
  end if;
  -- categoria ativa; ao editar, a que o lançamento já tem vale mesmo se foi desativada depois
  if not exists (select 1 from public.categoria_gasto c where c.id = p_categoria and c.empresa_id = v_empresa
                 and (c.ativa or exists (select 1 from public.lancamento_financeiro l
                                         where l.id = p_id and l.empresa_id = v_empresa and l.categoria_id = c.id))) then
    raise exception 'Escolha a categoria' using errcode = '22023';
  end if;
  if p_divisao is null or p_divisao not in ('todas', 'uma', 'duas', 'por_van') then
    raise exception 'Escolha como dividir entre as vans' using errcode = '22023';
  end if;

  -- vans: da empresa, sem repetir
  select array_agg(distinct x) into v_vans from unnest(coalesce(p_vans, '{}'::uuid[])) x;
  if p_divisao <> 'todas' and (coalesce(cardinality(v_vans), 0) <> coalesce(cardinality(p_vans), 0)
      or exists (select 1 from unnest(v_vans) x where not exists
                   (select 1 from public.van vn where vn.id = x and vn.empresa_id = v_empresa))) then
    raise exception 'Escolha vans diferentes desta empresa' using errcode = '22023';
  end if;
  if p_divisao = 'todas' then
    select array_agg(id) into v_vans from public.van where empresa_id = v_empresa and ativa;
    if v_vans is null then
      raise exception 'Nenhuma van ativa para dividir' using errcode = '22023';
    end if;
  elsif p_divisao = 'uma' and coalesce(cardinality(v_vans), 0) <> 1 then
    raise exception 'Escolha uma van' using errcode = '22023';
  elsif p_divisao = 'duas' and coalesce(cardinality(v_vans), 0) <> 2 then
    raise exception 'Escolha duas vans' using errcode = '22023';
  elsif p_divisao = 'por_van' then
    if coalesce(cardinality(p_vans), 0) = 0 or coalesce(cardinality(p_valores), 0) <> cardinality(p_vans)
       or exists (select 1 from unnest(p_valores) x where x is null or x < 0 or x > 1000000 or x <> round(x, 2)) then
      raise exception 'Diga o valor de cada van' using errcode = '22023';
    end if;
    select sum(x) into v_soma from unnest(p_valores) x;
    if v_soma <> p_valor then
      raise exception 'Os valores por van somam R$ %, diferente do total R$ %',
        replace(to_char(v_soma, 'FM999999990.00'), '.', ','), replace(to_char(p_valor, 'FM999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
  end if;

  perform priv.recusar_mes_fechado(v_empresa, v_mes);
  if p_id is null then
    insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, lancado_por)
    values (v_empresa, p_data, v_mes, p_categoria, nullif(btrim(p_descricao), ''), p_valor, p_divisao, auth.uid())
    returning id into v_id;
  else
    select * into v_antigo from public.lancamento_financeiro
    where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
    if v_antigo.id is null then
      raise exception 'Lançamento não encontrado ou apagado' using errcode = 'P0002';
    end if;
    perform priv.recusar_mes_fechado(v_empresa, v_antigo.mes);
    -- 'todas' continua com as vans de quando foi lançado (desativar uma van não muda meses passados)
    if p_divisao = 'todas' and v_antigo.divisao = 'todas' then
      select array_agg(van_id) into v_vans from public.lancamento_rateio where lancamento_id = p_id;
    end if;
    update public.lancamento_financeiro
    set data = p_data, mes = v_mes, categoria_id = p_categoria, descricao = nullif(btrim(p_descricao), ''),
        valor = p_valor, divisao = p_divisao
    where id = p_id;
    -- o rateio é derivado do lançamento: refeito (o log guarda o anterior)
    delete from public.lancamento_rateio where lancamento_id = p_id;
    v_id := p_id;
  end if;

  if p_divisao = 'por_van' then
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, v_id, x.van, x.valor from unnest(p_vans, p_valores) x(van, valor);
  else
    insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
    select v_empresa, v_id, d.van_id, d.valor from priv.dividir_igual(p_valor, v_vans) d;
  end if;
  return v_id;
end $$;

create function public.apagar_lancamento(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_l       public.lancamento_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_l.id is null then
    raise exception 'Lançamento não encontrado ou já apagado' using errcode = 'P0002';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  update public.lancamento_financeiro set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = v_motivo
  where id = p_id;
end $$;

revoke execute on function priv.dividir_igual(numeric, uuid[]) from public, anon, authenticated;
revoke execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[]),
  public.apagar_lancamento(uuid, text) from public, anon;
grant execute on function public.salvar_lancamento(uuid, date, date, uuid, text, numeric, text, uuid[], numeric[]),
  public.apagar_lancamento(uuid, text) to authenticated;
