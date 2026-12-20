-- Editar compra da fatura do cartão já salva (Thábata 20/12: "subo o cartão, preencho na hora o que tenho e depois vou
-- editando"; a NF do prestador pago no cartão costuma chegar depois). Antes, só apagando a fatura e importando de novo.
--
-- public.editar_compra_cartao(p_id, p_partes, p_van):
--   p_partes = [{fornecedor_id, categoria_id, nf, valor}]: uma parte = troca fornecedor, categoria e NF da compra;
--     duas ou mais = divide a compra entre vendedores (Mercado Livre), cada parte vira uma linha da mesma fatura,
--     com a mesma data, descrição e pagamento. As partes somam o valor da compra: o total da fatura não muda.
--     A parcela seguinte, na importação, já vem dividida do mesmo jeito (partesDaAnterior, pela data e descrição).
--   p_van = null (mantém a divisão entre as vans, na proporção de antes), 'todas' (vans ativas) ou o id de uma van.
--   Mês fechado: só a NF muda (como em definir_nf_despesa); o resto é recusado.
--   Estorno (valor negativo): não divide.

create or replace function public.editar_compra_cartao(p_id uuid, p_partes jsonb, p_van text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  l         public.lancamento_financeiro;
  v_n       int;
  v_soma    numeric := 0;
  v_ativas  uuid[];
  v_van     uuid;
  v_rt      public.lancamento_rateio[];
  p         jsonb;
  k         int := 0;
  v_forn    uuid;
  v_cat     uuid;
  v_nf      text;
  v_valor   numeric;
  v_id      uuid;
  v_div     text;
  v_aloc    numeric;
  v_resto   numeric;
  i         int;
  v_so_nf   boolean;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null and tipo = 'despesa' for update;
  if l.id is null or l.fatura_cartao_id is null then
    raise exception 'Compra do cartão não encontrada ou apagada' using errcode = 'P0002';
  end if;
  if p_partes is null or jsonb_typeof(p_partes) <> 'array' then
    raise exception 'Diga o fornecedor e a categoria' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_partes);
  if v_n < 1 or v_n > 10 then
    raise exception 'Divida em até 10 partes' using errcode = '22023';
  end if;
  if v_n > 1 and l.valor <= 0 then
    raise exception 'Estorno não se divide' using errcode = '22023';
  end if;

  -- só a NF mudou: vale mesmo com o mês fechado
  v_so_nf := v_n = 1 and nullif(p_van, '') is null
    and nullif(p_partes -> 0 ->> 'fornecedor_id', '')::uuid is not distinct from l.fornecedor_id
    and nullif(p_partes -> 0 ->> 'categoria_id', '')::uuid is not distinct from l.categoria_id;
  if not v_so_nf then
    perform priv.recusar_mes_fechado(v_empresa, l.mes);
  end if;

  select array_agg(vn.id order by vn.nome) into v_ativas from public.van vn where vn.empresa_id = v_empresa and vn.ativa;
  if nullif(p_van, '') is not null and p_van <> 'todas' then
    begin
      v_van := p_van::uuid;
    exception when others then
      raise exception 'Escolha a van' using errcode = '22023';
    end;
    if v_ativas is null or not (v_van = any(v_ativas)) then
      raise exception 'Escolha uma van ativa' using errcode = '22023';
    end if;
  elsif p_van = 'todas' and v_ativas is null then
    raise exception 'Nenhuma van ativa para dividir' using errcode = '22023';
  end if;
  select array_agg(r order by r.valor desc, r.van_id) into v_rt from public.lancamento_rateio r where r.lancamento_id = l.id;

  -- confere as partes
  for p in select * from jsonb_array_elements(p_partes) loop
    k := k + 1;
    v_cat := nullif(p ->> 'categoria_id', '')::uuid;
    if v_cat is null or not exists (select 1 from public.categoria_gasto c where c.id = v_cat and c.empresa_id = v_empresa
        and (c.ativa or c.id = l.categoria_id) and c.uso <> 'van' and c.codigo is distinct from 'das') then
      raise exception 'Escolha a categoria%', case when v_n > 1 then ' de cada parte' else '' end using errcode = '22023';
    end if;
    v_forn := nullif(p ->> 'fornecedor_id', '')::uuid;
    if v_n > 1 and v_forn is null then
      raise exception 'Escolha o fornecedor de cada parte' using errcode = '22023';
    end if;
    if v_forn is not null and not exists (select 1 from public.fornecedor f where f.id = v_forn and f.empresa_id = v_empresa
        and (f.ativo or f.id is not distinct from l.fornecedor_id)) then
      raise exception 'Escolha o fornecedor' using errcode = '22023';
    end if;
    if length(coalesce(p ->> 'nf', '')) > 200 then
      raise exception 'Número da NF longo demais' using errcode = '22023';
    end if;
    if v_n > 1 then
      begin
        v_valor := (p ->> 'valor')::numeric;
      exception when others then
        v_valor := null;
      end;
      if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
        raise exception 'Diga o valor de cada parte' using errcode = '22023';
      end if;
      v_soma := v_soma + v_valor;
    end if;
  end loop;
  if v_n > 1 and v_soma <> l.valor then
    raise exception 'As partes precisam somar R$ % (a compra)', replace(to_char(l.valor, 'FM9999990.00'), '.', ',')
      using errcode = '22023';
  end if;

  perform set_config('pet.fatura_cartao', 'sim', true);
  k := 0;
  for p in select * from jsonb_array_elements(p_partes) loop
    k := k + 1;
    v_cat   := (p ->> 'categoria_id')::uuid;
    v_forn  := nullif(p ->> 'fornecedor_id', '')::uuid;
    v_nf    := nullif(btrim(p ->> 'nf'), '');
    v_valor := case when v_n = 1 then l.valor else (p ->> 'valor')::numeric end;
    v_div   := case when p_van = 'todas' then 'todas' when v_van is not null then 'uma' else l.divisao end;
    if k = 1 then
      v_id := l.id;
      update public.lancamento_financeiro
      set categoria_id = v_cat, fornecedor_id = v_forn, nf = v_nf, valor = v_valor, divisao = v_div,
          -- CNPJs de vários vendedores: só enquanto a compra é uma só e com o mesmo fornecedor
          cnpjs = case when v_n = 1 and v_forn is not distinct from l.fornecedor_id then l.cnpjs end
      where id = l.id;
    else
      insert into public.lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo,
                                                lancado_por, vencimento, pago_em, forma_pagamento, fornecedor_id, nf,
                                                fatura_cartao_id, o_que_foi)
      values (v_empresa, l.data, l.mes, v_cat, l.descricao, v_valor, v_div, 'despesa',
              auth.uid(), l.vencimento, l.pago_em, l.forma_pagamento, v_forn, v_nf, l.fatura_cartao_id, l.o_que_foi)
      returning id into v_id;
    end if;
    -- divisão entre as vans desta parte (a NF sozinha não mexe)
    continue when v_so_nf;
    delete from public.lancamento_rateio where lancamento_id = v_id;
    if p_van = 'todas' or v_van is not null or v_rt is null then
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      select v_empresa, v_id, d.van_id, d.valor
      from priv.dividir_igual(v_valor, case when v_van is not null then array[v_van] else v_ativas end) d;
    else
      -- mantém: a mesma proporção de antes; os centavos que sobram vão para a primeira van
      v_resto := v_valor;
      for i in 2 .. cardinality(v_rt) loop
        v_aloc := round(v_valor * v_rt[i].valor / l.valor, 2);
        v_resto := v_resto - v_aloc;
        insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
        values (v_empresa, v_id, v_rt[i].van_id, v_aloc);
      end loop;
      insert into public.lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
      values (v_empresa, v_id, v_rt[1].van_id, v_resto);
    end if;
  end loop;
  perform set_config('pet.fatura_cartao', '', true);
end $$;
revoke execute on function public.editar_compra_cartao(uuid, jsonb, text) from public, anon;
grant execute on function public.editar_compra_cartao(uuid, jsonb, text) to authenticated;
