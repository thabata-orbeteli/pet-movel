-- 0008 · Reajuste de preços
-- Cria uma tabela nova com data de início, copiando a tabela vigente na véspera com o percentual
-- aplicado (0 = só copia, para o Carlos mudar valor por serviço depois). Os preços exclusivos de
-- raça ganham um registro novo na mesma data, com o mesmo percentual. Preços próprios de
-- cliente/pet não mudam (a tela lista quais ficam de fora).
-- security invoker: só o admin consegue (RLS).

create function public.criar_reajuste(p_nome text, p_inicio date, p_percentual numeric default 0)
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

  -- Preço de raça vigente na véspera, reajustado, a partir da mesma data
  insert into public.preco_raca (raca_id, servico_id, valor, vigencia_inicio)
  select distinct on (raca_id, servico_id) raca_id, servico_id, round(valor * v_fator, 2), p_inicio
  from public.preco_raca
  where vigencia_inicio < p_inicio
  order by raca_id, servico_id, vigencia_inicio desc
  on conflict (raca_id, servico_id, vigencia_inicio) do nothing;

  return v_nova;
end $$;

revoke execute on function public.criar_reajuste(text, date, numeric) from public, anon;
grant execute on function public.criar_reajuste(text, date, numeric) to authenticated;
