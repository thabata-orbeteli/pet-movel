-- 0022 · App da van: estrutura (T19)
-- - empresa.minutos_espera_alerta: depois de quantos minutos de espera o planejamento acende o alerta;
-- - atendimento.hora_a_caminho (preenchida pelo servidor quando a van termina o anterior) e
--   plano_alterado_em (última mudança de plano feita pelo Carlos: data, van, situação ou itens);
-- - atendimento_item.g (cão muito grande, marcado pela equipe ao finalizar);
-- - atendimento_evento: cada toque da van como chegou do celular (o id vem do celular = idempotência);
-- - aviso: o que o Carlos precisa conferir (conflito, escala diferente, sem preço…);
-- - priv.paradas(data, van): número da parada de cada atendimento;
-- - a van passa a ler todos os pets ativos dos clientes dela (para "+ Fiz outro serviço");
-- - v_prestador_equipe fica só com id e nome.
-- A van não lê atendimento_evento nem aviso; grava só pelas funções da etapa 3.

alter table public.empresa
  add column minutos_espera_alerta int not null default 10 check (minutos_espera_alerta between 1 and 120);

alter table public.atendimento
  add column hora_a_caminho    timestamptz,
  add column plano_alterado_em timestamptz;

alter table public.atendimento_item
  add column g boolean not null default false;

-- ---------------------------------------------------------------- plano alterado pelo Carlos
-- Só o admin conta (a van grava pelas funções security definer, mas priv.is_admin() olha quem chamou).
-- Não contam: a projeção (app.projetando) e os toques da van, mesmo se o admin usar as mesmas
-- funções (elas ligam app.toque_van na transação).
create function priv.conta_como_plano() returns boolean
language sql stable set search_path = '' as $$
  select priv.is_admin()
     and current_setting('app.projetando', true) is distinct from 'sim'
     and current_setting('app.toque_van', true) is distinct from 'sim'
$$;

create function priv.marcar_plano_alterado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if priv.conta_como_plano()
     and (new.data, new.van_id, new.situacao) is distinct from (old.data, old.van_id, old.situacao) then
    new.plano_alterado_em := now();
  end if;
  return new;
end $$;
create trigger trg_atendimento_plano_alterado before update on public.atendimento
  for each row execute function priv.marcar_plano_alterado();

create function priv.marcar_plano_alterado_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- atendimento criado nesta mesma transação (avulso, encaixe) ainda não é "mudança de plano"
  if priv.conta_como_plano()
     and (tg_op <> 'UPDATE' or (new.pet_id, new.servico_id, new.atendimento_id)
                                is distinct from (old.pet_id, old.servico_id, old.atendimento_id)) then
    update public.atendimento set plano_alterado_em = now()
    where id in (new.atendimento_id, old.atendimento_id) and created_at < now();
  end if;
  return null;
end $$;
create trigger trg_atendimento_item_plano_alterado after insert or update or delete on public.atendimento_item
  for each row execute function priv.marcar_plano_alterado_item();

-- ---------------------------------------------------------------- eventos da van
create type public.tipo_evento as enum ('no_local', 'iniciado', 'finalizado', 'entregue', 'avisar_carlos');
create type public.resultado_evento as enum ('aplicado', 'repetido', 'conflito');

create table public.atendimento_evento (
  id              uuid primary key,             -- gerado no celular: reenvio não duplica
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_id  uuid not null references public.atendimento(id),
  tipo            public.tipo_evento not null,
  hora_celular    timestamptz not null,
  hora_servidor   timestamptz not null default now(),
  dados           jsonb not null default '{}',
  usuario_id      uuid references public.usuario(id),
  van_id          uuid references public.van(id),
  resultado       public.resultado_evento not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index atendimento_evento_atendimento_idx on public.atendimento_evento (atendimento_id, hora_celular);

-- ---------------------------------------------------------------- avisos para o Carlos
create table public.aviso (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  tipo            text not null check (tipo ~ '^[a-z_]+$'),   -- conflito, escala_diferente, sem_preco…
  atendimento_id  uuid references public.atendimento(id) on delete set null,  -- o aviso fica
  van_id          uuid references public.van(id),
  data            date,
  texto           text not null,
  resolvido_em    timestamptz,
  resolvido_por   uuid references public.usuario(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((resolvido_em is null) = (resolvido_por is null))
);
create index aviso_aberto_idx on public.aviso (empresa_id, created_at) where resolvido_em is null;

do $$
declare t text;
begin
  foreach t in array array['atendimento_evento', 'aviso'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('atendimento_evento', 'atendimento_id', 'atendimento'), ('atendimento_evento', 'usuario_id', 'usuario'),
    ('atendimento_evento', 'van_id', 'van'),
    ('aviso', 'van_id', 'van'), ('aviso', 'resolvido_por', 'usuario')
  ) x(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;

-- aviso → atendimento da mesma empresa; atendimento apagado (dia que saiu da projeção) deixa o aviso sem ele
alter table public.aviso add constraint aviso_atendimento_id_empresa_fk
  foreign key (atendimento_id, empresa_id) references public.atendimento (id, empresa_id) on delete set null (atendimento_id);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.aviso;
  end if;
end $$;

-- ---------------------------------------------------------------- paradas
-- Atendimentos seguidos (não cancelados) da mesma van e dia, no mesmo condomínio, são uma parada.
-- Casa (sem condomínio) é sempre uma parada sozinha. Ordem = a da lista (ordem, id).
create function priv.paradas(p_data date, p_van uuid)
returns table (atendimento_id uuid, parada int)
language sql stable security invoker set search_path = '' as $$
  with lista as (
    select a.id, a.ordem, c.condominio_id,
           lag(c.condominio_id) over (order by a.ordem, a.id) as anterior
    from public.atendimento a join public.cliente c on c.id = a.cliente_id
    where a.data = p_data and a.van_id = p_van and a.situacao <> 'cancelado'
      and a.empresa_id = priv.empresa_id()
  )
  select id, (sum(case when condominio_id is null or anterior is null or condominio_id <> anterior then 1 else 0 end)
                over (order by ordem, id))::int
  from lista
$$;
revoke execute on function priv.paradas(date, uuid) from public;
grant execute on function priv.paradas(date, uuid) to authenticated;

-- ---------------------------------------------------------------- o que a van lê
-- Pets: os dos atendimentos e todos os pets ativos dos clientes da van ("+ Fiz outro serviço")
create or replace function priv.pets_da_van() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct id), '{}') from (
    select pet_id as id from public.atendimento_item where atendimento_id = any (priv.atendimentos_da_van())
    union
    select id from public.pet where cliente_id = any (priv.clientes_da_van()) and ativo
  ) x
$$;

-- Prestadores para a equipe: só id e nome (função e comissões liberadas ficam no banco)
drop view public.v_prestador_equipe;
create view public.v_prestador_equipe with (security_barrier) as
  select p.id, p.nome
  from public.prestador p
  where p.empresa_id = (select priv.empresa_id()) and p.ativo;
revoke all on public.v_prestador_equipe from anon, authenticated;
grant select on public.v_prestador_equipe to authenticated;

-- ---------------------------------------------------------------- o que a van registrou nunca some
-- refazer_dias (0021) passa a ignorar dias com evento da van (ex.: "Avisar o Carlos" num dia ainda agendado).
create or replace function priv.refazer_dias(p_velha uuid, p_nova uuid, p_a_partir date, p_itens_mudaram boolean)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_nova public.recorrencia;
  v_sairam int;
begin
  perform set_config('app.projetando', 'sim', true);
  select * into v_nova from public.recorrencia where id = p_nova;

  create temporary table if not exists _dias (id uuid primary key, fica boolean) on commit drop;
  delete from _dias;
  insert into _dias
  select a.id, v_nova.id is not null and public.recorrencia_cai_em(v_nova, a.data)
  from public.atendimento a
  where a.recorrencia_id = p_velha and a.data >= p_a_partir
    and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
    and a.hora_no_local is null and a.hora_iniciado is null
    and not exists (select 1 from public.atendimento_evento e where e.atendimento_id = a.id);

  if v_nova.id is not null then
    update public.atendimento a set
      recorrencia_id = v_nova.id, van_id = v_nova.van_id, ordem = v_nova.posicao,
      janela_inicio = v_nova.janela_inicio, janela_fim = v_nova.janela_fim
    from _dias d where d.id = a.id and d.fica;

    if p_itens_mudaram then
      delete from public.atendimento_item i using _dias d
      where d.id = i.atendimento_id and d.fica and i.origem = 'agendado';
      insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
      select v_nova.empresa_id, d.id, ri.pet_id, ri.servico_id, 'agendado'
      from _dias d join public.recorrencia_item ri on ri.recorrencia_id = v_nova.id
      where d.fica;
    end if;
  end if;

  delete from public.atendimento a using _dias d where d.id = a.id and not d.fica;
  get diagnostics v_sairam = row_count;
  perform set_config('app.projetando', '', true);
  perform public.projetar_agenda(null, coalesce(p_nova, p_velha));
  return v_sairam;
end $$;
