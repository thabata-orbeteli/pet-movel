-- 0013 · Encerrar preço exclusivo de raça (R09)
-- Um registro de preco_raca com valor vazio quer dizer "sem preço exclusivo a partir desta data":
-- preco_vigente passa para a tabela; o reajuste não recria o preço encerrado.

alter table public.preco_raca alter column valor drop not null;

create or replace function public.preco_vigente(p_pet uuid, p_servico uuid, p_data date)
returns numeric
language sql stable set search_path = '' as $$
  with pet as (
    select id, cliente_id, raca_id, especie_id, porte from public.pet where id = p_pet
  ), tabela as (
    select id from public.tabela_preco where vigencia_inicio <= p_data
    order by vigencia_inicio desc limit 1
  )
  select coalesce(
    (select pc.valor from public.preco_cliente pc, pet
      where pc.pet_id = pet.id and pc.servico_id = p_servico),
    (select pc.valor from public.preco_cliente pc, pet
      where pc.cliente_id = pet.cliente_id and pc.pet_id is null and pc.servico_id = p_servico),
    -- 3. preço exclusivo da raça vigente na data (valor vazio = encerrado: segue para a tabela)
    (select pr.valor from public.preco_raca pr, pet
      where pr.raca_id = pet.raca_id and pr.servico_id = p_servico and pr.vigencia_inicio <= p_data
      order by pr.vigencia_inicio desc limit 1),
    (select ps.valor from public.preco_servico ps, pet, tabela
      where ps.tabela_preco_id = tabela.id and ps.servico_id = p_servico
        and ps.especie_id = pet.especie_id and ps.porte = pet.porte)
  )
$$;

create or replace function public.criar_reajuste(p_nome text, p_inicio date, p_percentual numeric default 0)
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

  -- Preço de raça vigente na véspera (se não estiver encerrado), reajustado, a partir da mesma data
  insert into public.preco_raca (raca_id, servico_id, valor, vigencia_inicio)
  select raca_id, servico_id, round(valor * v_fator, 2), p_inicio
  from (
    select distinct on (raca_id, servico_id) raca_id, servico_id, valor
    from public.preco_raca
    where vigencia_inicio < p_inicio
    order by raca_id, servico_id, vigencia_inicio desc
  ) vigente
  where valor is not null
  on conflict (raca_id, servico_id, vigencia_inicio) do nothing;

  return v_nova;
end $$;
