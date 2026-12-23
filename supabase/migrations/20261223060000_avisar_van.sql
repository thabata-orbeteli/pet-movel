-- U119 (Thábata 23/12): um botão "Avisar" na van para tudo que vai ao Carlos.
--
-- 1. Observação: texto livre + fotos, em qualquer etapa do atendimento de hoje, quantas vezes precisar. Cada envio é
--    uma linha de observacao_equipe (com a hora do toque) e um aviso 'observacao_van'. O primeiro também preenche
--    atendimento.recado_equipe, que os relatórios de prestadores e duplas contam como "recado".
-- 2. A foto pode apontar para a observação dela (atendimento_foto.observacao_id).
-- 3. Responder fecha só o que foi respondido: "Chamar o cliente" (atendimento.alerta_respondido_em) ou zona azul (o
--    aviso). Um pedido novo da van reabre.
-- O app antigo continua funcionando: os parâmetros novos têm valor padrão.

-- ---------------------------------------------------------------- 1. observação
alter table public.observacao_equipe add column hora timestamptz not null default now();
update public.observacao_equipe set hora = created_at;
comment on column public.observacao_equipe.hora is 'Hora do toque no celular da van';
create index observacao_equipe_atendimento_idx on public.observacao_equipe (atendimento_id);

-- igual à de 20261219200000, mas não repete o que a enviar_observacao já gravou
create or replace function priv.observacao_recado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_texto text := left(nullif(btrim(coalesce(new.recado_equipe, '')), ''), 500);
begin
  if v_texto is null or (tg_op = 'UPDATE' and new.recado_equipe is not distinct from old.recado_equipe)
     or coalesce(current_setting('app.observacao_van', true), '') = 'sim' then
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

create function public.enviar_observacao(p_id uuid, p_atendimento uuid, p_texto text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_texto   text := left(nullif(btrim(coalesce(p_texto, '')), ''), 500);
  v_hora    timestamptz;
  v_at      public.atendimento;
  v_ja      public.observacao_equipe;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_atendimento is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if v_texto is null then
    raise exception 'Escreva a observação' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());

  -- atendimento de hoje (do dia do toque, para a fila que chega depois da meia-noite) da própria van
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa for update;
  if v_at.id is null
     or v_at.van_id is distinct from v_van
     or v_at.data <> (v_hora at time zone 'America/Sao_Paulo')::date
     or v_at.data < priv.hoje() - 1 then
    raise exception 'Atendimento de hoje não encontrado' using errcode = '22023';
  end if;

  -- reenvio do mesmo id (a trava acima põe os simultâneos em fila)
  select * into v_ja from public.observacao_equipe where id = p_id;
  if v_ja.id is not null then
    if v_ja.empresa_id = v_empresa and v_ja.atendimento_id = v_at.id then
      return 'repetido';
    end if;
    raise exception 'Atendimento de hoje não encontrado' using errcode = '22023';
  end if;

  insert into public.observacao_equipe (id, empresa_id, atendimento_id, cliente_id, data, origem, texto, hora)
  values (p_id, v_empresa, v_at.id, v_at.cliente_id, v_at.data, 'recado', v_texto, v_hora);
  if nullif(btrim(coalesce(v_at.recado_equipe, '')), '') is null then
    perform set_config('app.observacao_van', 'sim', true);
    update public.atendimento set recado_equipe = v_texto where id = v_at.id;
    perform set_config('app.observacao_van', '', true);
  end if;
  insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
  values (v_empresa, 'observacao_van', v_at.id, v_van, v_at.data,
          format('Observação · %s · %s em %s: %s', (select nome from public.van where id = v_van),
                 (select nome from public.cliente where id = v_at.cliente_id), to_char(v_at.data, 'DD/MM'), v_texto));
  return 'aplicado';
end $$;
revoke execute on function public.enviar_observacao(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.enviar_observacao(uuid, uuid, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------- 2. foto da observação
alter table public.atendimento_foto
  add column observacao_id uuid references public.observacao_equipe(id) on delete set null;
select priv.fk_empresa('public.atendimento_foto'::regclass, 'observacao_id', 'public.observacao_equipe'::regclass);

drop function public.anexar_foto_atendimento(uuid, uuid, text, timestamptz);
create function public.anexar_foto_atendimento(p_id uuid, p_atendimento uuid, p_foto text, p_hora_celular timestamptz,
                                               p_observacao uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_hora    timestamptz;
  v_at      public.atendimento;
  v_ja      public.atendimento_foto;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_atendimento is null or p_hora_celular is null or p_foto is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;

  select * into v_ja from public.atendimento_foto where id = p_id;
  if v_ja.id is not null then
    if v_ja.empresa_id = v_empresa and v_ja.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Foto não encontrada' using errcode = '22023';
  end if;

  -- só na pasta da própria van, com o nome que o celular gera
  if p_foto !~ ('^' || v_empresa::text || '/' || v_van::text || '/[0-9a-f-]{36}\.jpg$') then
    raise exception 'Foto inválida' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());

  -- atendimento de hoje (do dia do toque, para a fila que chega depois da meia-noite) da própria van
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is null
     or v_at.van_id is distinct from v_van
     or v_at.situacao = 'cancelado'
     or v_at.data <> (v_hora at time zone 'America/Sao_Paulo')::date
     or v_at.data < priv.hoje() - 1 then
    raise exception 'Atendimento de hoje não encontrado' using errcode = '22023';
  end if;

  -- duas fotos chegando juntas não passam de 3
  perform pg_advisory_xact_lock(hashtextextended('foto_atendimento:' || v_at.id::text, 0));
  if (select count(*) from public.atendimento_foto where atendimento_id = v_at.id) >= 3 then
    raise exception 'Até 3 fotos por atendimento' using errcode = '22023';
  end if;

  insert into public.atendimento_foto (id, empresa_id, atendimento_id, van_id, foto, hora_celular, observacao_id)
  values (p_id, v_empresa, v_at.id, v_van, p_foto, v_hora,
          -- observação recusada ou de outro atendimento: a foto entra mesmo assim, solta
          (select o.id from public.observacao_equipe o where o.id = p_observacao and o.atendimento_id = v_at.id))
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  return 'aplicado';
end $$;
revoke execute on function public.anexar_foto_atendimento(uuid, uuid, text, timestamptz, uuid) from public, anon;
grant execute on function public.anexar_foto_atendimento(uuid, uuid, text, timestamptz, uuid) to authenticated;

-- ---------------------------------------------------------------- 3. responder fecha o pedido certo
alter table public.atendimento add column alerta_respondido_em timestamptz;
comment on column public.atendimento.alerta_respondido_em is 'Quando o Carlos respondeu o último "Chamar o cliente" (nulo = em aberto)';

-- pedido novo da van (alerta_em muda) reabre
create function priv.alerta_reabre() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.alerta_respondido_em := null;
  return new;
end $$;
revoke execute on function priv.alerta_reabre() from public, anon, authenticated;
create trigger atendimento_alerta_reabre
  before update of alerta_em on public.atendimento
  for each row when (new.alerta_em is distinct from old.alerta_em) execute function priv.alerta_reabre();

drop function public.responder_suporte(uuid, text);
-- p_tipo: 'chamar_cliente', 'zona_azul' ou nulo (app antigo: fecha os dois)
create function public.responder_suporte(p_atendimento uuid, p_texto text, p_tipo text default null)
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
  if p_tipo is not null and p_tipo not in ('chamar_cliente', 'zona_azul') then
    raise exception 'Tipo de aviso inválido' using errcode = '22023';
  end if;
  update public.atendimento set
    resposta_suporte = v_texto, resposta_suporte_em = now(),
    alerta_respondido_em = case when p_tipo is distinct from 'zona_azul' and alerta_em is not null then now() else alerta_respondido_em end
  where id = p_atendimento and empresa_id = priv.empresa_id();
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = '22023';
  end if;
  if p_tipo is distinct from 'chamar_cliente' then
    update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
    where atendimento_id = p_atendimento and tipo = 'zona_azul' and resolvido_em is null
      and exists (select 1 from public.usuario where id = auth.uid());
  end if;
end $$;
revoke execute on function public.responder_suporte(uuid, text, text) from public, anon;
grant execute on function public.responder_suporte(uuid, text, text) to authenticated;
