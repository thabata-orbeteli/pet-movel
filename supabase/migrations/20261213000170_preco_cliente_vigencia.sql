-- 0170 · U59 · Preços próprios com várias datas (D-187 respondida: opção B, "preciso de liberdade")
-- Troca preco_cliente.valor_novo/valor_novo_desde (0169) por uma tabela de vigências: cada linha é o valor que
-- passa a valer numa data. preco_cliente.valor continua sendo o valor de antes da primeira vigência (o "inicial",
-- D-188). preco_vigente usa a vigência mais recente com início <= data do atendimento; sem nenhuma, o valor inicial.
-- Os finalizados nunca mudam (os valores ficam gravados no atendimento ao finalizar).

create table public.preco_cliente_vigencia (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  preco_cliente_id uuid not null references public.preco_cliente(id) on delete cascade,
  valor            numeric(10,2) not null check (valor >= 0),
  vigencia_inicio  date not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint preco_cliente_vigencia_preco_data_uq unique (preco_cliente_id, vigencia_inicio)
);
comment on table public.preco_cliente_vigencia is
  'Valor do preço próprio a partir de uma data (reajuste dos preços próprios, U59). Antes da primeira: preco_cliente.valor.';

select priv.preparar_tabela('public.preco_cliente_vigencia'::regclass);
select priv.politica_admin('public.preco_cliente_vigencia'::regclass);
select priv.fk_empresa('public.preco_cliente_vigencia'::regclass, 'preco_cliente_id', 'public.preco_cliente'::regclass);

-- fase de testes: vai junto com o preço do cliente (não aparece sozinha no menu)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('preco_cliente_vigencia', 'Preço do cliente a partir de uma data', 13, false, false,
  $d$to_char(t.vigencia_inicio, 'DD/MM/YYYY') || ' · ' || priv.mt_reais(t.valor)$d$);

-- valor novo marcado (U57) vira vigência; o valor de hoje continua em preco_cliente.valor
insert into public.preco_cliente_vigencia (empresa_id, preco_cliente_id, valor, vigencia_inicio)
select empresa_id, id, valor_novo, valor_novo_desde from public.preco_cliente where valor_novo_desde is not null;

alter table public.preco_cliente drop constraint preco_cliente_valor_novo_com_data;
alter table public.preco_cliente drop column valor_novo, drop column valor_novo_desde;

create or replace function public.preco_vigente(p_pet uuid, p_servico uuid, p_data date)
returns numeric
language sql stable set search_path = '' as $$
  with pet as (
    select id, empresa_id, cliente_id, raca_id, especie_id, porte from public.pet where id = p_pet
  ), tabela as (
    select t.id from public.tabela_preco t, pet where t.empresa_id = pet.empresa_id and t.vigencia_inicio <= p_data
    order by t.vigencia_inicio desc limit 1
  ), proprio as (
    -- preço próprio na data: vigência mais recente até a data, senão o valor inicial
    select pc.pet_id, coalesce(
             (select v.valor from public.preco_cliente_vigencia v
               where v.preco_cliente_id = pc.id and v.vigencia_inicio <= p_data
               order by v.vigencia_inicio desc limit 1),
             pc.valor) as valor
    from public.preco_cliente pc, pet
    where pc.cliente_id = pet.cliente_id and pc.servico_id = p_servico
      and (pc.pet_id = pet.id or pc.pet_id is null)
  )
  select coalesce(
    (select valor from proprio where pet_id is not null),
    (select valor from proprio where pet_id is null),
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
-- Cria uma vigência na data (mesma data: substitui). Base = valor que vale no dia anterior à data, então
-- reajustes seguidos em datas diferentes se somam e refazer a mesma data parte do valor de antes dela.
-- Sem recusas por outro reajuste marcado ou atendimento aberto: cada atendimento usa o valor da sua data.
create or replace function public.reajustar_precos_proprios(p_inicio date, p_percentual numeric, p_clientes uuid[],
                                                            p_confirmar boolean default false)
returns table (preco_id uuid, cliente_id uuid, cliente text, pet text, servico text, atual numeric, novo numeric)
language plpgsql security invoker set search_path = '' as $$
declare
  v_fator numeric := 1 + coalesce(p_percentual, 0) / 100;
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

  return query
  with base as (
    select pc.id, pc.empresa_id, pc.cliente_id as cli, c.nome as cliente_nome, p.nome as pet_nome, s.nome as servico_nome,
           coalesce((select v.valor from public.preco_cliente_vigencia v
                      where v.preco_cliente_id = pc.id and v.vigencia_inicio < p_inicio
                      order by v.vigencia_inicio desc limit 1), pc.valor) as base_valor
    from public.preco_cliente pc
      join public.cliente c on c.id = pc.cliente_id
      join public.servico s on s.id = pc.servico_id
      left join public.pet p on p.id = pc.pet_id
    where pc.cliente_id = any(p_clientes)
  ), gravado as (
    insert into public.preco_cliente_vigencia (empresa_id, preco_cliente_id, valor, vigencia_inicio)
    select b.empresa_id, b.id, round(b.base_valor * v_fator, 2), p_inicio from base b where p_confirmar
    on conflict on constraint preco_cliente_vigencia_preco_data_uq do update set valor = excluded.valor
    returning 1
  )
  select b.id, b.cli, b.cliente_nome, b.pet_nome, b.servico_nome, b.base_valor, round(b.base_valor * v_fator, 2)
  from base b
  order by b.cliente_nome, b.pet_nome nulls first, b.servico_nome;
end $$;
