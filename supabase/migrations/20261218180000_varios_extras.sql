-- Vários extras por pessoa na semana (Thábata 18/12/2026): "quero conseguir cadastrar vários extras em cada pessoa".
-- Antes, semana_pagamento tinha um extra só (valor + motivo). Agora cada extra é uma linha de semana_extra
-- (valor e motivo), e semana_pagamento.extra / motivo_extra passam a ser a SOMA e os motivos juntos ("; "),
-- mantidos por gatilho. Assim tudo que já lê semana_pagamento.extra (total da semana, pagar/congelar, NF do mês,
-- gasto com prestadores, giro) continua igual, sem reescrever essas funções.
-- - Os extras já lançados viram uma linha cada (mesmo valor e motivo). Semanas pagas não mudam.
-- - Van: continua uma por semana (semana_pagamento.van_id, onde extra e ajuste entram no resultado). Ao lançar um
--   extra com van, ela vale para todos os extras da pessoa naquela semana. Sem nenhum extra, a van volta a nula.
-- - Semana paga: não aceita extra novo nem tirar extra (desmarque o pago antes), como antes.
-- - definir_extra continua existindo (substitui todos os extras da semana por um só, ou tira todos com 0).

create table public.semana_extra (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null default priv.empresa_id() references public.empresa(id),
  semana_pagamento_id uuid not null references public.semana_pagamento(id),
  valor               numeric(10,2) not null check (valor > 0),
  motivo              text not null check (nullif(btrim(motivo), '') is not null and length(motivo) <= 300),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index semana_extra_semana_idx on public.semana_extra (semana_pagamento_id);
select priv.preparar_tabela('public.semana_extra'::regclass);
select priv.politica_admin('public.semana_extra'::regclass);
select priv.fk_empresa('public.semana_extra'::regclass, 'semana_pagamento_id', 'public.semana_pagamento'::regclass);
-- só pelas funções
revoke insert, update, delete, truncate on public.semana_extra from authenticated, anon;

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('semana_extra', 'Extra da semana', 44, true, false, $d$t.motivo$d$);

-- extras já lançados: uma linha cada (antes do gatilho, para não mexer nas semanas)
insert into public.semana_extra (empresa_id, semana_pagamento_id, valor, motivo, created_at)
select sp.empresa_id, sp.id, sp.extra, coalesce(nullif(btrim(sp.motivo_extra), ''), 'Extra'), sp.updated_at
from public.semana_pagamento sp
where sp.extra > 0;

-- soma dos extras na semana (só semana em aberto: a paga fica congelada como estava)
create function priv.somar_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_sp uuid := coalesce(new.semana_pagamento_id, old.semana_pagamento_id);
begin
  update public.semana_pagamento sp
     set extra = x.soma,
         motivo_extra = case when x.soma > 0 then left(x.motivos, 300) end,
         van_id = case when x.soma > 0 then sp.van_id end
    from (select coalesce(sum(e.valor), 0) as soma,
                 string_agg(btrim(e.motivo), '; ' order by e.created_at, e.id) as motivos
          from public.semana_extra e where e.semana_pagamento_id = v_sp) x
   where sp.id = v_sp and sp.pago_em is null
     and (sp.extra is distinct from x.soma
          or sp.motivo_extra is distinct from case when x.soma > 0 then left(x.motivos, 300) end
          or (x.soma = 0 and sp.van_id is not null));
  return null;
end $$;
revoke execute on function priv.somar_extras() from public, anon, authenticated;
create trigger somar_extras after insert or update or delete on public.semana_extra
  for each row execute function priv.somar_extras();

-- Confere permissão, semana, pessoa, van e semana não paga; devolve a linha de semana_pagamento (cria se faltar).
create function priv.semana_para_extra(p_prestador uuid, p_semana date, p_van uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date := priv.semana_de(p_semana);
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null or v_semana > priv.semana_de(priv.hoje()) + 7 or v_semana < priv.semana_de(priv.hoje()) - 182 then
    raise exception 'Semana inválida' using errcode = '22023';
  end if;
  perform priv.travar_semanas();
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  if p_van is not null and not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.semana_pagamento where empresa_id = v_empresa and prestador_id = p_prestador
             and semana = v_semana and pago_em is not null) then
    raise exception 'Semana já paga: desmarque o pago para mudar o extra' using errcode = '22023';
  end if;
  insert into public.semana_pagamento (empresa_id, prestador_id, semana)
  values (v_empresa, p_prestador, v_semana)
  on conflict (empresa_id, prestador_id, semana) do nothing;
  select id into v_id from public.semana_pagamento
  where empresa_id = v_empresa and prestador_id = p_prestador and semana = v_semana;
  return v_id;
end $$;
revoke execute on function priv.semana_para_extra(uuid, date, uuid) from public, anon, authenticated;

-- Lança mais um extra (valor > 0 e motivo). p_van: onde os extras da semana entram no resultado (R55).
create function public.adicionar_extra(p_prestador uuid, p_semana date, p_valor numeric, p_motivo text,
                                       p_van uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_sp     uuid;
  v_id     uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Valor inválido (desconto vai como vale)' using errcode = '22023';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo do extra' using errcode = '22023';
  end if;
  v_sp := priv.semana_para_extra(p_prestador, p_semana, p_van);
  if p_van is not null then
    update public.semana_pagamento set van_id = p_van where id = v_sp and van_id is distinct from p_van;
  end if;
  insert into public.semana_extra (empresa_id, semana_pagamento_id, valor, motivo)
  values (priv.empresa_id(), v_sp, p_valor, left(v_motivo, 300))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.adicionar_extra(uuid, date, numeric, text, uuid) from public, anon;
grant execute on function public.adicionar_extra(uuid, date, numeric, text, uuid) to authenticated;

-- Tira um extra (semana em aberto).
create function public.remover_extra(p_extra uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_sp      public.semana_pagamento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform priv.travar_semanas();
  select sp.* into v_sp from public.semana_extra e join public.semana_pagamento sp on sp.id = e.semana_pagamento_id
  where e.id = p_extra and e.empresa_id = v_empresa;
  if v_sp.id is null then
    raise exception 'Extra não encontrado' using errcode = 'P0002';
  end if;
  if v_sp.pago_em is not null then
    raise exception 'Semana já paga: desmarque o pago para mudar o extra' using errcode = '22023';
  end if;
  delete from public.semana_extra where id = p_extra;
end $$;
revoke execute on function public.remover_extra(uuid) from public, anon;
grant execute on function public.remover_extra(uuid) to authenticated;

-- Compatível com a tela antiga: troca todos os extras da semana por um só (valor 0 = tira todos).
create or replace function public.definir_extra(p_prestador uuid, p_semana date, p_valor numeric, p_motivo text,
                                                p_van uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_sp     uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor < 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Valor inválido (desconto vai como vale)' using errcode = '22023';
  end if;
  if p_valor > 0 and v_motivo is null then
    raise exception 'Diga o motivo do extra' using errcode = '22023';
  end if;
  v_sp := priv.semana_para_extra(p_prestador, p_semana, p_van);
  delete from public.semana_extra where semana_pagamento_id = v_sp;
  update public.semana_pagamento set van_id = case when p_valor > 0 then p_van end where id = v_sp;
  if p_valor > 0 then
    insert into public.semana_extra (empresa_id, semana_pagamento_id, valor, motivo)
    values (priv.empresa_id(), v_sp, p_valor, left(v_motivo, 300));
  end if;
end $$;
