-- U96 (Tata 22/12) · "Novos preços a partir de…": um botão só para a tabela nova e os preços dos pets.
-- O Carlos desmarca os pets que não sobem: criar_reajuste ganha p_precos (ids de preco_cliente que sobem junto).
-- p_precos nulo = todos (como antes); vazio = nenhum. Cálculo igual ao de antes.

drop function public.criar_reajuste(text, date, numeric);

create or replace function public.criar_reajuste(p_nome text, p_inicio date, p_percentual numeric default 0, p_precos uuid[] default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_base  uuid;
  v_nova  uuid;
  v_fator numeric := 1 + coalesce(p_percentual, 0) / 100;
begin
  if v_fator <= 0 then
    raise exception 'Percentual inválido' using errcode = '22023';
  end if;
  if exists (select 1 from public.tabela_preco)
     and p_inicio <= (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data de início do reajuste precisa ser no futuro' using errcode = '22023';
  end if;

  select id into v_base from public.tabela_preco
  where vigencia_inicio < p_inicio
  order by vigencia_inicio desc limit 1;

  insert into public.tabela_preco (nome, vigencia_inicio) values (p_nome, p_inicio)
  returning id into v_nova;

  if v_base is not null then
    insert into public.preco_servico (tabela_preco_id, servico_id, especie_id, porte, valor)
    select v_nova, servico_id, especie_id, porte, round(valor * v_fator, 2)
    from public.preco_servico where tabela_preco_id = v_base;
  end if;

  -- preços dos pets: mesmo percentual, a partir da mesma data (o que o Carlos já anotou fica)
  if coalesce(p_percentual, 0) <> 0 then
    insert into public.preco_cliente_vigencia (preco_cliente_id, valor, vigencia_inicio)
    select pc.id,
           round(coalesce((select v.valor from public.preco_cliente_vigencia v
                            where v.preco_cliente_id = pc.id and v.vigencia_inicio < p_inicio
                            order by v.vigencia_inicio desc limit 1), pc.valor) * v_fator, 2),
           p_inicio
    from public.preco_cliente pc
    where (pc.desde is null or pc.desde < p_inicio)
      and (p_precos is null or pc.id = any (p_precos))
    on conflict on constraint preco_cliente_vigencia_preco_data_uq do nothing;
  end if;

  return v_nova;
end $$;

revoke execute on function public.criar_reajuste(text, date, numeric, uuid[]) from public, anon;
grant execute on function public.criar_reajuste(text, date, numeric, uuid[]) to authenticated;
