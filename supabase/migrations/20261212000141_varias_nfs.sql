-- 0141 · Mais de uma NF na mesma compra ou no mesmo pagamento (Thábata 11/12): o campo NF aceita várias, separadas
-- por vírgula ("055383, 055384"), até 200 letras (era 60). Vale para despesa/compra do cartão, linha do extrato e
-- histórico de parcelas.
alter table public.lancamento_financeiro drop constraint lancamento_financeiro_nf_check;
alter table public.lancamento_financeiro add constraint lancamento_financeiro_nf_check check (length(nf) <= 200);
alter table public.extrato_linha drop constraint extrato_linha_nf_check;
alter table public.extrato_linha add constraint extrato_linha_nf_check check (length(nf) <= 200);
alter table public.parcela_historico drop constraint parcela_historico_nf_check;
alter table public.parcela_historico add constraint parcela_historico_nf_check check (length(nf) <= 200);

-- importar a fatura do cartão: a mesma função da 0137, com o limite da NF em 200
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
                                              fatura_cartao_id)
    values (v_empresa, v_data, v_mes, v_cat, v_desc, v_valor,
            case when v_rt is not null then case when jsonb_array_length(v_rt) = 1 then 'uma' else 'por_van' end
                 when v_van is null then 'todas' else 'uma' end,
            'despesa', auth.uid(), p_vencimento, 'cartao', v_forn, v_nf, v_fatura)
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


-- histórico de parcelas: a mesma função da 0135, guardando a NF inteira (até 200)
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
           case when regexp_replace(coalesce(x ->> 'cnpj', ''), '[^0-9]', '', 'g') ~ '^([0-9]{11}|[0-9]{14})$'
                then regexp_replace(x ->> 'cnpj', '[^0-9]', '', 'g') end as cnpj,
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

-- extrato: a mesma função da 0139, guardando a NF inteira (até 200)
create or replace function public.importar_extrato(p_linhas jsonb) returns jsonb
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
         left(nullif(btrim(x.e ->> 'nf'), ''), 200) as nf, nullif(btrim(x.e ->> 'tipo'), '') as tipo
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
