-- 0149 · Extrato: o banco mostra o CNPJ de algumas empresas (Vivo, SABESP) com os dois últimos dígitos "00" no
-- lugar dos verificadores (02.558.157/0001-00 em vez de 0001-62). O fornecedor e o prestador são reconhecidos pelo
-- CNPJ igual ou, quando o do banco termina em 00, pelos 12 primeiros dígitos (raiz + filial) iguais (Thábata 12/12).
-- extrato_tipo e extrato_ligar: as mesmas da 0147, trocando a comparação do CNPJ por priv.mesmo_cnpj.

create function priv.mesmo_cnpj(p_cadastro text, p_banco text) returns boolean
language sql immutable set search_path = '' as $$
  select p_cadastro is not null and priv.so_digitos(p_banco) is not null
     and (p_cadastro = priv.so_digitos(p_banco)
          or (length(p_cadastro) = 14 and length(priv.so_digitos(p_banco)) = 14
              and right(priv.so_digitos(p_banco), 2) = '00' and left(p_cadastro, 12) = left(priv.so_digitos(p_banco), 12)))
$$;
revoke execute on function priv.mesmo_cnpj(text, text) from public, anon, authenticated;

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
  if exists (select 1 from public.prestador p where p.empresa_id = p_empresa and priv.mesmo_cnpj(p.cnpj, p_cpf)) then
    return 'prestador';
  end if;
  if exists (select 1 from public.fornecedor f where f.empresa_id = p_empresa and priv.mesmo_cnpj(f.cnpj, p_cpf)) then
    return 'fornecedor';
  end if;
  return 'outra_saida';
end $$;

create or replace function priv.extrato_ligar(p_empresa uuid, p_mes date) returns integer
language plpgsql set search_path = '' as $$
declare
  r        record;
  v_item   record;
  v_regra  record;
  v_prest  uuid;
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
    -- prestador da regra; sem regra, o prestador com esse CNPJ (U36)
    v_prest := coalesce(v_regra.prestador_id,
                        (select p.id from public.prestador p
                         where p.empresa_id = p_empresa and priv.mesmo_cnpj(p.cnpj, r.cpf_cnpj)));

    with c as (
      select i.* from priv.extrato_itens(p_empresa, v_ini, v_fim) i
      where i.linha_id is null and i.valor = -r.valor and (
        (r.tipo = 'cartao' and i.tipo = 'fatura' and abs(i.data - r.data_movimento) <= 10)
        or (i.tipo = 'lancamento' and abs(i.data - r.data_movimento) <= 5
            and (priv.mesmo_cnpj(i.cnpj, r.cpf_cnpj) or i.fornecedor_id = v_regra.fornecedor_id))
        or (i.tipo in ('semana', 'vale') and i.prestador_id = v_prest and abs(i.data - r.data_movimento) <= 5)
        or (i.tipo = 'lancamento' and i.pago and i.data = r.data_movimento and r.tipo <> 'cartao')
      )
      -- o que casa pelo CNPJ ou pela regra vem antes do que casa só pelo valor e dia
      order by case when priv.mesmo_cnpj(i.cnpj, r.cpf_cnpj) or i.fornecedor_id = v_regra.fornecedor_id
                         or i.prestador_id = v_prest or i.tipo = 'fatura' then 0 else 1 end,
               abs(i.data - r.data_movimento)
    )
    select count(*) over () as qtd, c.* into v_item from c limit 1;

    if v_item.id is null then continue; end if;
    -- só pelo valor e dia: precisa ser o único candidato
    if v_item.tipo = 'lancamento' and not coalesce(priv.mesmo_cnpj(v_item.cnpj, r.cpf_cnpj), false)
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
