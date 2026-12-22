-- Tata 22/12: cliente com 3 pets, dois na agenda fixa quinzenal e um mensal sem dia fixo. O mensal passa a poder ser
-- só de alguns pets (cliente_mensal_pet). Com pets escolhidos, a vez conta só os atendimentos que tiveram um desses
-- pets (os banhos quinzenais dos outros não empurram a vez). Sem pets escolhidos, vale para o cliente todo, como antes.
-- Nada muda em agendamento nenhum.
create table public.cliente_mensal_pet (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_mensal_id uuid not null references public.cliente_mensal(id) on delete cascade,
  pet_id            uuid not null references public.pet(id) on delete cascade,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (cliente_mensal_id, pet_id)
);
comment on table public.cliente_mensal_pet is 'Pets do mensal sem dia fixo (vazio = todos os pets do cliente). Só admin.';
select priv.preparar_tabela('public.cliente_mensal_pet'::regclass);
select priv.politica_admin('public.cliente_mensal_pet'::regclass);
select priv.fk_empresa('public.cliente_mensal_pet'::regclass, 'cliente_mensal_id', 'public.cliente_mensal'::regclass);
select priv.fk_empresa('public.cliente_mensal_pet'::regclass, 'pet_id', 'public.pet'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('cliente_mensal_pet', 'Pet do mensal sem dia fixo', 21, false, false, $d$'Pet do mensal'$d$);

-- último atendimento que conta para o mensal (com pets escolhidos, só os que tiveram um deles)
create function public.mensal_ultimo(p_mensal uuid) returns date
language sql stable security invoker set search_path = '' as $$
  select max(a.data) from public.cliente_mensal m
  join public.atendimento a on a.cliente_id = m.cliente_id and a.situacao <> 'cancelado'
  where m.id = p_mensal
    and (not exists (select 1 from public.cliente_mensal_pet mp where mp.cliente_mensal_id = m.id)
         or exists (select 1 from public.atendimento_item i join public.cliente_mensal_pet mp
                      on mp.pet_id = i.pet_id and mp.cliente_mensal_id = m.id
                    where i.atendimento_id = a.id))
$$;
revoke execute on function public.mensal_ultimo(uuid) from public, anon;
grant execute on function public.mensal_ultimo(uuid) to authenticated;

create or replace function public.mensal_vence(p_mensal uuid) returns date
language sql stable security invoker set search_path = '' as $$
  select greatest(
    m.inicio,
    coalesce(m.pular_ate, m.inicio),
    coalesce((date_trunc('month', public.mensal_ultimo(m.id)) + interval '1 month')::date, m.inicio))
  from public.cliente_mensal m where m.id = p_mensal
$$;

create or replace function public.mensais_a_encaixar()
returns table (id uuid, cliente_id uuid, ultimo date, vence date, atrasado boolean)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
  select x.id, x.cliente_id, x.ultimo, x.vence,
         priv.hoje() >= (date_trunc('month', x.vence) + interval '1 month')::date
  from (
    select m.id, m.cliente_id, public.mensal_vence(m.id) as vence, public.mensal_ultimo(m.id) as ultimo
    from public.cliente_mensal m
    join public.cliente c on c.id = m.cliente_id and c.ativo
    where m.ativo
  ) x
  where x.vence <= priv.hoje()
  order by x.vence, x.cliente_id;
end $$;

notify pgrst, 'reload schema';
