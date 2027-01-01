-- NF sugerida nas saídas do extrato (Tata 31/12: "ele já precisa me sugerir as notas que ele acha de boleto"). A ligação
-- da saída com a despesa lançada (de onde vem a NF) só era procurada na hora de subir o extrato: boleto lançado depois
-- ficava sem NF para sempre, porque subir de novo não traz linha nova. Agora é procurada também ao abrir a tela, com as
-- mesmas regras. Linha em que alguém já mexeu na ligação à mão fica como a pessoa deixou.

alter table public.extrato_linha add column ligacao_manual boolean not null default false;
comment on column public.extrato_linha.ligacao_manual is 'A ligação foi escolhida (ou tirada) à mão: o app não liga sozinho';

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
      and not l.ligacao_manual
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

CREATE OR REPLACE FUNCTION public.ligar_extrato(p_linha uuid, p_itens jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if v_l.tipo in ('pro_labore', 'retirada_socio') and jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) > 0 then
    raise exception 'Pix do sócio: separe as contas da empresa em Financeiro › Retirada dos sócios' using errcode = '22023';
  end if;

  delete from public.extrato_vinculo where linha_id = p_linha;
  -- escolhido à mão (até deixar sem ligação): o app não liga mais esta linha sozinho
  update public.extrato_linha set ligacao_manual = true where id = p_linha;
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
  if (v_prest is not null or v_forn is not null) and (v_l.cpf_cnpj is not null or v_l.nome is not null)
     -- a pessoa é sócio: não aprende como fornecedor nem prestador
     and not exists (select 1 from public.socio s where s.empresa_id = v_empresa and s.ativo and priv.cpf_confere(v_l.cpf_cnpj, s.cpf)) then
    insert into public.extrato_regra (empresa_id, pessoa, tipo, prestador_id, fornecedor_id)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome),
            case when v_prest is not null then 'prestador' else 'fornecedor' end,
            v_prest, case when v_prest is null then v_forn end)
    on conflict (empresa_id, pessoa) do update set tipo = excluded.tipo, prestador_id = excluded.prestador_id,
      fornecedor_id = excluded.fornecedor_id;
  end if;
end $function$;

-- Procura de novo as notas das saídas do mês ainda sem ligação. Devolve quantas achou.
create function public.procurar_notas_extrato(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return priv.extrato_ligar(priv.empresa_id(), date_trunc('month', p_mes)::date);
end $$;
revoke execute on function public.procurar_notas_extrato(date) from public, anon;
grant execute on function public.procurar_notas_extrato(date) to authenticated;
