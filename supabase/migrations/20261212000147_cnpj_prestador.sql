-- 0147 · CNPJ do prestador (U36; requisitos Financeiro → Extrato do banco → Tipo de cada linha e Ligação)
-- - prestador.cnpj: opcional, só dígitos, com os dígitos verificadores conferidos; um por empresa. A van não lê a
--   tabela prestador (só nome e função pela função própria), então não vê o CNPJ.
-- - Extrato: Pix (saída) para o CNPJ de um prestador já entra como "prestador" e liga sozinho à semana ou ao vale dele
--   pelo valor, como a regra aprendida. A regra do Carlos para a pessoa continua valendo antes.

create function priv.cnpj_valido(p text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  d  int[];
  w1 int[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  w2 int[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  s  int;
  r1 int;
  r2 int;
begin
  if p is null or p !~ '^\d{14}$' or p ~ '^(\d)\1{13}$' then
    return false;
  end if;
  d := array(select substr(p, i, 1)::int from generate_series(1, 14) i);
  s := 0;
  for i in 1..12 loop s := s + d[i] * w1[i]; end loop;
  r1 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  s := 0;
  for i in 1..13 loop s := s + d[i] * w2[i]; end loop;
  r2 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  return r1 = d[13] and r2 = d[14];
end $$;

alter table public.prestador add column cnpj text check (cnpj is null or priv.cnpj_valido(cnpj));
alter table public.prestador add constraint prestador_cnpj_unico unique (empresa_id, cnpj);

-- ---------------------------------------------------------------- tipo da linha: Pix para o CNPJ do prestador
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
  if exists (select 1 from public.prestador p where p.empresa_id = p_empresa and p.cnpj = priv.so_digitos(p_cpf)) then
    return 'prestador';
  end if;
  if exists (select 1 from public.fornecedor f where f.empresa_id = p_empresa and f.cnpj = priv.so_digitos(p_cpf)) then
    return 'fornecedor';
  end if;
  return 'outra_saida';
end $$;

-- ---------------------------------------------------------------- ligação: semana ou vale do prestador do CNPJ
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
                         where p.empresa_id = p_empresa and p.cnpj = priv.so_digitos(r.cpf_cnpj)));

    with c as (
      select i.* from priv.extrato_itens(p_empresa, v_ini, v_fim) i
      where i.linha_id is null and i.valor = -r.valor and (
        (r.tipo = 'cartao' and i.tipo = 'fatura' and abs(i.data - r.data_movimento) <= 10)
        or (i.tipo = 'lancamento' and abs(i.data - r.data_movimento) <= 5
            and (i.cnpj = priv.so_digitos(r.cpf_cnpj) or i.fornecedor_id = v_regra.fornecedor_id))
        or (i.tipo in ('semana', 'vale') and i.prestador_id = v_prest and abs(i.data - r.data_movimento) <= 5)
        or (i.tipo = 'lancamento' and i.pago and i.data = r.data_movimento and r.tipo <> 'cartao')
      )
      -- o que casa pelo CNPJ ou pela regra vem antes do que casa só pelo valor e dia
      order by case when i.cnpj = priv.so_digitos(r.cpf_cnpj) or i.fornecedor_id = v_regra.fornecedor_id
                         or i.prestador_id = v_prest or i.tipo = 'fatura' then 0 else 1 end,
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

-- cnpj_valido fica executável (é usada na checagem da tabela)
