-- 200100 · Preço em 2 níveis (Thábata 16/12, item 16): tabela por espécie e porte (P/M/G) + preço do pet.
-- Saem o "preço do cliente" (valia para todos os pets) e o "preço exclusivo da raça": os que existirem viram
-- preço de cada pet, com o mesmo valor (nenhum preço muda para o cliente).
-- O preço do pet vale a partir de uma data (preco_cliente.desde; vazio = sempre, como os antigos): quando o
-- Carlos muda o valor num atendimento, o valor novo vale daquele dia em diante (guardar_preco_pet). O reajuste
-- por percentual dos preços dos pets continua o mesmo (reajustar_precos_proprios).
-- A tabela preco_cliente continua com o nome antigo (para não mexer em histórico, fase de testes e backup).

alter table public.preco_cliente add column desde date;
comment on column public.preco_cliente.desde is
  'Primeiro dia em que o preço do pet vale (vazio = sempre). Antes dele vale a tabela.';

-- 1. preço do cliente (sem pet) → um preço para cada pet ativo do cliente que ainda não tem o seu
with novos as (
  insert into public.preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
  select pc.empresa_id, pc.cliente_id, p.id, pc.servico_id, pc.valor
  from public.preco_cliente pc
  join public.pet p on p.cliente_id = pc.cliente_id and p.ativo
  where pc.pet_id is null
    and not exists (select 1 from public.preco_cliente x
                    where x.cliente_id = pc.cliente_id and x.pet_id = p.id and x.servico_id = pc.servico_id)
  returning id, cliente_id, servico_id
)
insert into public.preco_cliente_vigencia (empresa_id, preco_cliente_id, valor, vigencia_inicio)
select v.empresa_id, n.id, v.valor, v.vigencia_inicio
from novos n
join public.preco_cliente velho on velho.cliente_id = n.cliente_id and velho.servico_id = n.servico_id and velho.pet_id is null
join public.preco_cliente_vigencia v on v.preco_cliente_id = velho.id;

delete from public.preco_cliente where pet_id is null;

-- 2. preço exclusivo da raça → preço de cada pet ativo da raça sem preço próprio: o valor que vale hoje
--    (encerrado hoje = nada) e os valores futuros já marcados (um "encerrar" futuro não vira preço).
with hoje as (
  select distinct on (pr.raca_id, pr.servico_id) pr.raca_id, pr.servico_id, pr.valor
  from public.preco_raca pr
  where pr.vigencia_inicio <= priv.hoje()
  order by pr.raca_id, pr.servico_id, pr.vigencia_inicio desc
), novos as (
  insert into public.preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
  select p.empresa_id, p.cliente_id, p.id, h.servico_id, h.valor
  from hoje h
  join public.pet p on p.raca_id = h.raca_id and p.ativo
  where h.valor is not null
    and not exists (select 1 from public.preco_cliente x where x.pet_id = p.id and x.servico_id = h.servico_id)
  returning id, pet_id, servico_id
)
insert into public.preco_cliente_vigencia (empresa_id, preco_cliente_id, valor, vigencia_inicio)
select pr.empresa_id, n.id, pr.valor, pr.vigencia_inicio
from novos n
join public.pet p on p.id = n.pet_id
join public.preco_raca pr on pr.raca_id = p.raca_id and pr.servico_id = n.servico_id
where pr.vigencia_inicio > priv.hoje() and pr.valor is not null;

delete from public.preco_raca;
-- ninguém grava mais preço de raça (a tela saiu; um celular com a versão antiga recebe erro)
alter table public.preco_raca add constraint preco_raca_saiu check (false) not valid;
update priv.modo_teste_tipo set no_menu = false where tabela = 'preco_raca';

-- 3. todo preço próprio é de um pet
alter table public.preco_cliente add constraint preco_cliente_do_pet check (pet_id is not null);

-- 4. preço vigente: preço do pet na data (a partir de "desde"; vigência mais recente até a data, senão o valor
--    inicial) → tabela vigente por espécie e porte
create or replace function public.preco_vigente(p_pet uuid, p_servico uuid, p_data date)
returns numeric
language sql stable set search_path = '' as $$
  with pet as (
    select id, empresa_id, cliente_id, especie_id, porte from public.pet where id = p_pet
  ), tabela as (
    select t.id from public.tabela_preco t, pet where t.empresa_id = pet.empresa_id and t.vigencia_inicio <= p_data
    order by t.vigencia_inicio desc limit 1
  )
  select coalesce(
    (select coalesce(
              (select v.valor from public.preco_cliente_vigencia v
                where v.preco_cliente_id = pc.id and v.vigencia_inicio <= p_data
                order by v.vigencia_inicio desc limit 1),
              pc.valor)
       from public.preco_cliente pc, pet
      where pc.pet_id = pet.id and pc.servico_id = p_servico and (pc.desde is null or pc.desde <= p_data)),
    (select ps.valor from public.preco_servico ps, pet, tabela
      where ps.tabela_preco_id = tabela.id and ps.servico_id = p_servico
        and ps.especie_id = pet.especie_id and ps.porte = pet.porte)
  )
$$;

-- 5. guardar o preço do pet a partir de um dia (o dia do atendimento em que o Carlos mudou o valor, ou hoje).
--    Os valores marcados para depois desse dia (ex.: reajuste de 2027) continuam.
create function public.guardar_preco_pet(p_pet uuid, p_servico uuid, p_valor numeric, p_desde date)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_pet public.pet;
  v_pc  public.preco_cliente;
begin
  if not priv.is_admin() then
    raise exception 'Só o administrador muda preço' using errcode = '42501';
  end if;
  if p_valor is null or p_valor < 0 or p_desde is null then
    raise exception 'Diga o valor e a data' using errcode = '22023';
  end if;
  select * into v_pet from public.pet where id = p_pet;
  if v_pet.id is null then
    raise exception 'Pet não encontrado' using errcode = '22023';
  end if;
  -- mesmo valor que já vale no dia: nada a guardar
  if public.preco_vigente(p_pet, p_servico, p_desde) = p_valor then
    return;
  end if;

  select * into v_pc from public.preco_cliente where pet_id = p_pet and servico_id = p_servico for update;
  if v_pc.id is null then
    insert into public.preco_cliente (cliente_id, pet_id, servico_id, valor, desde)
    values (v_pet.cliente_id, p_pet, p_servico, p_valor, p_desde);
  elsif v_pc.desde is not null and p_desde < v_pc.desde then
    -- começa mais cedo: o valor de antes passa a ser uma vigência na data antiga
    insert into public.preco_cliente_vigencia (preco_cliente_id, valor, vigencia_inicio)
    values (v_pc.id, v_pc.valor, v_pc.desde)
    on conflict on constraint preco_cliente_vigencia_preco_data_uq do nothing;
    update public.preco_cliente set valor = p_valor, desde = p_desde where id = v_pc.id;
  elsif v_pc.desde = p_desde then
    update public.preco_cliente set valor = p_valor where id = v_pc.id;
  else
    insert into public.preco_cliente_vigencia (preco_cliente_id, valor, vigencia_inicio)
    values (v_pc.id, p_valor, p_desde)
    on conflict on constraint preco_cliente_vigencia_preco_data_uq do update set valor = excluded.valor;
  end if;
end $$;

revoke execute on function public.guardar_preco_pet(uuid, uuid, numeric, date) from public, anon;
grant execute on function public.guardar_preco_pet(uuid, uuid, numeric, date) to authenticated;
