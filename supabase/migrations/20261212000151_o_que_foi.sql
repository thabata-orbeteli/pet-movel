-- 0151 · "O que foi" (Thábata 12/12): texto livre e opcional para o Carlos dizer o que foi a compra
-- (ex.: "óleo do gerador"), para ver para onde vão as despesas. Não vai para o arquivo do contador.
--   * compra do cartão: lancamento_financeiro.o_que_foi, digitado na conferência da fatura (importar_fatura_cartao
--     aceita "o_que_foi" em cada linha). Despesa digitada já tem a descrição livre.
--   * linha do extrato: extrato_linha.o_que_foi, digitado na tela do extrato (o_que_foi_extrato).
--   * extrato_mes devolve, em cada linha, o_que_foi (digitado) e para_onde: categoria e "o que foi" do que está
--     ligado (despesa, ou as compras da fatura do cartão somadas por categoria).

alter table public.lancamento_financeiro add column o_que_foi text check (length(o_que_foi) <= 120);
alter table public.extrato_linha add column o_que_foi text check (length(o_que_foi) <= 120);

create function public.o_que_foi_extrato(p_linha uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_texto, ''))) > 120 then
    raise exception 'Escreva em até 120 letras' using errcode = '22023';
  end if;
  update public.extrato_linha set o_que_foi = nullif(btrim(p_texto), ''), updated_at = now()
  where id = p_linha and empresa_id = priv.empresa_id();
  if not found then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
end $$;
revoke execute on function public.o_que_foi_extrato(uuid, text) from public, anon;
grant execute on function public.o_que_foi_extrato(uuid, text) to authenticated;

-- importar a fatura do cartão: a mesma função da 0141, guardando o "o que foi" de cada compra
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
                                              fatura_cartao_id, o_que_foi)
    values (v_empresa, v_data, v_mes, v_cat, v_desc, v_valor,
            case when v_rt is not null then case when jsonb_array_length(v_rt) = 1 then 'uma' else 'por_van' end
                 when v_van is null then 'todas' else 'uma' end,
            'despesa', auth.uid(), p_vencimento, 'cartao', v_forn, v_nf, v_fatura,
            left(nullif(btrim(r ->> 'o_que_foi'), ''), 120))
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

-- extrato do mês: a mesma função da 0144, com o_que_foi e para_onde em cada linha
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
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'data_lancamento', l.data_lancamento, 'data_movimento', l.data_movimento,
           'historico', l.historico, 'documento', l.documento, 'valor', l.valor, 'saldo', l.saldo,
           'cpf_cnpj', l.cpf_cnpj, 'nome', l.nome, 'tipo', l.tipo, 'nf', l.nf, 'nf_efetiva', l.nf_efetiva,
           'justificativa', l.justificativa, 'conta_id', l.conta_id, 'rotulo', priv.extrato_rotulo(l.tipo),
           'pendente', priv.extrato_pendente(l.tipo, l.nf_efetiva, l.justificativa),
           'vinculos', coalesce(vc.lista, '[]'::jsonb),
           'o_que_foi', l.o_que_foi, 'para_onde', coalesce(de.lista, '[]'::jsonb))
           order by l.data_movimento, l.ordem), '[]'::jsonb)
  into v_linhas
  from ls l left join vinc vc on vc.linha_id = l.id left join destino de on de.linha_id = l.id;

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
