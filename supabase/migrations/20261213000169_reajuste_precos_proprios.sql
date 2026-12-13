-- 0169 · U57 · Reajuste dos preços próprios (com data de início)
-- preco_cliente ganha um "valor novo" com a data em que passa a valer (D-187). preco_vigente usa o valor novo
-- para atendimentos com data >= valor_novo_desde; antes, o valor atual. Depois da data o valor novo é o normal
-- sem rotina (a ficha mostra e edita o valor novo). O valor antigo fica guardado enquanto houver atendimento
-- aberto antes da data; só um reajuste seguinte o substitui, e só quando não houver mais nenhum.
-- Os finalizados nunca mudam (os valores ficam gravados no atendimento ao finalizar).

alter table public.preco_cliente
  add column valor_novo numeric(10,2) check (valor_novo >= 0),
  add column valor_novo_desde date,
  add constraint preco_cliente_valor_novo_com_data check ((valor_novo is null) = (valor_novo_desde is null));

comment on column public.preco_cliente.valor_novo is 'Valor que passa a valer em valor_novo_desde (reajuste dos preços próprios).';

create or replace function public.preco_vigente(p_pet uuid, p_servico uuid, p_data date)
returns numeric
language sql stable set search_path = '' as $$
  with pet as (
    select id, empresa_id, cliente_id, raca_id, especie_id, porte from public.pet where id = p_pet
  ), tabela as (
    select t.id from public.tabela_preco t, pet where t.empresa_id = pet.empresa_id and t.vigencia_inicio <= p_data
    order by t.vigencia_inicio desc limit 1
  )
  select coalesce(
    (select case when pc.valor_novo_desde is not null and p_data >= pc.valor_novo_desde
                 then pc.valor_novo else pc.valor end from public.preco_cliente pc, pet
      where pc.pet_id = pet.id and pc.servico_id = p_servico),
    (select case when pc.valor_novo_desde is not null and p_data >= pc.valor_novo_desde
                 then pc.valor_novo else pc.valor end from public.preco_cliente pc, pet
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

-- Reajuste dos preços próprios dos clientes escolhidos. p_confirmar = false só devolve a prévia.
-- Data de início no futuro (como o reajuste da tabela); arredonda em centavos como ele.
-- security invoker + checagem de admin: a equipe da van não lê preço_cliente (RLS) e não executa.
create function public.reajustar_precos_proprios(p_inicio date, p_percentual numeric, p_clientes uuid[],
                                                 p_confirmar boolean default false)
returns table (preco_id uuid, cliente_id uuid, cliente text, pet text, servico text, atual numeric, novo numeric)
language plpgsql security invoker set search_path = '' as $$
declare
  v_fator numeric := 1 + coalesce(p_percentual, 0) / 100;
  v_conflito text;
begin
  if not priv.is_admin() then
    raise exception 'Só o administrador reajusta preços' using errcode = '42501';
  end if;
  if p_inicio is null or p_inicio <= priv.hoje() then
    raise exception 'A data de início precisa ser no futuro' using errcode = '22023';
  end if;
  if p_percentual is null or v_fator <= 0 then
    raise exception 'Percentual inválido' using errcode = '22023';
  end if;

  -- só cabe um valor novo por preço: outro reajuste por vir em data diferente é recusado
  select c.nome into v_conflito
  from public.preco_cliente pc join public.cliente c on c.id = pc.cliente_id
  where pc.cliente_id = any(p_clientes) and pc.valor_novo_desde > priv.hoje() and pc.valor_novo_desde <> p_inicio
  limit 1;
  if v_conflito is not null then
    raise exception '% já tem reajuste dos preços próprios marcado para outra data. Use a mesma data.', v_conflito
      using errcode = '22023';
  end if;
  -- reajuste já em vigor: o valor antigo ainda serve a atendimentos abertos antes da data dele
  select c.nome into v_conflito
  from public.preco_cliente pc join public.cliente c on c.id = pc.cliente_id
  where pc.cliente_id = any(p_clientes) and pc.valor_novo_desde <= priv.hoje()
    and exists (select 1 from public.atendimento a
                where a.cliente_id = pc.cliente_id and a.data < pc.valor_novo_desde
                  and a.situacao not in ('finalizado', 'cancelado'))
  limit 1;
  if v_conflito is not null then
    raise exception '% tem atendimento aberto antes do último reajuste. Finalize ou cancele antes de reajustar de novo.',
      v_conflito using errcode = '22023';
  end if;

  if p_confirmar then
    -- reajuste anterior já em vigor (sem atendimento aberto antes dele) vira o valor normal
    update public.preco_cliente pc set valor = pc.valor_novo, valor_novo = null, valor_novo_desde = null
    where pc.cliente_id = any(p_clientes) and pc.valor_novo_desde <= priv.hoje();
  end if;

  -- base = valor em vigor hoje (o reajuste por vir na mesma data é refeito a partir do valor atual)
  return query
  with base as (
    select pc.id, pc.cliente_id, c.nome as cliente, p.nome as pet, s.nome as servico,
           case when pc.valor_novo_desde <= priv.hoje() then pc.valor_novo else pc.valor end as atual
    from public.preco_cliente pc
      join public.cliente c on c.id = pc.cliente_id
      join public.servico s on s.id = pc.servico_id
      left join public.pet p on p.id = pc.pet_id
    where pc.cliente_id = any(p_clientes)
  ), gravado as (
    update public.preco_cliente pc set valor_novo = round(b.atual * v_fator, 2), valor_novo_desde = p_inicio
    from base b where p_confirmar and pc.id = b.id
    returning pc.id
  )
  select b.id, b.cliente_id, b.cliente, b.pet, b.servico, b.atual, round(b.atual * v_fator, 2)
  from base b
  order by b.cliente, b.pet nulls first, b.servico;
end $$;

revoke execute on function public.reajustar_precos_proprios(date, numeric, uuid[], boolean) from public, anon;
grant execute on function public.reajustar_precos_proprios(date, numeric, uuid[], boolean) to authenticated;
