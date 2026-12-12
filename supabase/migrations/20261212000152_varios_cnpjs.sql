-- 0152 · Compra com mais de um CNPJ (Thábata 12/12): no Mercado Livre um pagamento costuma ter vários vendedores,
-- cada um com CNPJ e NF. A NF já aceitava várias (0141); agora a compra do cartão guarda também vários CNPJs
-- (lancamento_financeiro.cnpjs, "12345678000190, 98765432000110", na ordem das NFs). No arquivo do contador sai a
-- lista da compra; sem ela, o CNPJ do fornecedor. A parcela seguinte herda (pela tela). A planilha antiga de
-- parcelas também guarda mais de um CNPJ. CNPJ com 13 dígitos é o de 14 sem o zero da frente (Excel tira).

-- "12.345.678/0001-90, 98765432000110" → "12345678000190, 98765432000110". p_rigido: número que não é CPF nem CNPJ
-- dá erro (o que se digita); sem ele, é ignorado (planilhas antigas).
create function priv.cnpjs(p_texto text, p_rigido boolean default true) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_partes text[];
  v_p      text;
  v_d      text;
  v_out    text[] := '{}';
begin
  if nullif(btrim(coalesce(p_texto, '')), '') is null then
    return null;
  end if;
  -- separa por vírgula, ponto e vírgula, quebra de linha, " e " ou " - " (o "-" do próprio CNPJ não tem espaço)
  v_partes := regexp_split_to_array(p_texto, '\s*[,;\n]\s*|\s+e\s+|\s+-\s+|\s+/\s+');
  foreach v_p in array v_partes loop
    v_d := regexp_replace(v_p, '[^0-9]', '', 'g');
    if v_d = '' then
      continue;
    end if;
    if length(v_d) = 13 then
      v_d := '0' || v_d;
    end if;
    if v_d !~ '^([0-9]{11}|[0-9]{14})$' then
      if p_rigido then
        raise exception 'CNPJ ou CPF inválido: %', left(btrim(v_p), 30) using errcode = '22023';
      end if;
      continue;
    end if;
    if not (v_d = any(v_out)) then
      v_out := v_out || v_d;
    end if;
  end loop;
  if cardinality(v_out) = 0 then
    return null;
  end if;
  if cardinality(v_out) > 10 then
    raise exception 'CNPJs demais na mesma compra (até 10)' using errcode = '22023';
  end if;
  return array_to_string(v_out, ', ');
end $$;
revoke all on function priv.cnpjs(text, boolean) from public, anon, authenticated;

alter table public.lancamento_financeiro add column cnpjs text
  check (cnpjs ~ '^[0-9]{11,14}(, [0-9]{11,14})*$');

alter table public.parcela_historico drop constraint if exists parcela_historico_cnpj_check;
alter table public.parcela_historico add constraint parcela_historico_cnpj_check
  check (cnpj ~ '^[0-9]{11,14}(, [0-9]{11,14})*$');

-- importar a fatura do cartão: a mesma função da 0151, com os CNPJs da compra ("cnpjs")
create or replace function public.importar_fatura_cartao(p_mes date, p_vencimento date, p_linhas jsonb,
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
  v_cnpjs   text;
  v_nf      text;
  v_desc    text;
  v_id      uuid;
  v_cartao  public.cartao;
  v_rt      jsonb;
  v_soma    numeric;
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
    -- valor por van
    v_rt := r -> 'vans';
    if v_rt is not null and jsonb_typeof(v_rt) = 'array' and jsonb_array_length(v_rt) > 0 then
      if jsonb_array_length(v_rt) > 50 or exists (select 1 from jsonb_array_elements(v_rt) x
          where jsonb_typeof(x) <> 'object' or coalesce(x ->> 'van_id', '') !~ '^[0-9a-fA-F-]{36}$'
             or not ((x ->> 'van_id')::uuid = any(v_ativas))) then
        raise exception 'Escolha uma van ativa: %', left(v_desc, 60) using errcode = '22023';
      end if;
      if (select count(distinct x ->> 'van_id') from jsonb_array_elements(v_rt) x) <> jsonb_array_length(v_rt) then
        raise exception 'Van repetida na divisão: %', left(v_desc, 60) using errcode = '22023';
      end if;
      if exists (select 1 from jsonb_array_elements(v_rt) x
          where coalesce(x ->> 'valor', '') !~ '^[0-9]+(\.[0-9]{1,2})?$' or (x ->> 'valor')::numeric <= 0) then
        raise exception 'Valor por van inválido: %', left(v_desc, 60) using errcode = '22023';
      end if;
      select sum((x ->> 'valor')::numeric) into v_soma from jsonb_array_elements(v_rt) x;
      if v_soma <> v_valor then
        raise exception 'Os valores por van precisam somar R$ %: %', replace(to_char(v_valor, 'FM9999990.00'), '.', ','), left(v_desc, 60)
          using errcode = '22023';
      end if;
    else
      v_rt := null;
    end if;
    v_nf := nullif(btrim(r ->> 'nf'), '');
    if length(coalesce(v_nf, '')) > 200 then
      raise exception 'Número da NF longo demais: %', left(v_desc, 60) using errcode = '22023';
    end if;
    -- vários vendedores na mesma compra (Mercado Livre): CNPJs da compra, na ordem das NFs
    v_cnpjs := priv.cnpjs(r ->> 'cnpjs');
    -- fornecedor: o escolhido ou um novo, cadastrado na hora (nome igual usa o que já existe)
    v_forn := nullif(r ->> 'fornecedor_id', '')::uuid;
    v_nome := nullif(btrim(r ->> 'fornecedor_nome'), '');
    v_cnpj := nullif(regexp_replace(coalesce(r ->> 'fornecedor_cnpj', ''), '[^0-9]', '', 'g'), '');
    if v_cnpj is not null and v_cnpj !~ '^([0-9]{11}|[0-9]{14})$' then
      raise exception 'CNPJ ou CPF inválido: %', left(coalesce(v_nome, v_desc), 60) using errcode = '22023';
    end if;
    if v_forn is not null then
      if not exists (select 1 from public.fornecedor f where f.id = v_forn and f.empresa_id = v_empresa and f.ativo) then
        raise exception 'Escolha o fornecedor: %', left(v_desc, 60) using errcode = '22023';
      end if;
      -- fornecedor sem CNPJ: o digitado na conferência fica no cadastro (o que já tem CNPJ não muda por aqui)
      if v_cnpj is not null then
        update public.fornecedor set cnpj = v_cnpj where id = v_forn and cnpj is null;
      end if;
    elsif v_nome is not null then
      select f.id into v_forn from public.fornecedor f
      where f.empresa_id = v_empresa and lower(btrim(f.nome)) = lower(v_nome);
      if v_forn is null then
        insert into public.fornecedor (empresa_id, nome, cnpj, categoria_id)
        values (v_empresa, left(v_nome, 120), v_cnpj, v_cat) returning id into v_forn;
      elsif v_cnpj is not null then
        update public.fornecedor set cnpj = v_cnpj where id = v_forn and cnpj is null;
      end if;
    end if;
    if v_cd = 'C' then
      v_valor := -v_valor;
    end if;
    insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo,
                                              lancado_por, vencimento, forma_pagamento, fornecedor_id, nf,
                                              fatura_cartao_id, o_que_foi, cnpjs)
    values (v_empresa, v_data, v_mes, v_cat, v_desc, v_valor,
            case when v_rt is not null then case when jsonb_array_length(v_rt) = 1 then 'uma' else 'por_van' end
                 when v_van is null then 'todas' else 'uma' end,
            'despesa', auth.uid(), p_vencimento, 'cartao', v_forn, v_nf, v_fatura,
            left(nullif(btrim(r ->> 'o_que_foi'), ''), 120), v_cnpjs)
    returning id into v_id;
    if v_rt is not null then
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      select v_empresa, v_id, (x ->> 'van_id')::uuid, (x ->> 'valor')::numeric * sign(v_valor)
      from jsonb_array_elements(v_rt) x;
    else
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      select v_empresa, v_id, d.van_id, d.valor
      from priv.dividir_igual(v_valor, case when v_van is null then v_ativas else array[v_van] end) d;
    end if;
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

-- planilha antiga de parcelas: a mesma função da 0141, guardando todos os CNPJs da linha
create or replace function public.importar_historico_parcelas(p_linhas jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_n       integer;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha não tem parcelas com NF, CNPJ ou observação' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 5000 then
    raise exception 'Linhas demais de uma vez (até 5.000)' using errcode = '22023';
  end if;
  with l as (
    select distinct on ((x ->> 'data')::date, left(btrim(x ->> 'descricao'), 300))
           (x ->> 'data')::date as data, left(btrim(x ->> 'descricao'), 300) as descricao,
           priv.cnpjs(x ->> 'cnpj', false) as cnpj,
           nullif(left(btrim(coalesce(x ->> 'nf', '')), 200), '') as nf,
           nullif(left(btrim(coalesce(x ->> 'observacao', '')), 200), '') as observacao
    from jsonb_array_elements(p_linhas) x
    where nullif(btrim(x ->> 'descricao'), '') is not null and (x ->> 'data') ~ '^\d{4}-\d{2}-\d{2}$'
  )
  insert into public.parcela_historico (empresa_id, data, descricao, cnpj, nf, observacao)
  select v_empresa, data, descricao, cnpj, nf, observacao from l
  where cnpj is not null or nf is not null or observacao is not null
  on conflict (empresa_id, data, descricao) do update
    set cnpj = coalesce(excluded.cnpj, public.parcela_historico.cnpj), nf = coalesce(excluded.nf, public.parcela_historico.nf),
        observacao = coalesce(excluded.observacao, public.parcela_historico.observacao);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- pagamentos do mês para o contador: a mesma função da 0143, com os CNPJs da compra quando há
create or replace function public.pagamentos_contador(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_nf      jsonb;
  v_linhas  jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_nf  := public.nf_do_mes(v_ini) -> 'pessoas';

  with
  desp as (
    select l.pago_em as data, case when l.fatura_cartao_id is null then 'despesa' else 'cartao' end as origem,
           fo.nome as fornecedor, coalesce(l.cnpjs, fo.cnpj) as cnpj, l.descricao, cg.rotulo as categoria,
           case when l.fatura_cartao_id is null then l.forma_pagamento
                else 'cartão (fatura ' || to_char(fc.mes, 'MM/YYYY') || ')' end as forma,
           l.valor, coalesce(nullif(btrim(l.nf), ''), case when fo.usa_recibo then coalesce(nullif(btrim(fo.sem_nf_texto), ''), 'Relatório') end) as nf, null::numeric as valor_nf
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.rotulo, 'dinheiro',
           m.valor, null::text, null::numeric
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    join public.van vn on vn.id = c.van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
  ),
  sem as (
    select (s.pago_em at time zone 'America/Sao_Paulo')::date as data, s.prestador_id, p.nome, s.semana,
           round((s.congelado ->> 'total')::numeric, 2) as valor,
           row_number() over (partition by s.prestador_id order by s.pago_em, s.semana) as k
    from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id
    where s.empresa_id = v_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
  ),
  prest as (
    select s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor, null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end
    from sem s
  ),
  vales as (
    select v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric
    from public.vale v join public.prestador p on p.id = v.prestador_id
    where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
  ),
  todas as (
    select * from desp union all select * from caixa union all select * from prest union all select * from vales
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'data', t.data, 'origem', t.origem, 'fornecedor', t.fornecedor, 'cnpj', t.cnpj, 'descricao', t.descricao,
           'categoria', t.categoria, 'forma', t.forma, 'valor', t.valor, 'nf', t.nf, 'valor_nf', t.valor_nf,
           'sem_nf', t.nf is null and t.origem in ('despesa', 'cartao', 'caixa'))
           order by t.data, t.origem, t.fornecedor nulls last, t.descricao), '[]'::jsonb)
  into v_linhas from todas t;

  return jsonb_build_object('mes', v_ini, 'linhas', v_linhas,
    'total', (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(v_linhas) x));
end $$;
