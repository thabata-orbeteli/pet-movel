-- 0153 · Saque com destino (U37, Thábata 12/12; requisitos Financeiro → Extrato do banco → Saque com destino)
-- A linha de saque do extrato ("SAQUE…", saída) diz para onde foi o dinheiro, em um ou mais destinos com o valor de
-- cada um:
--   * pagamento de fornecedor ou prestador: a ligação de sempre ao lançamento (extrato_vinculo, ligar_extrato);
--   * caixa de uma van (dinheiro levado para o caixa da van), compra (despesa, com texto opcional) ou outro (texto
--     obrigatório): extrato_saque_destino.
-- A soma das ligações + destinos deve dar o valor do saque; a diferença aparece na conferência (não bloqueia: o Carlos
-- pode salvar aos poucos). Só administrador; a van não lê (politica_admin, sem escrita direta).
-- PROVISÓRIA (D-167): o destino "caixa da van" só registra para onde foi; não lança entrada no caixa da van.

create function priv.extrato_eh_saque(p_historico text, p_valor numeric) returns boolean
language sql immutable set search_path = '' as $$ select p_valor < 0 and btrim(coalesce(p_historico, '')) ~* '^SAQUE' $$;

create table public.extrato_saque_destino (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  linha_id    uuid not null,
  tipo        text not null check (tipo in ('caixa_van', 'compra', 'outro')),
  van_id      uuid references public.van(id),
  texto       text check (length(texto) <= 120),
  valor       numeric(12,2) not null check (valor > 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((tipo = 'caixa_van') = (van_id is not null)),
  check (tipo <> 'outro' or texto is not null)
);
create index extrato_saque_destino_linha_idx on public.extrato_saque_destino (linha_id);
select priv.preparar_tabela('public.extrato_saque_destino'::regclass);
select priv.politica_admin('public.extrato_saque_destino'::regclass);
select priv.fk_empresa('public.extrato_saque_destino'::regclass, 'van_id', 'public.van'::regclass);
-- apagar o extrato do mês apaga os destinos junto (as duas chaves com cascade)
alter table public.extrato_saque_destino
  add constraint extrato_saque_destino_linha_id_fkey foreign key (linha_id)
    references public.extrato_linha(id) on delete cascade,
  add constraint extrato_saque_destino_linha_id_empresa_fk foreign key (linha_id, empresa_id)
    references public.extrato_linha(id, empresa_id) on delete cascade;
revoke insert, update, delete, truncate on public.extrato_saque_destino from authenticated, anon;

-- Grava os destinos do saque (substitui os anteriores; lista vazia apaga). p_destinos:
-- [{tipo: caixa_van|compra|outro, valor, van_id?, texto?}]
create function public.destinos_saque(p_linha uuid, p_destinos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_linha   public.extrato_linha;
  r         jsonb;
  v_tipo    text;
  v_valor   numeric;
  v_van     uuid;
  v_texto   text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_linha from public.extrato_linha where id = p_linha and empresa_id = v_empresa for update;
  if v_linha.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  if not priv.extrato_eh_saque(v_linha.historico, v_linha.valor) then
    raise exception 'Destino só vale para linha de saque' using errcode = '22023';
  end if;
  if p_destinos is null or jsonb_typeof(p_destinos) <> 'array' or jsonb_array_length(p_destinos) > 30 then
    raise exception 'Lista de destinos inválida' using errcode = '22023';
  end if;
  delete from public.extrato_saque_destino where linha_id = p_linha;
  for r in select * from jsonb_array_elements(p_destinos) loop
    v_tipo  := r ->> 'tipo';
    v_texto := nullif(btrim(coalesce(r ->> 'texto', '')), '');
    if v_tipo is null or v_tipo not in ('caixa_van', 'compra', 'outro') then
      raise exception 'Escolha o destino' using errcode = '22023';
    end if;
    begin
      v_valor := (r ->> 'valor')::numeric;
      v_van   := nullif(r ->> 'van_id', '')::uuid;
    exception when others then
      raise exception 'Valor do destino inválido' using errcode = '22023';
    end;
    if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Valor do destino inválido' using errcode = '22023';
    end if;
    if v_tipo = 'caixa_van' then
      if v_van is null or not exists (select 1 from public.van vn where vn.id = v_van and vn.empresa_id = v_empresa) then
        raise exception 'Escolha a van' using errcode = '22023';
      end if;
    else
      v_van := null;
    end if;
    if v_tipo = 'outro' and v_texto is null then
      raise exception 'Diga o que foi o destino' using errcode = '22023';
    end if;
    if length(coalesce(v_texto, '')) > 120 then
      raise exception 'Escreva em até 120 letras' using errcode = '22023';
    end if;
    insert into public.extrato_saque_destino (empresa_id, linha_id, tipo, van_id, texto, valor)
    values (v_empresa, p_linha, v_tipo, v_van, v_texto, v_valor);
  end loop;
end $$;
revoke execute on function public.destinos_saque(uuid, jsonb) from public, anon;
grant execute on function public.destinos_saque(uuid, jsonb) to authenticated;
revoke execute on function priv.extrato_eh_saque(text, numeric) from public, anon, authenticated;

-- extrato do mês: a mesma função da 0151, com "saque" e "destinos" em cada linha
create or replace function public.extrato_mes(p_mes date, p_conta uuid default null) returns jsonb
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
    where l.empresa_id = v_empresa and l.mes = v_ini and (p_conta is null or l.conta_id = p_conta)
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
  ),
  -- para onde foi o dinheiro (Thábata 12/12): categoria e "o que foi" de cada lançamento ligado; a fatura do cartão
  -- abre nas compras dela, somadas por categoria e "o que foi"
  destino as (
    select x.linha_id, jsonb_agg(jsonb_build_object('categoria', x.categoria, 'o_que_foi', x.o_que_foi, 'valor', x.valor)
                                 order by x.valor desc) as lista
    from (
      select v.linha_id, cg.rotulo as categoria,
             coalesce(nullif(btrim(lf.o_que_foi), ''), nullif(btrim(lf.descricao), '')) as o_que_foi, sum(v.valor) as valor
      from public.extrato_vinculo v
      join public.lancamento_financeiro lf on lf.id = v.lancamento_id
      left join public.categoria_gasto cg on cg.id = lf.categoria_id
      where v.linha_id in (select ls.id from ls)
      group by 1, 2, 3
      union all
      select v.linha_id, cg.rotulo, nullif(btrim(lf.o_que_foi), ''), sum(lf.valor)
      from public.extrato_vinculo v
      join public.lancamento_financeiro lf on lf.fatura_cartao_id = v.fatura_cartao_id and lf.apagado_em is null
      left join public.categoria_gasto cg on cg.id = lf.categoria_id
      where v.linha_id in (select ls.id from ls)
      group by 1, 2, 3
    ) x
    where x.valor <> 0
    group by x.linha_id
  ),
  -- destinos do saque (U37): caixa de uma van, compra ou outro; pagamento é a ligação de sempre (vinculos)
  saque as (
    select d.linha_id, jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'van_id', d.van_id, 'van', vn.nome,
             'texto', d.texto, 'valor', d.valor) order by d.created_at, d.id) as lista
    from public.extrato_saque_destino d
    left join public.van vn on vn.id = d.van_id
    where d.linha_id in (select ls.id from ls)
    group by d.linha_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'data_lancamento', l.data_lancamento, 'data_movimento', l.data_movimento,
           'historico', l.historico, 'documento', l.documento, 'valor', l.valor, 'saldo', l.saldo,
           'cpf_cnpj', l.cpf_cnpj, 'nome', l.nome, 'tipo', l.tipo, 'nf', l.nf, 'nf_efetiva', l.nf_efetiva,
           'justificativa', l.justificativa, 'conta_id', l.conta_id, 'rotulo', priv.extrato_rotulo(l.tipo),
           'pendente', priv.extrato_pendente(l.tipo, l.nf_efetiva, l.justificativa),
           'vinculos', coalesce(vc.lista, '[]'::jsonb),
           'o_que_foi', l.o_que_foi, 'para_onde', coalesce(de.lista, '[]'::jsonb),
           'saque', priv.extrato_eh_saque(l.historico, l.valor), 'destinos', coalesce(sq.lista, '[]'::jsonb))
           order by l.data_movimento, l.ordem), '[]'::jsonb)
  into v_linhas
  from ls l left join vinc vc on vc.linha_id = l.id left join destino de on de.linha_id = l.id
    left join saque sq on sq.linha_id = l.id;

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
    'conta_id', p_conta,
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
      from public.extrato_linha l where l.empresa_id = v_empresa and l.mes = v_ini
        and (p_conta is null or l.conta_id = p_conta)));
end $$;

-- fase de testes (o teste 087 cobra): o destino do saque é lançamento, como a ligação
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('extrato_saque_destino', 'Destino do saque (extrato)', 62, true, false, $d$t.tipo || coalesce(' · ' || t.texto, '') || ' · ' || priv.mt_reais(t.valor)$d$);
