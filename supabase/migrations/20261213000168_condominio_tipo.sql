-- 0168 · U54 · Condomínio de prédios ou de casas
-- Em condomínio de casas a van anda lá dentro: cada cliente é uma parada sozinha (como casa fora de
-- condomínio). Em condomínio de prédios (padrão, todos os de antes) continua: atendimentos seguidos no mesmo
-- condomínio são uma parada. Os campos do cliente (torre, apto) não mudam; só os rótulos na tela.

alter table public.condominio add column tipo text not null default 'predios'
  constraint condominio_tipo_check check (tipo in ('predios', 'casas'));

comment on column public.condominio.tipo is
  'predios (padrão): clientes seguidos do condomínio são uma parada; casas: cada cliente é uma parada.';

-- Parada: mesma regra de antes, mas condomínio de casas conta como casa (parada sozinha).
create or replace function priv.paradas(p_data date, p_van uuid)
returns table (atendimento_id uuid, parada int)
language sql stable security invoker set search_path = '' as $$
  with lista as (
    select a.id, a.ordem,
           case when co.tipo = 'casas' then null else c.condominio_id end as condominio_id,
           lag(case when co.tipo = 'casas' then null else c.condominio_id end) over (order by a.ordem, a.id) as anterior
    from public.atendimento a join public.cliente c on c.id = a.cliente_id
      left join public.condominio co on co.id = c.condominio_id
    where a.data = p_data and a.van_id = p_van and a.situacao <> 'cancelado'
      and a.empresa_id = priv.empresa_id()
  )
  select id, (sum(case when condominio_id is null or anterior is null or condominio_id <> anterior then 1 else 0 end)
                over (order by ordem, id))::int
  from lista
$$;

create or replace function priv.visitas_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, visitas int, atendimentos int)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  lista as (
    select a.id, a.data, a.van_id, a.ordem, a.situacao,
           case when co.tipo = 'casas' then null else c.condominio_id end as condominio_id,
           lag(case when co.tipo = 'casas' then null else c.condominio_id end)
             over (partition by a.data, a.van_id order by a.ordem, a.id) as anterior,
           row_number() over (partition by a.data, a.van_id order by a.ordem, a.id) as pos
    from m, public.atendimento a join public.cliente c on c.id = a.cliente_id
      left join public.condominio co on co.id = c.condominio_id
    where a.empresa_id = p_empresa and a.situacao <> 'cancelado' and a.data >= m.ini and a.data < m.fim
  ),
  par as (
    select l.*, sum(case when l.condominio_id is null or l.pos = 1 or l.anterior is null
                              or l.condominio_id <> l.anterior then 1 else 0 end)
                  over (partition by l.data, l.van_id order by l.ordem, l.id) as parada
    from lista l
  )
  select p.van_id,
         count(distinct (p.data, p.parada)) filter (where p.situacao = 'finalizado')::int,
         count(*) filter (where p.situacao = 'finalizado')::int
  from par p
  group by p.van_id
$$;
