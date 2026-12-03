-- 0016 · Agenda: recorrência, atendimento, itens, pedidos "a encaixar" e escala (T12)
-- Ciclo de 4 semanas A–D; a semana de 30/11/2026 é D.
-- A agenda projetada (8 semanas) nasce das recorrências; "para sempre" encerra a recorrência
-- numa data e cria outra a partir dela, refazendo só os dias que ninguém alterou.
-- A van passa a ler só os clientes, pets e condomínios dos atendimentos dela (ontem, hoje e
-- amanhã) e, de contatos, só nome e "quem é" de leva e busca, sem telefone (v_contato_equipe).

create type public.frequencia          as enum ('semanal', 'quinzenal', 'mensal');
create type public.quinzena            as enum ('AC', 'BD');
create type public.situacao_atendimento as enum ('agendado', 'em_andamento', 'finalizado', 'cancelado');
create type public.origem_atendimento  as enum ('projetado', 'manual', 'encaixe');
create type public.origem_item         as enum ('agendado', 'a_mais');
create type public.situacao_pedido     as enum ('aberto', 'encaixado', 'cancelado');

-- ---------------------------------------------------------------- datas e ciclo
-- "Hoje" no horário de Brasília
create function priv.hoje() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- Letra da semana do ciclo (A, B, C ou D) de uma data
create function public.semana_ciclo(p_data date) returns text
language sql immutable set search_path = '' as $$
  select (array['A', 'B', 'C', 'D'])[
    ((((date_trunc('week', p_data)::date - date '2026-11-30') / 7 + 3) % 4 + 4) % 4) + 1]
$$;

-- ---------------------------------------------------------------- recorrência (posição-padrão)
create table public.recorrencia (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id       uuid not null references public.cliente(id),
  frequencia       public.frequencia not null,
  quinzena         public.quinzena,            -- só quinzenal: A+C ou B+D
  semana_do_mes    smallint,                   -- só mensal: 1ª a 4ª, ou -1 = última
  dia_semana       smallint not null check (dia_semana between 1 and 6),   -- 1 = segunda … 6 = sábado
  van_id           uuid not null references public.van(id),
  posicao          int not null default 99,    -- ordem na lista do dia
  janela_inicio    time,
  janela_fim       time,
  vigencia_inicio  date not null,
  vigencia_fim     date,                       -- exclusiva: vale até o dia anterior
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((frequencia = 'quinzenal') = (quinzena is not null)),
  check ((frequencia = 'mensal') = (semana_do_mes is not null)),
  check (semana_do_mes is null or semana_do_mes in (1, 2, 3, 4, -1)),
  check (vigencia_fim is null or vigencia_fim > vigencia_inicio),
  check ((janela_inicio is null) = (janela_fim is null)),
  check (janela_inicio is null or (janela_inicio >= '08:00' and janela_fim <= '17:00'
         and janela_inicio < janela_fim
         and extract(minute from janela_inicio) in (0, 30) and extract(minute from janela_fim) in (0, 30)
         and extract(second from janela_inicio) = 0 and extract(second from janela_fim) = 0))
);
create index recorrencia_cliente_idx on public.recorrencia (cliente_id);

-- Pets e serviços-padrão da recorrência
create table public.recorrencia_item (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  recorrencia_id  uuid not null references public.recorrencia(id) on delete cascade,
  pet_id          uuid not null references public.pet(id),
  servico_id      uuid not null references public.servico(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (recorrencia_id, pet_id, servico_id)
);

-- ---------------------------------------------------------------- atendimento
create table public.atendimento (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null default priv.empresa_id() references public.empresa(id),
  data                  date not null,
  van_id                uuid not null references public.van(id),
  cliente_id            uuid not null references public.cliente(id),
  ordem                 int not null default 99,
  situacao              public.situacao_atendimento not null default 'agendado',
  janela_inicio         time,
  janela_fim            time,
  recorrencia_id        uuid references public.recorrencia(id),
  origem                public.origem_atendimento not null default 'manual',
  alterado_manualmente  boolean not null default false,
  hora_no_local         timestamptz,
  hora_iniciado         timestamptz,
  hora_finalizado       timestamptz,
  hora_entregue         timestamptz,
  alerta_motivo         text,
  alerta_em             timestamptz,
  recado_equipe         text,                 -- recado da van para o Carlos
  conflito_conferir     boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check ((janela_inicio is null) = (janela_fim is null)),
  check (janela_inicio is null or janela_inicio < janela_fim),
  check ((situacao = 'finalizado') = (hora_finalizado is not null))
);
create index atendimento_dia_idx on public.atendimento (empresa_id, data, van_id, ordem);
create index atendimento_cliente_idx on public.atendimento (cliente_id, data);
-- Um atendimento projetado por recorrência e data
create unique index atendimento_recorrencia_data_uq on public.atendimento (recorrencia_id, data)
  where recorrencia_id is not null;

create table public.atendimento_item (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_id  uuid not null references public.atendimento(id) on delete cascade,
  pet_id          uuid not null references public.pet(id),
  servico_id      uuid not null references public.servico(id),
  origem          public.origem_item not null default 'agendado',
  feito           boolean,                   -- confirmado na finalização (etapa 3)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (atendimento_id, pet_id, servico_id)
);
create index atendimento_item_pet_idx on public.atendimento_item (pet_id);

-- Planejamento mexido pelo Carlos: a projeção não refaz mais este dia
create function priv.marcar_alterado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and current_setting('app.projetando', true) is distinct from 'sim'
     and new.origem = 'projetado' and not new.alterado_manualmente
     and (new.data, new.van_id, new.ordem, new.situacao, new.janela_inicio, new.janela_fim)
         is distinct from (old.data, old.van_id, old.ordem, old.situacao, old.janela_inicio, old.janela_fim) then
    new.alterado_manualmente := true;
  end if;
  return new;
end $$;
create trigger trg_atendimento_alterado before update on public.atendimento
  for each row execute function priv.marcar_alterado();

create function priv.marcar_alterado_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and current_setting('app.projetando', true) is distinct from 'sim' then
    update public.atendimento set alterado_manualmente = true
    where id = coalesce(new.atendimento_id, old.atendimento_id) and origem = 'projetado' and not alterado_manualmente;
  end if;
  return null;
end $$;
create trigger trg_atendimento_item_alterado after insert or update or delete on public.atendimento_item
  for each row execute function priv.marcar_alterado_item();

-- ---------------------------------------------------------------- pedidos "a encaixar"
create table public.pedido_encaixe (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id      uuid not null references public.cliente(id),
  pedido          text not null,
  data_pedido     date not null default priv.hoje(),
  situacao        public.situacao_pedido not null default 'aberto',
  atendimento_id  uuid references public.atendimento(id),
  recorrencia_id  uuid references public.recorrencia(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index pedido_encaixe_aberto_idx on public.pedido_encaixe (empresa_id, data_pedido) where situacao = 'aberto';

-- ---------------------------------------------------------------- escala do dia
create table public.escala (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  data           date not null,
  van_id         uuid not null references public.van(id),
  prestador_id   uuid not null references public.prestador(id),
  funcao         public.funcao_prestador not null,
  confirmado_em  timestamptz,                -- a van confirmou quem está nela
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (data, van_id, prestador_id),
  unique (data, prestador_id)                -- a mesma pessoa não está em duas vans no dia
);

-- ---------------------------------------------------------------- RLS, auditoria, empresa
do $$
declare t text;
begin
  foreach t in array array['recorrencia','recorrencia_item','atendimento','atendimento_item','pedido_encaixe','escala'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('recorrencia', 'cliente_id', 'cliente'), ('recorrencia', 'van_id', 'van'),
    ('recorrencia_item', 'recorrencia_id', 'recorrencia'), ('recorrencia_item', 'pet_id', 'pet'),
    ('recorrencia_item', 'servico_id', 'servico'),
    ('atendimento', 'van_id', 'van'), ('atendimento', 'cliente_id', 'cliente'),
    ('atendimento', 'recorrencia_id', 'recorrencia'),
    ('atendimento_item', 'atendimento_id', 'atendimento'), ('atendimento_item', 'pet_id', 'pet'),
    ('atendimento_item', 'servico_id', 'servico'),
    ('pedido_encaixe', 'cliente_id', 'cliente'), ('pedido_encaixe', 'atendimento_id', 'atendimento'),
    ('pedido_encaixe', 'recorrencia_id', 'recorrencia'),
    ('escala', 'van_id', 'van'), ('escala', 'prestador_id', 'prestador')
  ) v(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;

-- ---------------------------------------------------------------- o que a van lê
-- Janela de dias que a van enxerga: ontem, hoje e amanhã (lista guardada para trabalhar sem sinal)
create function priv.atendimentos_da_van() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id), '{}') from public.atendimento
  where van_id = priv.van_id() and empresa_id = priv.empresa_id()
    and data between priv.hoje() - 1 and priv.hoje() + 1
$$;

create function priv.clientes_da_van() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct cliente_id), '{}') from public.atendimento
  where id = any (priv.atendimentos_da_van())
$$;

create function priv.pets_da_van() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct pet_id), '{}') from public.atendimento_item
  where atendimento_id = any (priv.atendimentos_da_van())
$$;

grant execute on function priv.atendimentos_da_van(), priv.clientes_da_van(), priv.pets_da_van(), priv.hoje()
  to authenticated;

-- Antes a van lia todos os clientes, pets, condomínios e contatos da empresa
drop policy empresa_le on public.cliente;
drop policy empresa_le on public.pet;
drop policy empresa_le on public.condominio;
drop policy empresa_le on public.contato;

create policy van_le on public.cliente for select to authenticated
  using (id = any ((select priv.clientes_da_van())::uuid[]));
create policy van_le on public.pet for select to authenticated
  using (id = any ((select priv.pets_da_van())::uuid[]));
create policy van_le on public.condominio for select to authenticated
  using (id in (select c.condominio_id from public.cliente c where c.id = any ((select priv.clientes_da_van())::uuid[])));
create policy van_le on public.atendimento for select to authenticated
  using (id = any ((select priv.atendimentos_da_van())::uuid[]));
create policy van_le on public.atendimento_item for select to authenticated
  using (atendimento_id = any ((select priv.atendimentos_da_van())::uuid[]));
create policy van_le on public.escala for select to authenticated
  using (van_id = (select priv.van_id()) and empresa_id = (select priv.empresa_id())
         and data between (select priv.hoje()) - 1 and (select priv.hoje()) + 1);

-- Contatos para a equipe: só leva e busca, nome e "quem é", sem telefone, principal primeiro
create view public.v_contato_equipe with (security_barrier) as
  select c.id, c.cliente_id, c.nome, c.quem_e, c.principal_leva_busca as principal
  from public.contato c
  where c.leva_busca
    and c.empresa_id = (select priv.empresa_id())
    and ((select priv.is_admin()) or c.cliente_id = any ((select priv.clientes_da_van())::uuid[]));

revoke all on public.v_contato_equipe from anon, authenticated;
grant select on public.v_contato_equipe to authenticated;

-- ---------------------------------------------------------------- projeção
-- A recorrência cai nesta data?
create function public.recorrencia_cai_em(r public.recorrencia, p_data date) returns boolean
language sql immutable set search_path = '' as $$
  select p_data >= r.vigencia_inicio
     and (r.vigencia_fim is null or p_data < r.vigencia_fim)
     and extract(isodow from p_data) = r.dia_semana
     and case r.frequencia
           when 'semanal' then true
           when 'quinzenal' then position(public.semana_ciclo(p_data) in r.quinzena::text) > 0
           when 'mensal' then case
             when r.semana_do_mes = -1 then extract(month from p_data + 7) <> extract(month from p_data)
             else (extract(day from p_data)::int - 1) / 7 + 1 = r.semana_do_mes end
         end
$$;

-- Cria os atendimentos que faltam de hoje até p_ate (padrão: 8 semanas). Não mexe no que existe.
-- security invoker: só o admin consegue gravar. Devolve quantos criou.
create function public.projetar_agenda(p_ate date default null, p_recorrencia uuid default null)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_ate  date := coalesce(p_ate, priv.hoje() + 56);
  v_n    int;
begin
  perform set_config('app.projetando', 'sim', true);
  with novos as (
    insert into public.atendimento
      (data, van_id, cliente_id, ordem, janela_inicio, janela_fim, recorrencia_id, origem)
    select d::date, r.van_id, r.cliente_id, r.posicao, r.janela_inicio, r.janela_fim, r.id, 'projetado'
    from public.recorrencia r
    join public.cliente c on c.id = r.cliente_id and c.ativo
    cross join generate_series(greatest(priv.hoje(), r.vigencia_inicio), v_ate, interval '1 day') d
    where (p_recorrencia is null or r.id = p_recorrencia)
      and public.recorrencia_cai_em(r, d::date)
      -- O cliente já tem esse dia (dia alterado de uma posição anterior, cancelado pelo Carlos,
      -- ou agendado à mão): não cria outro
      and not exists (select 1 from public.atendimento a
                       where a.cliente_id = r.cliente_id and a.data = d::date
                         and (a.recorrencia_id is not null or a.situacao <> 'cancelado'))
    on conflict (recorrencia_id, data) where recorrencia_id is not null do nothing
    returning id, recorrencia_id
  ), itens as (
    insert into public.atendimento_item (atendimento_id, pet_id, servico_id, origem)
    select n.id, ri.pet_id, ri.servico_id, 'agendado'
    from novos n join public.recorrencia_item ri on ri.recorrencia_id = n.recorrencia_id
    returning 1
  )
  select count(*) into v_n from novos;
  perform set_config('app.projetando', '', true);
  return v_n;
end $$;

-- "Para sempre": encerra a recorrência em p_a_partir e cria outra igual com as mudanças;
-- os dias projetados a partir da data que ninguém alterou são refeitos. Devolve a nova.
-- p_mudancas: campos de recorrencia a trocar (frequencia, quinzena, semana_do_mes, dia_semana,
-- van_id, posicao, janela_inicio, janela_fim). p_itens: nova lista [{pet_id, servico_id}] ou null = mantém.
create function public.alterar_recorrencia(p_recorrencia uuid, p_a_partir date, p_mudancas jsonb,
                                           p_itens jsonb default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_velha public.recorrencia;
  v_nova  uuid;
begin
  select * into v_velha from public.recorrencia where id = p_recorrencia;
  if not found then
    raise exception 'Recorrência não encontrada' using errcode = 'P0002';
  end if;
  if p_a_partir < priv.hoje() then
    raise exception 'A mudança "para sempre" vale de hoje em diante' using errcode = '22023';
  end if;
  if p_a_partir <= v_velha.vigencia_inicio then
    raise exception 'A data precisa ser depois do início desta posição' using errcode = '22023';
  end if;

  update public.recorrencia set vigencia_fim = p_a_partir where id = p_recorrencia;

  insert into public.recorrencia
    (cliente_id, frequencia, quinzena, semana_do_mes, dia_semana, van_id, posicao,
     janela_inicio, janela_fim, vigencia_inicio, vigencia_fim)
  select v_velha.cliente_id,
         coalesce((p_mudancas ->> 'frequencia')::public.frequencia, v_velha.frequencia),
         case when p_mudancas ? 'quinzena' then (p_mudancas ->> 'quinzena')::public.quinzena else v_velha.quinzena end,
         case when p_mudancas ? 'semana_do_mes' then (p_mudancas ->> 'semana_do_mes')::smallint else v_velha.semana_do_mes end,
         coalesce((p_mudancas ->> 'dia_semana')::smallint, v_velha.dia_semana),
         coalesce((p_mudancas ->> 'van_id')::uuid, v_velha.van_id),
         coalesce((p_mudancas ->> 'posicao')::int, v_velha.posicao),
         case when p_mudancas ? 'janela_inicio' then (p_mudancas ->> 'janela_inicio')::time else v_velha.janela_inicio end,
         case when p_mudancas ? 'janela_fim' then (p_mudancas ->> 'janela_fim')::time else v_velha.janela_fim end,
         p_a_partir, v_velha.vigencia_fim
  returning id into v_nova;

  if p_itens is null then
    insert into public.recorrencia_item (recorrencia_id, pet_id, servico_id)
    select v_nova, pet_id, servico_id from public.recorrencia_item where recorrencia_id = p_recorrencia;
  else
    insert into public.recorrencia_item (recorrencia_id, pet_id, servico_id)
    select v_nova, x.pet_id, x.servico_id from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid);
  end if;

  -- Refaz só o que ninguém alterou: dias projetados da posição antiga, ainda agendados
  perform set_config('app.projetando', 'sim', true);
  delete from public.atendimento
  where recorrencia_id = p_recorrencia and data >= p_a_partir
    and origem = 'projetado' and not alterado_manualmente and situacao = 'agendado'
    and hora_no_local is null and hora_iniciado is null;

  perform public.projetar_agenda(null, v_nova);
  return v_nova;
end $$;

-- Trocar quinzena: A+C ⇄ B+D a partir de uma data, sem perder o histórico
create function public.trocar_quinzena(p_recorrencia uuid, p_a_partir date) returns uuid
language sql security invoker set search_path = '' as $$
  select public.alterar_recorrencia(
    p_recorrencia, p_a_partir,
    jsonb_build_object('quinzena', case r.quinzena when 'AC' then 'BD' else 'AC' end))
  from public.recorrencia r
  where r.id = p_recorrencia and r.frequencia = 'quinzenal'
$$;

revoke execute on function public.semana_ciclo(date), public.recorrencia_cai_em(public.recorrencia, date),
  public.projetar_agenda(date, uuid), public.alterar_recorrencia(uuid, date, jsonb, jsonb),
  public.trocar_quinzena(uuid, date) from public, anon;
grant execute on function public.semana_ciclo(date), public.recorrencia_cai_em(public.recorrencia, date),
  public.projetar_agenda(date, uuid), public.alterar_recorrencia(uuid, date, jsonb, jsonb),
  public.trocar_quinzena(uuid, date) to authenticated;
