-- 0179 · U63 · Cliente mensal sem dia fixo (Thábata 14/12; requisitos: Agenda e recorrência → Mensal sem dia fixo).
-- Clientes que fazem cerca de um banho por mês, sem dia nem van fixos (os "roxos" da AGENDA.xlsx do Carlos).
-- Não geram atendimento na agenda: o cliente aparece em "A encaixar" quando chega a vez dele e o Carlos
-- encaixa onde tiver vaga (vira um atendimento comum, origem 'encaixe').
-- - A vez dele ("vence") = 1 mês depois do último atendimento não cancelado (inclusive um já marcado no futuro);
--   sem nenhum, a data de início. Nunca antes do início nem antes do "pular até".
-- - Aparece na lista a partir de 7 dias antes de vencer; depois de vencido, fica marcado como atrasado (D-193).
-- - "Pular este mês": pular_ate = 1 mês depois da vez (ou de hoje, se já atrasado): sai da lista e volta no mês seguinte.
-- - Já ter um atendimento marcado no futuro tira o cliente da lista (o vence passa para 1 mês depois dele).
-- Um registro por cliente; "deixar de ser mensal" desliga (ativo = false). Só o admin; a van não lê.

create table public.cliente_mensal (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id  uuid not null references public.cliente(id) on delete cascade,
  inicio      date not null default priv.hoje(),
  pular_ate   date,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (cliente_id)
);
comment on table public.cliente_mensal is
  'Cliente mensal sem dia fixo (U63): entra em "A encaixar" cerca de 1 mês depois do último atendimento.';

select priv.preparar_tabela('public.cliente_mensal'::regclass);
select priv.politica_admin('public.cliente_mensal'::regclass);
select priv.fk_empresa('public.cliente_mensal'::regclass, 'cliente_id', 'public.cliente'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('cliente_mensal', 'Mensal sem dia fixo', 21, false, false,
  $d$'Mensal sem dia fixo desde ' || to_char(t.inicio, 'DD/MM/YYYY')$d$);

-- Vez de um mensal (a RLS deixa só o admin ler cliente_mensal; para os outros, null).
create function public.mensal_vence(p_mensal uuid) returns date
language sql stable security invoker set search_path = '' as $$
  select greatest(
    m.inicio,
    coalesce(m.pular_ate, m.inicio),
    coalesce((select (max(a.data) + interval '1 month')::date from public.atendimento a
               where a.cliente_id = m.cliente_id and a.situacao <> 'cancelado'), m.inicio))
  from public.cliente_mensal m where m.id = p_mensal
$$;

-- Mensais que estão na vez: vencem em até 7 dias ou já venceram. Do mais atrasado para o mais novo.
create function public.mensais_a_encaixar()
returns table (id uuid, cliente_id uuid, ultimo date, vence date, atrasado boolean)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
  select x.id, x.cliente_id, x.ultimo, x.vence, x.vence < priv.hoje()
  from (
    select m.id, m.cliente_id, public.mensal_vence(m.id) as vence,
           (select max(a.data) from public.atendimento a
             where a.cliente_id = m.cliente_id and a.situacao <> 'cancelado') as ultimo
    from public.cliente_mensal m
    join public.cliente c on c.id = m.cliente_id and c.ativo
    where m.ativo
  ) x
  where x.vence <= priv.hoje() + 7
  order by x.vence, x.cliente_id;
end $$;

-- "Pular este mês": volta 1 mês depois da vez de agora (de hoje, se já atrasado). Devolve a nova vez.
create function public.pular_mes_mensal(p_mensal uuid) returns date
language plpgsql security invoker set search_path = '' as $$
declare
  m public.cliente_mensal;
  v_nova date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into m from public.cliente_mensal where id = p_mensal for update;
  if not found or not m.ativo then
    raise exception 'Cliente mensal não encontrado' using errcode = 'P0002';
  end if;
  v_nova := (greatest(public.mensal_vence(m.id), priv.hoje()) + interval '1 month')::date;
  update public.cliente_mensal set pular_ate = v_nova where id = p_mensal;
  return v_nova;
end $$;

revoke execute on function public.mensal_vence(uuid), public.mensais_a_encaixar(), public.pular_mes_mensal(uuid)
  from public, anon;
grant execute on function public.mensal_vence(uuid), public.mensais_a_encaixar(), public.pular_mes_mensal(uuid)
  to authenticated;
