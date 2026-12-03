-- 0002 · Cadastros: clientes, contatos, pets, raças, serviços, prestadores,
--        comissões, disponibilidade, feriados e categorias de gasto.
-- Visibilidade da van: lê clientes, contatos, pets e listas. Não lê prestador
-- (Pix, observações, valores) nem tipo_comissao (valores): para isso há views sem valores.
-- Etapa 2: a leitura de clientes pela van fica restrita aos atendimentos dela.

create type public.porte            as enum ('P', 'M', 'G');
create type public.sexo_pet         as enum ('macho', 'femea');
create type public.forma_cobranca   as enum ('plano', 'na_hora');
create type public.funcao_prestador as enum ('banhista', 'tosador', 'motorista');
create type public.forma_pagamento  as enum ('diaria', 'hora');
create type public.abrangencia      as enum ('nacional', 'estadual', 'municipal');

-- ---------------------------------------------------------------- clientes
create table public.condominio (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null,
  endereco    text,
  cidade      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

create table public.cliente (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null default priv.empresa_id() references public.empresa(id),
  nome               text not null,
  condominio_id      uuid references public.condominio(id),
  torre              text,
  apto               text,
  endereco           text,             -- rua e número
  bairro             text,
  cidade             text,
  cep                text,
  restricao_horario  text,             -- "a partir das 13h", "pronto até 11h"
  recado_equipe      text,             -- portaria, interfone, vaga
  forma_cobranca     public.forma_cobranca not null default 'plano',
  cliente_desde      date,
  ativo              boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index cliente_condominio_idx on public.cliente (condominio_id);

create table public.contato (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id        uuid not null references public.cliente(id) on delete cascade,
  nome              text not null,
  whatsapp          text not null check (whatsapp ~ '^\+55[1-9][0-9]{9,10}$'),  -- +5511999998888
  paga              boolean not null default false,
  agenda            boolean not null default false,
  leva_busca        boolean not null default false,
  principal_paga    boolean not null default false,
  principal_agenda  boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (paga or agenda or leva_busca),
  check (not principal_paga or paga),
  check (not principal_agenda or agenda)
);
create index contato_cliente_idx on public.contato (cliente_id);
create unique index contato_principal_paga_uq   on public.contato (cliente_id) where principal_paga;
create unique index contato_principal_agenda_uq on public.contato (cliente_id) where principal_agenda;

-- ---------------------------------------------------------------- espécies, raças e pets
create table public.especie (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null,                 -- Cão, Gato
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

create table public.raca (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default priv.empresa_id() references public.empresa(id),
  especie_id    uuid not null references public.especie(id),
  nome          text not null,
  porte_padrao  public.porte,                -- nulo = definir no pet (SRD)
  ativa         boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (empresa_id, especie_id, nome)
);

-- ---------------------------------------------------------------- serviços e tipos de comissão
create table public.servico (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null,
  descricao   text,
  ordem       int not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

-- Valor padrão atual da comissão. Fica gravado no atendimento ao finalizar,
-- então mudar aqui vale para os próximos atendimentos e não altera o passado.
create table public.tipo_comissao (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null default priv.empresa_id() references public.empresa(id),
  nome                 text not null,         -- Tosa da raça, Trimming, Hidratação, G
  valor                numeric(10,2) not null check (valor >= 0),
  servico_id           uuid references public.servico(id),  -- serviço que gera a comissão; nulo no G
  marcada_pela_equipe  boolean not null default false,       -- true no G
  ativo                boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (empresa_id, nome)
);

create table public.pet (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id        uuid not null references public.cliente(id) on delete cascade,
  nome              text not null,
  especie_id        uuid not null references public.especie(id),
  raca_id           uuid references public.raca(id),
  sexo              public.sexo_pet,
  porte             public.porte not null,  -- vem da raça; pode ser mudado
  pelagem           text,
  nascimento        date,
  observacoes       text,                   -- comportamento, saúde, produtos
  comissoes_padrao  uuid[] not null default '{}',  -- tipos marcados por padrão (ex.: G), se o Carlos quiser
  ativo             boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index pet_cliente_idx on public.pet (cliente_id);

-- Porte do pet vem da raça quando não informado
create function priv.pet_porte_da_raca() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.porte is null and new.raca_id is not null then
    select porte_padrao into new.porte from public.raca where id = new.raca_id;
  end if;
  return new;
end $$;
create trigger trg_pet_porte before insert on public.pet
  for each row execute function priv.pet_porte_da_raca();

-- ---------------------------------------------------------------- prestadores
create table public.prestador (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  nome             text not null,
  funcao           public.funcao_prestador not null,
  forma_pagamento  public.forma_pagamento not null,
  whatsapp         text check (whatsapp ~ '^\+55[1-9][0-9]{9,10}$'),
  chave_pix        text,
  observacoes      text,
  ativo            boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Diária/hora com vigência: o valor novo vale a partir da data
create table public.prestador_valor (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id     uuid not null references public.prestador(id) on delete cascade,
  valor            numeric(10,2) not null check (valor > 0),
  vigencia_inicio  date not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (prestador_id, vigencia_inicio)
);

-- Comissões liberadas por pessoa, com valor próprio opcional
-- (nulo = vale o valor padrão do tipo; ex.: tosador substituto com valor diferente)
create table public.prestador_comissao (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id      uuid not null references public.prestador(id) on delete cascade,
  tipo_comissao_id  uuid not null references public.tipo_comissao(id),
  valor             numeric(10,2) check (valor >= 0),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (prestador_id, tipo_comissao_id)
);

-- Calendário "vem / não vem"
create table public.disponibilidade (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id  uuid not null references public.prestador(id) on delete cascade,
  data          date not null,
  vem           boolean not null,
  comentario    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (prestador_id, data)
);

-- ---------------------------------------------------------------- feriados e categorias de gasto
create table public.feriado (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null default priv.empresa_id() references public.empresa(id),
  data         date not null,
  nome         text not null,
  abrangencia  public.abrangencia not null,
  cidade       text,                       -- só quando municipal
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (empresa_id, data, nome),
  check ((abrangencia = 'municipal') = (cidade is not null))
);

create table public.categoria_gasto (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null,
  ordem       int not null default 0,
  ativa       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, nome)
);

-- ---------------------------------------------------------------- RLS, auditoria e updated_at
do $$
declare t text;
begin
  foreach t in array array[
    'condominio','cliente','contato','especie','raca','servico','tipo_comissao','pet',
    'prestador','prestador_valor','prestador_comissao','disponibilidade','feriado','categoria_gasto'
  ] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;

  -- Leitura liberada para a van (sem valores nem dados de prestador)
  foreach t in array array[
    'condominio','cliente','contato','especie','raca','servico','pet','feriado','categoria_gasto'
  ] loop
    perform priv.politica_leitura_empresa(('public.' || t)::regclass);
  end loop;
end $$;

-- ---------------------------------------------------------------- views para a van (sem valores)
-- Views rodam com o dono (ignoram RLS), por isso filtram a empresa explicitamente.
create view public.v_prestador_equipe with (security_barrier) as
  select p.id, p.nome, p.funcao,
         coalesce(array_agg(pc.tipo_comissao_id) filter (where pc.tipo_comissao_id is not null), '{}')
           as comissoes_liberadas
  from public.prestador p
  left join public.prestador_comissao pc on pc.prestador_id = p.id
  where p.empresa_id = priv.empresa_id() and p.ativo
  group by p.id;

create view public.v_tipo_comissao_equipe with (security_barrier) as
  select id, nome, servico_id, marcada_pela_equipe
  from public.tipo_comissao
  where empresa_id = priv.empresa_id() and ativo;

revoke all on public.v_prestador_equipe, public.v_tipo_comissao_equipe from anon;
grant select on public.v_prestador_equipe, public.v_tipo_comissao_equipe to authenticated;
