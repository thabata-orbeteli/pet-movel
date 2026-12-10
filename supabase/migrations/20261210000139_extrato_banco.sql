-- 0139 · Extrato da conta PJ (Caixa) para o contador (U28; requisitos Financeiro → "Extrato do banco")
-- Só o administrador (tabelas com politica_admin e sem escrita direta; funções com priv.is_admin). A van não lê nada.
-- - extrato_linha: cada movimento do extrato (sem as linhas "SALDO DIA"). O mês da linha é o da Data Movimento (a
--   Caixa filtra pela data de lançamento: o arquivo de novembro traz os Pix de 31/10 lançados em 03/11). A mesma
--   linha vinda em dois arquivos não duplica: chave = data movimento | documento | valor | CPF/CNPJ | nome | n-ésima
--   igual no arquivo.
-- - tipo da linha: entradas (cliente, socio_aporte, socio_estorno, deposito, devolucao, outra_entrada) e saídas
--   (fornecedor, prestador, cartao, pro_labore, retirada_socio, imposto, banco, outra_saida).
-- - extrato_regra: o que o Carlos ensinou para cada pessoa (CPF/CNPJ + nome): tipo, prestador ou fornecedor. Vale
--   para as próximas importações.
-- - extrato_vinculo: a linha do banco ligada ao que já está lançado no sistema (despesa paga, semana do prestador,
--   vale, fatura do cartão). Uma linha pode ter vários (Pix do prestador = semana + despesa da pilha); cada
--   lançamento só pode estar em uma linha.
-- - Ligação automática na importação: fatura do cartão pelo total (compras − estornos); despesa pelo CNPJ do
--   fornecedor (ou o fornecedor da regra) e valor, perto da data do pagamento; semana ou vale do prestador da regra
--   pelo valor; e, sem CNPJ, despesa paga com o mesmo valor no mesmo dia se for a única.
-- - Sócio: Pix para ele = pró-labore quando o valor é o pró-labore cadastrado (retirada_config), senão retirada;
--   Pix dele para a empresa = empréstimo/aporte (o Carlos troca para estorno se for).
-- - NF da linha: a digitada, senão a dos lançamentos ligados ("Recibo" para fornecedor que manda recibo); sem NF e
--   sem justificativa = pendente (fornecedor, prestador, outra saída).
-- PROVISÓRIA (D-160): ver docs/decisoes-pendentes.md.

create table public.extrato_linha (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  mes              date not null check (extract(day from mes) = 1),
  data_lancamento  date not null,
  data_movimento   date not null,
  historico        text not null check (length(historico) <= 120),
  documento        text check (length(documento) <= 40),
  valor            numeric(12,2) not null check (valor <> 0),
  saldo            numeric(12,2),
  cpf_cnpj         text check (length(cpf_cnpj) <= 30),
  nome             text check (length(nome) <= 160),
  chave            text not null,
  ordem            integer not null default 0,
  tipo             text not null check (tipo in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao',
                     'outra_entrada', 'fornecedor', 'prestador', 'cartao', 'pro_labore', 'retirada_socio', 'imposto',
                     'banco', 'outra_saida')),
  nf               text check (length(nf) <= 60),
  justificativa    text check (length(justificativa) <= 300),
  importado_por    uuid references public.usuario(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (empresa_id, chave),
  check (mes = date_trunc('month', data_movimento)::date),
  check ((valor > 0) = (tipo in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao', 'outra_entrada')))
);
create index extrato_linha_mes_idx on public.extrato_linha (empresa_id, mes);
select priv.preparar_tabela('public.extrato_linha'::regclass);
select priv.politica_admin('public.extrato_linha'::regclass);
select priv.fk_empresa('public.extrato_linha'::regclass, 'importado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.extrato_linha from authenticated, anon;

create table public.extrato_regra (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default priv.empresa_id() references public.empresa(id),
  pessoa        text not null,                     -- CPF/CNPJ | NOME (como vem do banco)
  tipo          text not null check (tipo in ('cliente', 'socio', 'deposito', 'devolucao', 'outra_entrada',
                  'fornecedor', 'prestador', 'cartao', 'imposto', 'banco', 'outra_saida')),
  prestador_id  uuid references public.prestador(id),
  fornecedor_id uuid references public.fornecedor(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (empresa_id, pessoa)
);
select priv.preparar_tabela('public.extrato_regra'::regclass);
select priv.politica_admin('public.extrato_regra'::regclass);
select priv.fk_empresa('public.extrato_regra'::regclass, 'prestador_id', 'public.prestador'::regclass);
select priv.fk_empresa('public.extrato_regra'::regclass, 'fornecedor_id', 'public.fornecedor'::regclass);
revoke insert, update, delete, truncate on public.extrato_regra from authenticated, anon;

create table public.extrato_vinculo (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null default priv.empresa_id() references public.empresa(id),
  linha_id             uuid not null references public.extrato_linha(id),
  lancamento_id        uuid unique references public.lancamento_financeiro(id),
  semana_pagamento_id  uuid unique references public.semana_pagamento(id),
  vale_id              uuid unique references public.vale(id),
  fatura_cartao_id     uuid unique references public.fatura_cartao(id),
  valor                numeric(12,2) not null,
  automatico           boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (num_nonnulls(lancamento_id, semana_pagamento_id, vale_id, fatura_cartao_id) = 1)
);
create index extrato_vinculo_linha_idx on public.extrato_vinculo (linha_id);
select priv.preparar_tabela('public.extrato_vinculo'::regclass);
select priv.politica_admin('public.extrato_vinculo'::regclass);
select priv.fk_empresa('public.extrato_vinculo'::regclass, 'linha_id', 'public.extrato_linha'::regclass);
select priv.fk_empresa('public.extrato_vinculo'::regclass, 'lancamento_id', 'public.lancamento_financeiro'::regclass);
select priv.fk_empresa('public.extrato_vinculo'::regclass, 'semana_pagamento_id', 'public.semana_pagamento'::regclass);
select priv.fk_empresa('public.extrato_vinculo'::regclass, 'vale_id', 'public.vale'::regclass);
select priv.fk_empresa('public.extrato_vinculo'::regclass, 'fatura_cartao_id', 'public.fatura_cartao'::regclass);
revoke insert, update, delete, truncate on public.extrato_vinculo from authenticated, anon;

-- ---------------------------------------------------------------- apoio
create function priv.extrato_pessoa(p_cpf text, p_nome text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(btrim(p_cpf), '') || '|' || upper(regexp_replace(btrim(coalesce(p_nome, '')), '\s+', ' ', 'g'))
$$;

create function priv.so_digitos(p text) returns text
language sql immutable set search_path = '' as $$ select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') $$;

-- Tudo do sistema que pode aparecer no extrato: despesas pagas por fora do cartão e do caixa da van (pagas, ou
-- ainda não pagas com vencimento na janela), semanas pagas, vales do Carlos e faturas do cartão.
create function priv.extrato_itens(p_empresa uuid, p_ini date, p_fim date)
returns table (tipo text, id uuid, data date, pago boolean, valor numeric, descricao text, pessoa text, nf text,
               prestador_id uuid, fornecedor_id uuid, cnpj text, recibo boolean, linha_id uuid)
language sql stable set search_path = '' as $$
  select 'lancamento', l.id, coalesce(l.pago_em, l.vencimento, l.data), l.pago_em is not null, l.valor,
         coalesce(nullif(btrim(l.descricao), ''), cg.nome), fo.nome, nullif(btrim(l.nf), ''), null::uuid, l.fornecedor_id,
         fo.cnpj, coalesce(fo.usa_recibo, false), v.linha_id
  from public.lancamento_financeiro l
  left join public.fornecedor fo on fo.id = l.fornecedor_id
  left join public.categoria_gasto cg on cg.id = l.categoria_id
  left join public.extrato_vinculo v on v.lancamento_id = l.id
  where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.fatura_cartao_id is null
    and coalesce(l.forma_pagamento, '') not in ('cartao', 'dinheiro')
    and coalesce(l.pago_em, l.vencimento) >= p_ini and coalesce(l.pago_em, l.vencimento) < p_fim
  union all
  select 'semana', s.id, (s.pago_em at time zone 'America/Sao_Paulo')::date, true,
         round((s.congelado ->> 'total')::numeric, 2), 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), p.nome, null,
         s.prestador_id, null, null, false, v.linha_id
  from public.semana_pagamento s
  join public.prestador p on p.id = s.prestador_id
  left join public.extrato_vinculo v on v.semana_pagamento_id = s.id
  where s.empresa_id = p_empresa and s.pago_em is not null and (s.congelado ->> 'total')::numeric > 0
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= p_ini
    and (s.pago_em at time zone 'America/Sao_Paulo')::date < p_fim
  union all
  select 'vale', va.id, va.data, true, va.valor, 'Vale (adiantamento)', p.nome, null, va.prestador_id, null, null, false,
         v.linha_id
  from public.vale va
  join public.prestador p on p.id = va.prestador_id
  left join public.extrato_vinculo v on v.vale_id = va.id
  where va.empresa_id = p_empresa and va.apagado_em is null and va.origem = 'carlos'
    and va.data >= p_ini and va.data < p_fim
  union all
  select 'fatura', f.id, coalesce(f.pago_em, f.vencimento), f.pago_em is not null, f.total,
         'Fatura do cartão ' || to_char(f.mes, 'MM/YYYY') || coalesce(' · ' || c.nome, ''), 'Cartão', null, null, null,
         null, false, v.linha_id
  from public.fatura_cartao f
  left join public.cartao c on c.id = f.cartao_id
  left join public.extrato_vinculo v on v.fatura_cartao_id = f.id
  where f.empresa_id = p_empresa and f.apagado_em is null
    and coalesce(f.pago_em, f.vencimento) >= p_ini and coalesce(f.pago_em, f.vencimento) < p_fim
$$;

-- Tipo inicial de uma linha: regra da pessoa, histórico, CNPJ de fornecedor; senão cliente (entrada) ou outra saída.
create function priv.extrato_tipo(p_empresa uuid, p_valor numeric, p_historico text, p_cpf text, p_nome text)
returns text
language plpgsql stable set search_path = '' as $$
declare
  v_regra text;
  v_h     text := upper(coalesce(p_historico, ''));
  v_n     text := upper(coalesce(p_nome, ''));
  v_pl    numeric;
begin
  select r.tipo into v_regra from public.extrato_regra r
  where r.empresa_id = p_empresa and r.pessoa = priv.extrato_pessoa(p_cpf, p_nome);
  if v_regra = 'socio' then
    if p_valor > 0 then return 'socio_aporte'; end if;
    select c.pro_labore into v_pl from public.retirada_config c where c.empresa_id = p_empresa;
    return case when v_pl is not null and -p_valor = v_pl then 'pro_labore' else 'retirada_socio' end;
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

-- Liga sozinho as linhas de saída ainda sem ligação do mês (só quando há um candidato só).
create function priv.extrato_ligar(p_empresa uuid, p_mes date) returns integer
language plpgsql set search_path = '' as $$
declare
  r        record;
  v_item   record;
  v_regra  record;
  v_n      integer := 0;
  v_qtd    integer;
  v_ini    date := p_mes - 10;
  v_fim    date := (p_mes + interval '1 month')::date + 10;
begin
  for r in
    select l.* from public.extrato_linha l
    where l.empresa_id = p_empresa and l.mes = p_mes and l.valor < 0
      and l.tipo in ('fornecedor', 'prestador', 'cartao', 'outra_saida', 'imposto')
      and not exists (select 1 from public.extrato_vinculo v where v.linha_id = l.id)
    order by l.data_movimento, l.ordem
  loop
    select g.prestador_id, g.fornecedor_id into v_regra from public.extrato_regra g
    where g.empresa_id = p_empresa and g.pessoa = priv.extrato_pessoa(r.cpf_cnpj, r.nome);

    with c as (
      select i.* from priv.extrato_itens(p_empresa, v_ini, v_fim) i
      where i.linha_id is null and i.valor = -r.valor and (
        (r.tipo = 'cartao' and i.tipo = 'fatura' and abs(i.data - r.data_movimento) <= 10)
        or (i.tipo = 'lancamento' and abs(i.data - r.data_movimento) <= 5
            and (i.cnpj = priv.so_digitos(r.cpf_cnpj) or i.fornecedor_id = v_regra.fornecedor_id))
        or (i.tipo in ('semana', 'vale') and i.prestador_id = v_regra.prestador_id and abs(i.data - r.data_movimento) <= 5)
        or (i.tipo = 'lancamento' and i.pago and i.data = r.data_movimento and r.tipo <> 'cartao')
      )
      -- o que casa pelo CNPJ ou pela regra vem antes do que casa só pelo valor e dia
      order by case when i.cnpj = priv.so_digitos(r.cpf_cnpj) or i.fornecedor_id = v_regra.fornecedor_id
                         or i.prestador_id = v_regra.prestador_id or i.tipo = 'fatura' then 0 else 1 end,
               abs(i.data - r.data_movimento)
    )
    select count(*) over () as qtd, c.* into v_item from c limit 1;

    if v_item.id is null then continue; end if;
    -- só pelo valor e dia: precisa ser o único candidato
    if v_item.tipo = 'lancamento' and coalesce(v_item.cnpj, '') <> coalesce(priv.so_digitos(r.cpf_cnpj), '')
       and v_item.fornecedor_id is distinct from v_regra.fornecedor_id and v_item.qtd > 1 then
      continue;
    end if;

    insert into public.extrato_vinculo (empresa_id, linha_id, lancamento_id, semana_pagamento_id, vale_id,
                                        fatura_cartao_id, valor, automatico)
    values (p_empresa, r.id,
            case when v_item.tipo = 'lancamento' then v_item.id end,
            case when v_item.tipo = 'semana' then v_item.id end,
            case when v_item.tipo = 'vale' then v_item.id end,
            case when v_item.tipo = 'fatura' then v_item.id end,
            v_item.valor, true);
    update public.extrato_linha set tipo = case v_item.tipo when 'fatura' then 'cartao'
                                                  when 'lancamento' then case when tipo = 'imposto' then 'imposto' else 'fornecedor' end
                                                  else 'prestador' end
    where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- NF da linha: a digitada; senão a dos lançamentos ligados; "Recibo" quando o fornecedor manda recibo.
create function priv.extrato_nf(p_linha uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(l.nf), '') from public.extrato_linha l where l.id = p_linha),
    (select string_agg(distinct coalesce(nullif(btrim(lf.nf), ''), case when fo.usa_recibo then 'Recibo' end), ', ')
     from public.extrato_vinculo v
     join public.lancamento_financeiro lf on lf.id = v.lancamento_id
     left join public.fornecedor fo on fo.id = lf.fornecedor_id
     where v.linha_id = p_linha
       -- Pix do prestador com uma compra junto (a pilha): a NF é a do prestador, digitada
       and not exists (select 1 from public.extrato_vinculo p where p.linha_id = p_linha
                       and (p.semana_pagamento_id is not null or p.vale_id is not null))))
$$;

create function priv.extrato_rotulo(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case p_tipo when 'pro_labore' then 'Pró-Labore' when 'retirada_socio' then 'Retirada Sócio'
    when 'socio_aporte' then 'Empréstimo' when 'socio_estorno' then 'Estorno' when 'cartao' then 'Planilha Cartões'
    when 'imposto' then 'Imposto' when 'banco' then 'Banco' when 'deposito' then 'Depósito'
    when 'devolucao' then 'Devolução' end
$$;

create function priv.extrato_pendente(p_tipo text, p_nf text, p_justificativa text) returns boolean
language sql immutable set search_path = '' as $$
  select p_tipo in ('fornecedor', 'prestador', 'outra_saida') and p_nf is null and nullif(btrim(p_justificativa), '') is null
$$;

-- ---------------------------------------------------------------- importar
-- p_linhas: [{data_lancamento, data_movimento, historico, documento, valor, saldo, cpf_cnpj, nome, nf?, tipo?}] na
-- ordem do arquivo, já sem "SALDO DIA" (nf e tipo vêm da planilha antiga com a coluna NF). Linha repetida (de outro arquivo) é ignorada. Liga sozinho o que der.
create function public.importar_extrato(p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_total   integer;
  v_novas   integer;
  v_mes     date;
  v_ligadas integer := 0;
  v_meses   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'O arquivo não tem nenhum movimento' using errcode = '22023';
  end if;

  drop table if exists _ext;
  create temporary table _ext on commit drop as
  select x.ordem::integer as ordem, (x.e ->> 'data_lancamento')::date as data_lancamento,
         (x.e ->> 'data_movimento')::date as data_movimento, btrim(x.e ->> 'historico') as historico,
         nullif(btrim(x.e ->> 'documento'), '') as documento, (x.e ->> 'valor')::numeric(12,2) as valor,
         (x.e ->> 'saldo')::numeric(12,2) as saldo, nullif(btrim(x.e ->> 'cpf_cnpj'), '') as cpf_cnpj,
         nullif(regexp_replace(btrim(x.e ->> 'nome'), '\s+', ' ', 'g'), '') as nome,
         left(nullif(btrim(x.e ->> 'nf'), ''), 60) as nf, nullif(btrim(x.e ->> 'tipo'), '') as tipo
  from jsonb_array_elements(p_linhas) with ordinality x(e, ordem);

  if exists (select 1 from _ext where data_movimento is null or data_lancamento is null or valor is null
                                   or coalesce(historico, '') = '') then
    raise exception 'Linha do extrato sem data, histórico ou valor' using errcode = '22023';
  end if;
  delete from _ext where valor = 0;
  -- tipo sugerido pelo arquivo (planilha antiga com a coluna NF: "Pró-Labore", "Retirada Sócio"…) só se servir
  update _ext set tipo = null
  where tipo is not null and (tipo not in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao',
      'outra_entrada', 'fornecedor', 'prestador', 'cartao', 'pro_labore', 'retirada_socio', 'imposto', 'banco', 'outra_saida')
    or (valor > 0) <> (tipo in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao', 'outra_entrada')));
  -- e ensina quem é quem (sem desfazer o que o Carlos já ensinou)
  insert into public.extrato_regra (empresa_id, pessoa, tipo)
  select distinct on (priv.extrato_pessoa(e.cpf_cnpj, e.nome)) v_empresa, priv.extrato_pessoa(e.cpf_cnpj, e.nome),
         case when e.tipo in ('socio_aporte', 'socio_estorno', 'pro_labore', 'retirada_socio') then 'socio' else e.tipo end
  from _ext e where e.tipo is not null and (e.cpf_cnpj is not null or e.nome is not null)
  order by priv.extrato_pessoa(e.cpf_cnpj, e.nome), e.ordem
  on conflict (empresa_id, pessoa) do nothing;
  select count(*) into v_total from _ext;

  with base as (
    select e.*, e.data_movimento::text || '|' || coalesce(e.documento, '') || '|' || e.valor::text || '|'
                || priv.extrato_pessoa(e.cpf_cnpj, e.nome) as b
    from _ext e
  ),
  numeradas as (
    select b.*, b.b || '#' || row_number() over (partition by b.b order by b.ordem) as chave from base b
  ),
  ins as (
    insert into public.extrato_linha (empresa_id, mes, data_lancamento, data_movimento, historico, documento, valor,
                                      saldo, cpf_cnpj, nome, chave, ordem, tipo, nf, importado_por)
    select v_empresa, date_trunc('month', n.data_movimento)::date, n.data_lancamento, n.data_movimento, n.historico,
           n.documento, n.valor, n.saldo, n.cpf_cnpj, n.nome, n.chave, n.ordem,
           coalesce(n.tipo, priv.extrato_tipo(v_empresa, n.valor, n.historico, n.cpf_cnpj, n.nome)), n.nf, auth.uid()
    from numeradas n
    on conflict (empresa_id, chave) do nothing
    returning mes
  )
  select count(*), coalesce(jsonb_agg(distinct mes), '[]'::jsonb) into v_novas, v_meses from ins;

  for v_mes in select (m #>> '{}')::date from jsonb_array_elements(v_meses) m loop
    v_ligadas := v_ligadas + priv.extrato_ligar(v_empresa, v_mes);
  end loop;

  return jsonb_build_object('novas', v_novas, 'repetidas', v_total - v_novas, 'ligadas', v_ligadas,
                            'meses', v_meses);
end $$;

-- ---------------------------------------------------------------- o mês
create function public.extrato_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_linhas  jsonb;
  v_itens   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;

  with ls as (
    select l.*, priv.extrato_nf(l.id) as nf_efetiva from public.extrato_linha l
    where l.empresa_id = v_empresa and l.mes = v_ini
  ),
  it as materialized (
    select i.* from priv.extrato_itens(v_empresa, '2000-01-01', '2100-01-01') i
    where i.linha_id in (select ls.id from ls)
  ),
  vinc as (
    select v.linha_id, jsonb_agg(jsonb_build_object(
             'tipo', it.tipo, 'id', it.id, 'data', it.data, 'valor', v.valor, 'descricao', it.descricao,
             'pessoa', it.pessoa, 'nf', it.nf, 'automatico', v.automatico) order by it.data) as lista
    from public.extrato_vinculo v
    join it on it.id = coalesce(v.lancamento_id, v.semana_pagamento_id, v.vale_id, v.fatura_cartao_id)
    group by v.linha_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'data_lancamento', l.data_lancamento, 'data_movimento', l.data_movimento,
           'historico', l.historico, 'documento', l.documento, 'valor', l.valor, 'saldo', l.saldo,
           'cpf_cnpj', l.cpf_cnpj, 'nome', l.nome, 'tipo', l.tipo, 'nf', l.nf, 'nf_efetiva', l.nf_efetiva,
           'justificativa', l.justificativa, 'rotulo', priv.extrato_rotulo(l.tipo),
           'pendente', priv.extrato_pendente(l.tipo, l.nf_efetiva, l.justificativa),
           'vinculos', coalesce(vc.lista, '[]'::jsonb))
           order by l.data_movimento, l.ordem), '[]'::jsonb)
  into v_linhas
  from ls l left join vinc vc on vc.linha_id = l.id;

  -- o que está no sistema e ainda não ligou a nenhuma linha (para ligar à mão e para a conferência)
  select coalesce(jsonb_agg(jsonb_build_object(
           'tipo', i.tipo, 'id', i.id, 'data', i.data, 'pago', i.pago, 'valor', i.valor, 'descricao', i.descricao,
           'pessoa', i.pessoa, 'nf', i.nf, 'no_mes', i.pago and i.data >= v_ini and i.data < v_fim)
           order by i.data, i.pessoa), '[]'::jsonb)
  into v_itens
  from priv.extrato_itens(v_empresa, v_ini - 31, v_fim + 31) i
  where i.linha_id is null;

  return jsonb_build_object(
    'mes', v_ini,
    'linhas', v_linhas,
    'sem_ligacao', v_itens,
    'resumo', (select jsonb_build_object(
      'entradas', coalesce(sum(l.valor) filter (where l.valor > 0), 0),
      'saidas', coalesce(-sum(l.valor) filter (where l.valor < 0), 0),
      'clientes', coalesce(sum(l.valor) filter (where l.tipo = 'cliente'), 0),
      'pendentes', count(*) filter (where priv.extrato_pendente(l.tipo, priv.extrato_nf(l.id), l.justificativa)),
      'dinheiro_vans', (select coalesce(sum(p.valor), 0) from public.pagamento p
                        where p.empresa_id = v_empresa and p.origem = 'van' and p.estornado_em is null
                          and p.data >= v_ini and p.data < v_fim))
      from public.extrato_linha l where l.empresa_id = v_empresa and l.mes = v_ini));
end $$;

-- Meses do ano com extrato e quantas linhas pendentes cada um tem.
create function public.extrato_meses(p_ano integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('mes', x.mes, 'linhas', x.linhas, 'pendentes', x.pendentes)
                                    order by x.mes), '[]'::jsonb)
          from (select l.mes, count(*) as linhas,
                       count(*) filter (where priv.extrato_pendente(l.tipo, priv.extrato_nf(l.id), l.justificativa)) as pendentes
                from public.extrato_linha l
                where l.empresa_id = priv.empresa_id() and extract(year from l.mes) = p_ano
                group by l.mes) x);
end $$;

-- ---------------------------------------------------------------- ajustes do Carlos
-- Troca o tipo da linha e guarda a regra da pessoa para as próximas importações (sócio vira 'socio').
create function public.classificar_extrato(p_linha uuid, p_tipo text, p_lembrar boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa;
  if v_l.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  if (v_l.valor > 0) <> (p_tipo in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao', 'outra_entrada')) then
    raise exception 'Esse tipo não serve para essa linha (entrada x saída)' using errcode = '22023';
  end if;
  update public.extrato_linha set tipo = p_tipo where id = p_linha;
  if p_lembrar and (v_l.cpf_cnpj is not null or v_l.nome is not null) then
    insert into public.extrato_regra (empresa_id, pessoa, tipo)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome),
            case when p_tipo in ('socio_aporte', 'socio_estorno', 'pro_labore', 'retirada_socio') then 'socio' else p_tipo end)
    on conflict (empresa_id, pessoa) do update set tipo = excluded.tipo,
      prestador_id = case when excluded.tipo = 'prestador' then public.extrato_regra.prestador_id end,
      fornecedor_id = case when excluded.tipo = 'fornecedor' then public.extrato_regra.fornecedor_id end;
  end if;
end $$;

-- Liga a linha a lançamentos do sistema (substitui as ligações dela). p_itens: [{tipo, id, valor?}], tipo =
-- lancamento | semana | vale | fatura. Sem valor = o valor do lançamento. Guarda o prestador ou fornecedor na regra.
create function public.ligar_extrato(p_linha uuid, p_itens jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  v_it      record;
  v_achado  record;
  v_prest   uuid;
  v_forn    uuid;
  v_tipo    text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa;
  if v_l.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  if v_l.valor > 0 and jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) > 0 then
    raise exception 'Só as saídas se ligam a lançamentos' using errcode = '22023';
  end if;

  delete from public.extrato_vinculo where linha_id = p_linha;
  for v_it in select x ->> 'tipo' as tipo, (x ->> 'id')::uuid as id, (x ->> 'valor')::numeric(12,2) as valor
              from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) x loop
    select i.* into v_achado from priv.extrato_itens(v_empresa, '2000-01-01', '2100-01-01') i
    where i.tipo = v_it.tipo and i.id = v_it.id;
    if v_achado.id is null then
      raise exception 'Lançamento não encontrado' using errcode = 'P0002';
    end if;
    if v_achado.linha_id is not null then
      raise exception '"%" já está ligado a outra linha do extrato', v_achado.descricao using errcode = '23505';
    end if;
    insert into public.extrato_vinculo (empresa_id, linha_id, lancamento_id, semana_pagamento_id, vale_id,
                                        fatura_cartao_id, valor)
    values (v_empresa, p_linha,
            case when v_it.tipo = 'lancamento' then v_it.id end, case when v_it.tipo = 'semana' then v_it.id end,
            case when v_it.tipo = 'vale' then v_it.id end, case when v_it.tipo = 'fatura' then v_it.id end,
            coalesce(v_it.valor, v_achado.valor));
    v_prest := coalesce(v_prest, v_achado.prestador_id);
    v_forn  := coalesce(v_forn, v_achado.fornecedor_id);
    v_tipo  := coalesce(v_tipo, case v_it.tipo when 'fatura' then 'cartao' when 'lancamento' then 'fornecedor' else 'prestador' end);
    -- prestador manda na linha (Pix do prestador com a pilha junto: a NF é a dele)
    if v_it.tipo in ('semana', 'vale') then v_tipo := 'prestador'; end if;
  end loop;

  if v_tipo is not null and v_l.tipo not in ('imposto', 'banco', 'pro_labore', 'retirada_socio') then
    update public.extrato_linha set tipo = v_tipo where id = p_linha;
  end if;
  if (v_prest is not null or v_forn is not null) and (v_l.cpf_cnpj is not null or v_l.nome is not null) then
    insert into public.extrato_regra (empresa_id, pessoa, tipo, prestador_id, fornecedor_id)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome),
            case when v_prest is not null then 'prestador' else 'fornecedor' end,
            v_prest, case when v_prest is null then v_forn end)
    on conflict (empresa_id, pessoa) do update set tipo = excluded.tipo, prestador_id = excluded.prestador_id,
      fornecedor_id = excluded.fornecedor_id;
  end if;
end $$;

-- NF ou justificativa da linha. p_mesma_pessoa: a mesma NF vai para as outras linhas da pessoa no mês que ainda
-- não têm NF (a NF do prestador é uma por mês).
create function public.nf_extrato(p_linha uuid, p_nf text, p_justificativa text, p_mesma_pessoa boolean default false)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  v_n       integer;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa;
  if v_l.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  update public.extrato_linha set nf = nullif(btrim(p_nf), ''), justificativa = nullif(btrim(p_justificativa), '')
  where id = p_linha;
  v_n := 1;
  if p_mesma_pessoa and nullif(btrim(p_nf), '') is not null then
    update public.extrato_linha l set nf = btrim(p_nf)
    where l.empresa_id = v_empresa and l.mes = v_l.mes and l.id <> p_linha and l.valor < 0 and l.nf is null
      and priv.extrato_pessoa(l.cpf_cnpj, l.nome) = priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome);
    get diagnostics v_n = row_count;
    v_n := v_n + 1;
  end if;
  return v_n;
end $$;

-- Apaga o extrato do mês (arquivo errado): as linhas e as ligações delas; as regras ficam.
create function public.apagar_extrato_mes(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_n       integer;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  delete from public.extrato_vinculo v using public.extrato_linha l
  where v.linha_id = l.id and l.empresa_id = v_empresa and l.mes = date_trunc('month', p_mes)::date;
  delete from public.extrato_linha where empresa_id = v_empresa and mes = date_trunc('month', p_mes)::date;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function public.importar_extrato(jsonb), public.extrato_mes(date), public.extrato_meses(integer),
  public.classificar_extrato(uuid, text, boolean), public.ligar_extrato(uuid, jsonb),
  public.nf_extrato(uuid, text, text, boolean), public.apagar_extrato_mes(date) from public, anon;
grant execute on function public.importar_extrato(jsonb), public.extrato_mes(date), public.extrato_meses(integer),
  public.classificar_extrato(uuid, text, boolean), public.ligar_extrato(uuid, jsonb),
  public.nf_extrato(uuid, text, text, boolean), public.apagar_extrato_mes(date) to authenticated;

revoke execute on function priv.extrato_pessoa(text, text), priv.so_digitos(text), priv.extrato_itens(uuid, date, date),
  priv.extrato_tipo(uuid, numeric, text, text, text), priv.extrato_ligar(uuid, date), priv.extrato_nf(uuid),
  priv.extrato_rotulo(text), priv.extrato_pendente(text, text, text) from public, anon, authenticated;

-- fase de testes (o teste 087 cobra): a linha do extrato é lançamento; a regra é cadastro de apoio
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('extrato_linha', 'Linha do extrato do banco', 60, true, true,
 $d$priv.mt_data(t.data_movimento) || ' · ' || t.historico || coalesce(' · ' || t.nome, '') || ' · ' || priv.mt_reais(t.valor)$d$),
('extrato_vinculo', 'Ligação do extrato', 61, true, false, $d$priv.mt_reais(t.valor)$d$),
('extrato_regra', 'Regra do extrato (quem é quem)', 21, false, true, $d$t.pessoa || ' · ' || t.tipo$d$);
