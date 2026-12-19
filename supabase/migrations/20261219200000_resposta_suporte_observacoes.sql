-- Resposta do Carlos ao Suporte e histórico das observações da equipe (Thábata 19/12).
--
-- 1. Resposta ao Suporte: o Carlos escolhe uma frase pronta (ou escreve) no card do atendimento e a van vê no
--    próprio card ("Carlos respondeu 10:32: ..."). Fica só a última resposta, com a hora. A van já lê a linha
--    do atendimento (política van_le); grava só o administrador, pela função responder_suporte.
-- 2. Observações da equipe com histórico: cada recado da finalização e cada anotação no pet vira uma linha de
--    observacao_equipe (data, cliente, pet, texto), para o relatório do cliente e a ficha. Antes a anotação do
--    pet substituía a anterior e o recado só ficava no atendimento.
-- 3. Recado da equipe (sem "Problema") vira aviso 'observacao_van' no sino da Agenda, sem som, para o Carlos
--    marcar "Feito" (ex.: depois de avisar o cliente). Não volta para a van.

-- ---------------------------------------------------------------- 1. resposta ao suporte
alter table public.atendimento
  add column resposta_suporte    text check (length(resposta_suporte) <= 300),
  add column resposta_suporte_em timestamptz;

create function public.responder_suporte(p_atendimento uuid, p_texto text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_texto text := left(nullif(btrim(coalesce(p_texto, '')), ''), 300);
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_texto is null then
    raise exception 'Escolha ou escreva a resposta' using errcode = '22023';
  end if;
  update public.atendimento set resposta_suporte = v_texto, resposta_suporte_em = now()
  where id = p_atendimento and empresa_id = priv.empresa_id();
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;
  -- o pedido de zona azul deste atendimento sai do sino
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where atendimento_id = p_atendimento and tipo = 'zona_azul' and resolvido_em is null
    and exists (select 1 from public.usuario where id = auth.uid());
end $$;
revoke execute on function public.responder_suporte(uuid, text) from public, anon;
grant execute on function public.responder_suporte(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 2. histórico das observações
create table public.observacao_equipe (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_id uuid references public.atendimento(id) on delete set null,
  cliente_id     uuid not null references public.cliente(id),
  pet_id         uuid references public.pet(id),
  data           date not null,
  origem         text not null check (origem in ('recado', 'pet')),
  texto          text not null check (length(texto) between 1 and 500),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index observacao_equipe_cliente_idx on public.observacao_equipe (cliente_id, data desc);
comment on table public.observacao_equipe is 'Histórico das observações da equipe da van: recado da finalização e anotação no pet';

select priv.preparar_tabela('public.observacao_equipe'::regclass);
select priv.politica_admin('public.observacao_equipe'::regclass);
select priv.fk_empresa('public.observacao_equipe'::regclass, 'atendimento_id', 'public.atendimento'::regclass);
select priv.fk_empresa('public.observacao_equipe'::regclass, 'cliente_id', 'public.cliente'::regclass);
select priv.fk_empresa('public.observacao_equipe'::regclass, 'pet_id', 'public.pet'::regclass);

-- recado novo ou mudado no atendimento: entra no histórico; vindo da van e sem "Problema", aviso sem som
create function priv.observacao_recado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_texto text := left(nullif(btrim(coalesce(new.recado_equipe, '')), ''), 500);
begin
  if v_texto is null or (tg_op = 'UPDATE' and new.recado_equipe is not distinct from old.recado_equipe) then
    return new;
  end if;
  insert into public.observacao_equipe (empresa_id, atendimento_id, cliente_id, data, origem, texto)
  values (new.empresa_id, new.id, new.cliente_id, new.data, 'recado', v_texto);
  if priv.van_id() is not null and not new.recado_problema then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (new.empresa_id, 'observacao_van', new.id, new.van_id, new.data,
            format('Observação · %s · %s em %s: %s', coalesce((select nome from public.van where id = new.van_id), 'van'),
                   coalesce((select nome from public.cliente where id = new.cliente_id), 'cliente'), to_char(new.data, 'DD/MM'), v_texto));
  end if;
  return new;
end $$;
revoke execute on function priv.observacao_recado() from public, anon, authenticated;

create trigger atendimento_observacao_recado
  after insert or update of recado_equipe on public.atendimento
  for each row when (new.recado_equipe is not null) execute function priv.observacao_recado();

-- anotação no pet: igual à de 20261213000161, e agora também entra no histórico
create or replace function public.anotar_pet(p_atendimento uuid, p_pet uuid, p_texto text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_admin   boolean := priv.is_admin();
  v_texto   text := left(nullif(btrim(coalesce(p_texto, '')), ''), 500);
  v_hora    timestamptz;
  v_at      public.atendimento;
  v_pet     public.pet;
begin
  if v_van is null and not v_admin then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_atendimento is null or p_pet is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if v_texto is null then
    raise exception 'Escreva a anotação' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is null
     or (not v_admin and v_at.van_id is distinct from v_van)
     or v_at.data <> (v_hora at time zone 'America/Sao_Paulo')::date
     or v_at.data < priv.hoje() - 1
     or not exists (select 1 from public.atendimento_item i where i.atendimento_id = v_at.id and i.pet_id = p_pet) then
    raise exception 'Pet não encontrado no atendimento de hoje' using errcode = '22023';
  end if;
  select * into v_pet from public.pet where id = p_pet and empresa_id = v_empresa for update;
  if v_pet.nota_equipe_em is not null and v_hora <= v_pet.nota_equipe_em then
    return 'repetido';
  end if;
  update public.pet set nota_equipe = v_texto, nota_equipe_em = v_hora where id = v_pet.id;
  insert into public.observacao_equipe (empresa_id, atendimento_id, cliente_id, pet_id, data, origem, texto)
  values (v_empresa, v_at.id, v_pet.cliente_id, v_pet.id, v_at.data, 'pet', v_texto);
  insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
  values (v_empresa, 'nota_pet', v_at.id, v_at.van_id, v_at.data,
          format('%s anotou no pet %s (%s): %s', (select nome from public.van where id = v_at.van_id), v_pet.nome,
                 (select nome from public.cliente where id = v_pet.cliente_id), v_texto));
  return 'aplicado';
end $$;

-- histórico do que já existe: recados dos atendimentos e anotações no pet que passaram pelo sino
insert into public.observacao_equipe (empresa_id, atendimento_id, cliente_id, data, origem, texto)
select a.empresa_id, a.id, a.cliente_id, a.data, 'recado', left(btrim(a.recado_equipe), 500)
from public.atendimento a
where nullif(btrim(coalesce(a.recado_equipe, '')), '') is not null;

insert into public.observacao_equipe (empresa_id, atendimento_id, cliente_id, pet_id, data, origem, texto, created_at)
select av.empresa_id, a.id, a.cliente_id,
       (select p.id from public.pet p where p.cliente_id = a.cliente_id and p.nome = m[1] order by p.ativo desc limit 1),
       a.data, 'pet', left(m[2], 500), av.created_at
from public.aviso av
join public.atendimento a on a.id = av.atendimento_id
cross join lateral regexp_match(av.texto, ' anotou no pet (.+?) \(.*?\): (.+)$') m
where av.tipo = 'nota_pet' and m is not null and btrim(m[2]) <> '';

-- fase de testes: a observação sai junto com o atendimento ou o cliente
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('observacao_equipe', 'Observação da equipe', 67, true, false, $d$t.texto$d$);
