-- 0146 · Sócios com pró-labore próprio (U33; requisitos Financeiro → "Meta, retirada e capital de giro" → Sócios)
-- Só o administrador (politica_admin; funções com priv.is_admin). A van não lê nada disso.
-- - socio: nome, CPF (opcional, só dígitos, validado), pró-labore, retirada padrão, ativo.
--   O que estava em retirada_config passa para um sócio inicial ("Sócio"; o Carlos troca o nome e põe o CPF) e a
--   tabela retirada_config sai.
-- - retirada_socio_mes: a retirada confirmada de cada sócio no mês (valor, pró-labore e distribuição congelados).
--   retirada_mes continua sendo o total do mês (soma dos sócios): Capital Pet, fluxo de caixa, histórico e
--   "Resultado por van" seguem lendo dela, sem mudança.
-- - Sugestão: total = soma das retiradas padrão dos sócios ativos, ou o resultado se for menor (zero se negativo);
--   cada sócio recebe a parte proporcional à retirada padrão dele (o centavo do arredondamento fica no último).
--   PROVISÓRIA (D-165).
-- - confirmar_retirada_socio(mes, sócio, valor): nulo = "Peguei isso" (a sugestão do sócio). Pró-labore = o do
--   sócio, ou o valor retirado se for menor; o resto é distribuição de lucros. confirmar_retirada(mes, valor) continua
--   valendo quando há um sócio ativo só.
-- - Extrato: o sócio é reconhecido pelo CPF cadastrado (a Caixa mostra o CPF mascarado, ***.123.456-**: confere os
--   dígitos visíveis). Pix para ele = pró-labore quando o valor é o pró-labore dele, senão retirada.

-- ---------------------------------------------------------------- CPF
create function priv.cpf_valido(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  d  int[];
  s  int;
  r1 int;
  r2 int;
begin
  if p is null or p !~ '^\d{11}$' or p ~ '^(\d)\1{10}$' then
    return false;
  end if;
  d := array(select substr(p, i, 1)::int from generate_series(1, 11) i);
  s := 0;
  for i in 1..9 loop s := s + d[i] * (11 - i); end loop;
  r1 := (s * 10) % 11 % 10;
  s := 0;
  for i in 1..10 loop s := s + d[i] * (12 - i); end loop;
  r2 := (s * 10) % 11 % 10;
  return r1 = d[10] and r2 = d[11];
end $$;

-- O CPF do extrato (completo ou mascarado, ex.: ***.123.456-**) bate com o CPF cadastrado (11 dígitos)?
create function priv.cpf_confere(p_extrato text, p_cpf text) returns boolean
language sql immutable set search_path = '' as $$
  select p_cpf is not null and m ~ '^[0-9*]{11}$' and m ~ '[0-9]{3}' and p_cpf ~ ('^' || replace(m, '*', '.') || '$')
  from (select regexp_replace(coalesce(p_extrato, ''), '[^0-9*]', '', 'g') as m) x
$$;

-- ---------------------------------------------------------------- sócios
create table public.socio (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  nome            text not null check (btrim(nome) <> '' and length(nome) <= 120),
  cpf             text check (cpf is null or priv.cpf_valido(cpf)),
  pro_labore      numeric(12,2) check (pro_labore >= 0),
  retirada_padrao numeric(12,2) check (retirada_padrao >= 0),
  ativo           boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (empresa_id, cpf)
);
select priv.preparar_tabela('public.socio'::regclass);
select priv.politica_admin('public.socio'::regclass);

create table public.retirada_socio_mes (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  mes            date not null check (extract(day from mes) = 1),
  socio_id       uuid not null references public.socio(id),
  valor          numeric(12,2) not null check (valor >= 0),
  pro_labore     numeric(12,2) not null check (pro_labore >= 0 and pro_labore <= valor),
  sugerida       numeric(12,2),
  confirmado_por uuid references public.usuario(id),
  confirmado_em  timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (empresa_id, mes, socio_id)
);
select priv.preparar_tabela('public.retirada_socio_mes'::regclass);
select priv.politica_admin('public.retirada_socio_mes'::regclass);
select priv.fk_empresa('public.retirada_socio_mes'::regclass, 'socio_id', 'public.socio'::regclass);
select priv.fk_empresa('public.retirada_socio_mes'::regclass, 'confirmado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.retirada_socio_mes from authenticated, anon;

-- o que havia em retirada_config vira o sócio inicial; as retiradas já confirmadas passam para ele
insert into public.socio (empresa_id, nome, pro_labore, retirada_padrao)
select e.id, 'Sócio', c.pro_labore, c.retirada_padrao
from public.empresa e
left join public.retirada_config c on c.empresa_id = e.id
where c.id is not null or exists (select 1 from public.retirada_mes r where r.empresa_id = e.id);

insert into public.retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore, sugerida, confirmado_por, confirmado_em)
select r.empresa_id, r.mes, s.id, r.valor, r.pro_labore, r.sugerida, r.confirmado_por, r.confirmado_em
from public.retirada_mes r
join public.socio s on s.empresa_id = r.empresa_id;

delete from priv.modo_teste_tipo where tabela = 'retirada_config';
drop table public.retirada_config;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('socio', 'Sócio', 18, false, true,
  $d$t.nome || ' · pró-labore ' || priv.mt_reais(t.pro_labore) || ' · padrão ' || priv.mt_reais(t.retirada_padrao)$d$),
('retirada_socio_mes', 'Retirada do mês por sócio', 56, true, false,
  $d$to_char(t.mes, 'MM/YYYY') || ' · ' || priv.mt_reais(t.valor)$d$);

-- ---------------------------------------------------------------- sugestão por sócio
-- Sócios ativos (e os inativos com retirada confirmada no mês), com a sugestão de cada um.
create function priv.retirada_socios(p_empresa uuid, p_mes date, p_resultado numeric)
returns table (socio_id uuid, nome text, cpf text, ativo boolean, pro_labore numeric, retirada_padrao numeric,
               sugerida numeric, ordem bigint)
language sql stable set search_path = '' as $$
  with s as (
    select so.id, so.nome, so.cpf, so.ativo, so.pro_labore, so.retirada_padrao,
           row_number() over (order by so.nome, so.id) as ordem
    from public.socio so
    where so.empresa_id = p_empresa
      and (so.ativo or exists (select 1 from public.retirada_socio_mes r
                               where r.socio_id = so.id and r.mes = p_mes))
  ),
  t as (
    select coalesce(sum(s.retirada_padrao) filter (where s.ativo), 0) as padrao,
           count(*) filter (where s.ativo and s.retirada_padrao is not null) as n
    from s
  ),
  b as (
    select s.*, t.padrao, t.n,
           case when s.ativo and s.retirada_padrao is not null and t.n > 0 then
             case when t.padrao = 0 then 0
                  else round(s.retirada_padrao * greatest(0, least(t.padrao, p_resultado)) / t.padrao, 2) end
           end as bruto,
           max(s.ordem) filter (where s.ativo and s.retirada_padrao is not null) over () as ultimo
    from s, t
  )
  select b.id, b.nome, b.cpf, b.ativo, b.pro_labore, b.retirada_padrao,
         case when b.bruto is null then null
              when b.ordem = b.ultimo then greatest(0, least(b.padrao, p_resultado))
                                           - coalesce(sum(b.bruto) filter (where b.ordem <> b.ultimo) over (), 0)
              else b.bruto end,
         b.ordem
  from b
$$;
revoke execute on function priv.retirada_socios(uuid, date, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------- resumo do mês (com os sócios)
create or replace function public.retirada_mes_resumo(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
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
             'valor', rs.valor, 'pro_labore', rs.pro_labore, 'distribuicao', rs.valor - rs.pro_labore,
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
      'valor', v_ret.valor, 'pro_labore', v_ret.pro_labore, 'distribuicao', v_ret.valor - v_ret.pro_labore,
      'sugerida', v_ret.sugerida, 'confirmado_em', v_ret.confirmado_em) end,
    'capital_pet', case when v_ret.id is not null then v_result - v_ret.valor end,
    'capital_acumulado', case when v_meses > 0 then v_acum end, 'meses_confirmados', v_meses,
    'vans', v_vans);
end $$;

-- ---------------------------------------------------------------- confirmar por sócio
create function public.confirmar_retirada_socio(p_mes date, p_socio uuid, p_valor numeric default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_s       record;
  v_valor   numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if p_valor is not null and p_valor < 0 then
    raise exception 'A retirada não pode ser negativa' using errcode = '22023';
  end if;
  select * into v_s
  from priv.retirada_socios(v_empresa, v_ini, (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric) s
  where s.socio_id = p_socio;
  if v_s.socio_id is null then
    raise exception 'Sócio não encontrado ou inativo' using errcode = '22023';
  end if;
  v_valor := round(coalesce(p_valor, v_s.sugerida), 2);
  if v_valor is null then
    raise exception 'Sem retirada padrão para %: digite quanto pegou', v_s.nome using errcode = '22023';
  end if;
  insert into public.retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore, sugerida, confirmado_por, confirmado_em)
  values (v_empresa, v_ini, p_socio, v_valor, least(coalesce(v_s.pro_labore, 0), v_valor), v_s.sugerida, auth.uid(), now())
  on conflict (empresa_id, mes, socio_id) do update set
    valor = excluded.valor, pro_labore = excluded.pro_labore, sugerida = excluded.sugerida,
    confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;

  -- o total do mês é a soma dos sócios
  insert into public.retirada_mes (empresa_id, mes, valor, pro_labore, sugerida, confirmado_por, confirmado_em)
  select v_empresa, v_ini, sum(r.valor), sum(r.pro_labore), sum(r.sugerida), auth.uid(), now()
  from public.retirada_socio_mes r where r.empresa_id = v_empresa and r.mes = v_ini
  on conflict (empresa_id, mes) do update set
    valor = excluded.valor, pro_labore = excluded.pro_labore, sugerida = excluded.sugerida,
    confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  return public.retirada_mes_resumo(v_ini);
end $$;

-- Atalho de antes: vale quando há um sócio ativo só.
create or replace function public.confirmar_retirada(p_mes date, p_valor numeric default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select array_agg(s.id) into v_ids from public.socio s where s.empresa_id = priv.empresa_id() and s.ativo;
  if v_ids is null then
    raise exception 'Cadastre o sócio em Cadastros › Sócios' using errcode = '22023';
  end if;
  if cardinality(v_ids) > 1 then
    raise exception 'Há mais de um sócio: confirme a retirada de cada um' using errcode = '22023';
  end if;
  return public.confirmar_retirada_socio(p_mes, v_ids[1], p_valor);
end $$;

revoke execute on function public.confirmar_retirada_socio(date, uuid, numeric) from public, anon;
grant execute on function public.confirmar_retirada_socio(date, uuid, numeric) to authenticated;

-- ---------------------------------------------------------------- extrato: sócio pelo CPF
create or replace function priv.extrato_tipo(p_empresa uuid, p_valor numeric, p_historico text, p_cpf text, p_nome text)
returns text
language plpgsql stable set search_path = '' as $$
declare
  v_regra text;
  v_h     text := upper(coalesce(p_historico, ''));
  v_n     text := upper(coalesce(p_nome, ''));
  v_socio uuid;
  v_pl    numeric;
begin
  select r.tipo into v_regra from public.extrato_regra r
  where r.empresa_id = p_empresa and r.pessoa = priv.extrato_pessoa(p_cpf, p_nome);
  if v_regra is null or v_regra = 'socio' then
    -- sócio pelo CPF cadastrado (um só que bata)
    select (array_agg(s.id))[1], (array_agg(s.pro_labore))[1] into v_socio, v_pl
    from public.socio s
    where s.empresa_id = p_empresa and s.ativo and priv.cpf_confere(p_cpf, s.cpf)
    having count(*) = 1;
  end if;
  if v_regra = 'socio' or v_socio is not null then
    if p_valor > 0 then return 'socio_aporte'; end if;
    if v_socio is not null then
      return case when v_pl is not null and -p_valor = v_pl then 'pro_labore' else 'retirada_socio' end;
    end if;
    return case when exists (select 1 from public.socio s where s.empresa_id = p_empresa and s.ativo
                             and s.pro_labore = -p_valor) then 'pro_labore' else 'retirada_socio' end;
  end if;
  if v_regra is not null then
    if p_valor > 0 and v_regra in ('cliente', 'deposito', 'devolucao', 'outra_entrada') then return v_regra; end if;
    if p_valor < 0 and v_regra in ('fornecedor', 'prestador', 'cartao', 'imposto', 'banco', 'outra_saida') then
      return v_regra;
    end if;
  end if;
  if v_h like 'DEVOLUCAO%' or v_h like 'DEVOL%PIX%' then return case when p_valor > 0 then 'devolucao' else 'outra_saida' end; end if;
  if p_valor > 0 then
    return case when v_h like '%DEPOSITO%' then 'deposito' else 'cliente' end;
  end if;
  if v_n like '%CARTOES%' or v_n like '%CARTAO%' then return 'cartao'; end if;
  if v_h like '%ORGAO GOVERNO%' or v_h like '%DARF%' or v_h like '%GPS%' or v_n like '%RECEITA FEDERAL%'
     or v_n like '%MUNICIPIO%' or v_n like '%PREFEITURA%' then return 'imposto'; end if;
  if v_h ~ '(CESTA|TARIFA|EMPREST|CAPITALIZ|JUROS|IOF|ENCARGO|SEGURO)' then return 'banco'; end if;
  if exists (select 1 from public.fornecedor f where f.empresa_id = p_empresa and f.cnpj = priv.so_digitos(p_cpf)) then
    return 'fornecedor';
  end if;
  return 'outra_saida';
end $$;

-- cpf_valido fica executável (é usada na checagem da tabela); cpf_confere não
revoke execute on function priv.cpf_confere(text, text) from public, anon, authenticated;
