-- 0181 · U64 · Outros endereços do cliente (Thábata 14/12; requisitos: Clientes → Outros endereços)
-- Às vezes o pet é atendido em outro lugar: na creche onde fica durante o dia, na casa da avó etc.
-- - endereco_cliente: endereços extras do cliente, com um nome ("Creche", "Casa da avó"), em condomínio
--   (torre e apto) ou na rua (CEP, rua, número, bairro, cidade), e um recado próprio para a equipe.
--   O endereço do cadastro continua sendo o principal. "Remover" só desativa (o histórico guarda onde foi).
-- - atendimento.endereco_id: o endereço daquele dia (nulo = o principal do cadastro);
--   atendimento.endereco_avulso: um endereço digitado só para aquele dia (texto livre).
-- - criar_atendimento e editar_atendimento passam a aceitar endereco_id / endereco_avulso.
-- - Trocar o endereço de um dia da agenda fixa marca o dia como alterado (a projeção não o refaz).
-- - A van lê o endereço extra e o condomínio dele só nos atendimentos dela; a parada usa o condomínio do dia.

create table public.endereco_cliente (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id     uuid not null references public.cliente(id) on delete cascade,
  nome           text not null check (length(btrim(nome)) between 1 and 40),
  condominio_id  uuid references public.condominio(id),
  torre          text,
  apto           text,
  cep            text check (cep ~ '^[0-9]{8}$'),
  rua            text,
  numero         text,
  bairro         text,
  cidade         text,
  recado_equipe  text check (length(recado_equipe) <= 300),
  ativo          boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint endereco_cliente_tem_endereco check (condominio_id is not null or length(btrim(coalesce(rua, ''))) > 0)
);
create index endereco_cliente_cliente_idx on public.endereco_cliente (cliente_id);
create unique index endereco_cliente_nome_uq on public.endereco_cliente (cliente_id, lower(btrim(nome))) where ativo;
comment on table public.endereco_cliente is
  'Outros endereços do cliente (U64): creche, casa de parente. O principal continua no cadastro do cliente.';

select priv.preparar_tabela('public.endereco_cliente'::regclass);
select priv.politica_admin('public.endereco_cliente'::regclass);
select priv.fk_empresa('public.endereco_cliente'::regclass, 'cliente_id', 'public.cliente'::regclass);
select priv.fk_empresa('public.endereco_cliente'::regclass, 'condominio_id', 'public.condominio'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('endereco_cliente', 'Outro endereço do cliente', 21, false, false, $d$'Endereço ' || t.nome$d$);

-- ---------------------------------------------------------------- endereço do dia
alter table public.atendimento
  add column endereco_id     uuid references public.endereco_cliente(id),
  add column endereco_avulso text check (length(endereco_avulso) <= 300),
  add constraint atendimento_um_endereco check (endereco_id is null or endereco_avulso is null);
select priv.fk_empresa('public.atendimento'::regclass, 'endereco_id', 'public.endereco_cliente'::regclass);
create index atendimento_endereco_idx on public.atendimento (endereco_id) where endereco_id is not null;
comment on column public.atendimento.endereco_id is 'U64: outro endereço do cliente neste dia (nulo = o do cadastro).';
comment on column public.atendimento.endereco_avulso is 'U64: endereço digitado só para este dia (texto livre).';

-- O endereço do dia tem de ser do próprio cliente; texto em branco vira nulo.
create function priv.conferir_endereco_atendimento() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.endereco_avulso := nullif(btrim(new.endereco_avulso), '');
  if new.endereco_id is not null
     and (tg_op = 'INSERT' or new.endereco_id is distinct from old.endereco_id or new.cliente_id <> old.cliente_id)
     and not exists (select 1 from public.endereco_cliente e
                     where e.id = new.endereco_id and e.cliente_id = new.cliente_id and e.ativo) then
    raise exception 'Esse endereço não é deste cliente' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.conferir_endereco_atendimento() from public, anon, authenticated;
-- nome antes de trg_atendimento_alterado (ordem alfabética): limpa o texto antes de marcar o dia como alterado
create trigger trg_atendimento_a_endereco before insert or update of endereco_id, endereco_avulso, cliente_id
  on public.atendimento for each row execute function priv.conferir_endereco_atendimento();

-- Mudar o endereço de um dia projetado também conta como mexer no dia (a projeção não refaz).
create or replace function priv.marcar_alterado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('app.projetando', true) is distinct from 'sim' and priv.is_admin()
     and new.origem = 'projetado' and not new.alterado_manualmente
     and ((new.data, new.van_id, new.janela_inicio, new.janela_fim, new.endereco_id, new.endereco_avulso)
           is distinct from (old.data, old.van_id, old.janela_inicio, old.janela_fim, old.endereco_id, old.endereco_avulso)
          or (new.situacao = 'cancelado' and old.situacao <> 'cancelado')) then
    new.alterado_manualmente := true;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- o que a van lê
create function priv.enderecos_da_van() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct endereco_id), '{}') from public.atendimento
  where id = any (priv.atendimentos_da_van()) and endereco_id is not null
$$;
revoke execute on function priv.enderecos_da_van() from public, anon;
grant execute on function priv.enderecos_da_van() to authenticated;

create policy van_le on public.endereco_cliente for select to authenticated
  using (id = any ((select priv.enderecos_da_van())::uuid[]));

drop policy van_le on public.condominio;
create policy van_le on public.condominio for select to authenticated
  using (id in (select c.condominio_id from public.cliente c where c.id = any ((select priv.clientes_da_van())::uuid[]))
         or id in (select e.condominio_id from public.endereco_cliente e where e.id = any ((select priv.enderecos_da_van())::uuid[])));

-- ---------------------------------------------------------------- parada: condomínio do endereço do dia
create or replace function priv.paradas(p_data date, p_van uuid)
returns table (atendimento_id uuid, parada int)
language sql stable security invoker set search_path = '' as $$
  with lista as (
    select a.id, a.ordem,
           case when co.tipo = 'casas' then null else co.id end as condominio_id,
           lag(case when co.tipo = 'casas' then null else co.id end) over (order by a.ordem, a.id) as anterior
    from public.atendimento a join public.cliente c on c.id = a.cliente_id
      left join public.endereco_cliente e on e.id = a.endereco_id
      left join public.condominio co on co.id = case when a.endereco_avulso is not null then null
                                                      when a.endereco_id is not null then e.condominio_id
                                                      else c.condominio_id end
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
           case when co.tipo = 'casas' then null else co.id end as condominio_id,
           lag(case when co.tipo = 'casas' then null else co.id end)
             over (partition by a.data, a.van_id order by a.ordem, a.id) as anterior,
           row_number() over (partition by a.data, a.van_id order by a.ordem, a.id) as pos
    from m, public.atendimento a join public.cliente c on c.id = a.cliente_id
      left join public.endereco_cliente e on e.id = a.endereco_id
      left join public.condominio co on co.id = case when a.endereco_avulso is not null then null
                                                      when a.endereco_id is not null then e.condominio_id
                                                      else c.condominio_id end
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

-- ---------------------------------------------------------------- criar e editar o dia com o endereço
-- p_dados: como antes + endereco_id (outro endereço do cliente) ou endereco_avulso (texto só deste dia).
create or replace function public.criar_atendimento(p_dados jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_data    date := (p_dados ->> 'data')::date;
  v_van     uuid := (p_dados ->> 'van_id')::uuid;
  v_cliente uuid := (p_dados ->> 'cliente_id')::uuid;
  v_id      uuid;
begin
  if v_data is null then
    raise exception 'Escolha o dia' using errcode = '22023';
  end if;
  if v_cliente is null or not exists (select 1 from public.cliente where id = v_cliente) then
    raise exception 'Escolha o cliente' using errcode = '22023';
  end if;
  if v_van is null or not exists (select 1 from public.van where id = v_van and ativa) then
    raise exception 'Escolha a van' using errcode = '22023';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Escolha pelo menos um pet e um serviço' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
             left join public.pet p on p.id = x.pet_id and p.cliente_id = v_cliente
             where p.id is null) then
    raise exception 'O pet escolhido não é deste cliente' using errcode = '22023';
  end if;

  insert into public.atendimento (data, van_id, cliente_id, janela_inicio, janela_fim, origem, ordem,
                                  endereco_id, endereco_avulso)
  values (v_data, v_van, v_cliente, (p_dados ->> 'janela_inicio')::time, (p_dados ->> 'janela_fim')::time,
          coalesce((p_dados ->> 'origem')::public.origem_atendimento, 'manual'),
          coalesce((select max(ordem) from public.atendimento where data = v_data and van_id = v_van), 0) + 1,
          (p_dados ->> 'endereco_id')::uuid, p_dados ->> 'endereco_avulso')
  returning id into v_id;

  insert into public.atendimento_item (atendimento_id, pet_id, servico_id, origem)
  select distinct v_id, x.pet_id, x.servico_id, 'agendado'::public.origem_item
  from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid);
  return v_id;
end $$;

-- p_mudancas: como antes + endereco_id / endereco_avulso (só as chaves enviadas mudam; mandar um zera o outro).
create or replace function public.editar_atendimento(p_atendimento uuid, p_mudancas jsonb, p_itens jsonb default null)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_at     public.atendimento;
  v_data   date;
  v_van    uuid;
  v_ini    time;
  v_fim    time;
  v_end    uuid;
  v_avulso text;
begin
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_at.situacao <> 'agendado' then
    raise exception 'Só dá para editar um atendimento que ainda não começou' using errcode = '22023';
  end if;

  v_data := coalesce((p_mudancas ->> 'data')::date, v_at.data);
  v_van  := coalesce((p_mudancas ->> 'van_id')::uuid, v_at.van_id);
  v_ini  := case when p_mudancas ? 'janela_inicio' then (p_mudancas ->> 'janela_inicio')::time else v_at.janela_inicio end;
  v_fim  := case when p_mudancas ? 'janela_fim' then (p_mudancas ->> 'janela_fim')::time else v_at.janela_fim end;
  if p_mudancas ? 'endereco_id' or p_mudancas ? 'endereco_avulso' then
    v_end    := (p_mudancas ->> 'endereco_id')::uuid;
    v_avulso := nullif(btrim(p_mudancas ->> 'endereco_avulso'), '');
  else
    v_end    := v_at.endereco_id;
    v_avulso := v_at.endereco_avulso;
  end if;

  if v_data <> v_at.data and v_data < priv.hoje() then
    raise exception 'Não dá para reagendar para um dia que já passou' using errcode = '22023';
  end if;
  if v_at.data < priv.hoje() then
    raise exception 'Este dia já passou' using errcode = '22023';
  end if;
  if extract(isodow from v_data) = 7 then
    raise exception 'Não há atendimento no domingo' using errcode = '22023';
  end if;
  if v_van <> v_at.van_id and not exists (select 1 from public.van where id = v_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;
  if (v_ini is null) <> (v_fim is null) or (v_ini is not null and v_ini >= v_fim) then
    raise exception 'A janela precisa de início e fim, com o fim depois do início' using errcode = '22023';
  end if;
  if v_end is not null and v_avulso is not null then
    raise exception 'Escolha um endereço só' using errcode = '22023';
  end if;
  if v_data <> v_at.data and exists (select 1 from public.atendimento
                                     where cliente_id = v_at.cliente_id and data = v_data
                                       and situacao <> 'cancelado' and id <> p_atendimento) then
    raise exception 'O cliente já tem atendimento nesse dia' using errcode = '22023';
  end if;
  if p_itens is not null then
    if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
      raise exception 'Escolha pelo menos um pet e um serviço' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
               left join public.pet p on p.id = x.pet_id and p.cliente_id = v_at.cliente_id
               where p.id is null) then
      raise exception 'O pet escolhido não é deste cliente' using errcode = '22023';
    end if;
  end if;

  if (v_data, v_van) is distinct from (v_at.data, v_at.van_id) then
    -- entra no fim da lista do dia e van de destino; a lista de onde saiu é renumerada
    update public.atendimento set data = v_data, van_id = v_van,
      ordem = coalesce((select max(ordem) from public.atendimento
                        where data = v_data and van_id = v_van and id <> p_atendimento), 0) + 1
    where id = p_atendimento;
    update public.atendimento a set ordem = x.n
    from (select id, row_number() over (order by ordem, id) as n from public.atendimento
           where data = v_at.data and van_id = v_at.van_id) x
    where a.id = x.id and a.ordem is distinct from x.n;
  end if;

  if (v_ini, v_fim) is distinct from (v_at.janela_inicio, v_at.janela_fim) then
    update public.atendimento set janela_inicio = v_ini, janela_fim = v_fim where id = p_atendimento;
  end if;

  if (v_end, v_avulso) is distinct from (v_at.endereco_id, v_at.endereco_avulso) then
    update public.atendimento set endereco_id = v_end, endereco_avulso = v_avulso where id = p_atendimento;
  end if;

  if p_itens is not null then
    -- tira o que saiu e põe o que entrou (o que ficou mantém o id)
    delete from public.atendimento_item i
    where i.atendimento_id = p_atendimento
      and not exists (select 1 from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
                      where x.pet_id = i.pet_id and x.servico_id = i.servico_id);
    insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
    select distinct v_at.empresa_id, p_atendimento, x.pet_id, x.servico_id, 'agendado'::public.origem_item
    from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
    on conflict (atendimento_id, pet_id, servico_id) do nothing;
  end if;
end $$;
