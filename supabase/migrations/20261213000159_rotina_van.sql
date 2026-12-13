-- U14 · Aba "Rotina" na van (Thábata 13/12): o Carlos cadastra tarefas recorrentes (dias da semana ou a cada N dias a
-- partir de uma data), para uma van ou todas. Na van aparecem as tarefas do dia e as atrasadas (a última ocorrência
-- sem "Fiz"; a próxima ocorrência substitui a anterior). "Fiz"/"Não fiz" + comentário, com quem respondeu, pela fila
-- offline (id gerado no celular). "Não fiz" vira aviso no sino na hora; ocorrência que passa do dia sem nenhuma
-- resposta vira aviso no dia seguinte (junto da rodada diária das contas a pagar: pg_cron 8h10 e ao abrir o
-- Planejamento). Sem quilometragem e sem valores.

create table public.rotina_tarefa (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null default priv.empresa_id() references public.empresa(id),
  nome         text not null check (length(btrim(nome)) between 1 and 120),
  van_id       uuid references public.van(id),          -- nulo = todas as vans
  dias_semana  int[] check (dias_semana <@ array[0, 1, 2, 3, 4, 5, 6] and cardinality(dias_semana) > 0),  -- 0 = domingo
  a_cada_dias  int check (a_cada_dias between 1 and 365),
  data_inicio  date not null default priv.hoje(),       -- primeira ocorrência possível (e a base do "a cada N dias")
  ativo        boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check ((dias_semana is null) <> (a_cada_dias is null))
);

create table public.rotina_registro (
  id           uuid primary key,                         -- gerado no celular
  empresa_id   uuid not null default priv.empresa_id() references public.empresa(id),
  tarefa_id    uuid not null references public.rotina_tarefa(id),
  van_id       uuid not null references public.van(id),
  data         date not null,                            -- a ocorrência que a resposta cobre
  feito        boolean not null,
  quem         uuid not null references public.prestador(id),
  comentario   text check (length(comentario) <= 300),
  hora_celular timestamptz not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index rotina_registro_feito_uq on public.rotina_registro (tarefa_id, van_id, data) where feito;
create index rotina_registro_van_idx on public.rotina_registro (van_id, data);

do $$
declare t text;
begin
  foreach t in array array['rotina_tarefa', 'rotina_registro'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;
select priv.fk_empresa('public.rotina_tarefa'::regclass, 'van_id', 'public.van'::regclass);
select priv.fk_empresa('public.rotina_registro'::regclass, 'tarefa_id', 'public.rotina_tarefa'::regclass);
select priv.fk_empresa('public.rotina_registro'::regclass, 'van_id', 'public.van'::regclass);
select priv.fk_empresa('public.rotina_registro'::regclass, 'quem', 'public.prestador'::regclass);

-- A van lê as tarefas dela (ou de todas as vans) e as respostas da própria van; escreve só pela função
create policy van_le on public.rotina_tarefa for select to authenticated
  using (priv.van_id() is not null and (van_id is null or van_id = (select priv.van_id()))
         and empresa_id = (select priv.empresa_id()));
create policy van_le on public.rotina_registro for select to authenticated
  using (van_id = (select priv.van_id()) and empresa_id = (select priv.empresa_id()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.rotina_tarefa, public.rotina_registro;
  end if;
end $$;

-- ---------------------------------------------------------------- ocorrências

-- A tarefa cai no dia p_data?
create function priv.rotina_ocorre(p_t public.rotina_tarefa, p_data date) returns boolean
language sql immutable set search_path = '' as $$
  select p_data >= p_t.data_inicio and case
    when p_t.dias_semana is not null then extract(dow from p_data)::int = any (p_t.dias_semana)
    else (p_data - p_t.data_inicio) % p_t.a_cada_dias = 0 end
$$;
revoke execute on function priv.rotina_ocorre(public.rotina_tarefa, date) from public, anon, authenticated;

-- Id do aviso "sem resposta" de uma ocorrência (sem coluna nova no aviso; o mesmo id nunca nasce duas vezes)
create function priv.rotina_aviso_id(p_tarefa uuid, p_van uuid, p_data date) returns uuid
language sql immutable set search_path = '' as $$
  select md5('rotina|' || p_tarefa || '|' || p_van || '|' || p_data)::uuid
$$;
revoke execute on function priv.rotina_aviso_id(uuid, uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------- resposta da van (fila offline)
create function public.registrar_rotina(p_id uuid, p_tarefa uuid, p_data date, p_feito boolean, p_quem uuid,
                                        p_comentario text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_reg     public.rotina_registro;
  v_t       public.rotina_tarefa;
  v_coment  text := nullif(btrim(coalesce(p_comentario, '')), '');
  v_dia     date;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_hora_celular is null or p_data is null or p_feito is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_reg from public.rotina_registro where id = p_id;
  if v_reg.id is not null then
    if v_reg.empresa_id = v_empresa and v_reg.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Tarefa não encontrada' using errcode = '22023';
  end if;
  select * into v_t from public.rotina_tarefa
   where id = p_tarefa and empresa_id = v_empresa and (van_id is null or van_id = v_van);
  if v_t.id is null then
    raise exception 'Tarefa não encontrada' using errcode = '22023';
  end if;
  v_dia := (least(p_hora_celular, now()) at time zone 'America/Sao_Paulo')::date;
  if p_data > v_dia or not priv.rotina_ocorre(v_t, p_data) then
    raise exception 'Esta tarefa não é deste dia' using errcode = '22023';
  end if;
  if p_quem is null or not exists (select 1 from public.prestador
                                    where id = p_quem and empresa_id = v_empresa and ativo) then
    raise exception 'Escolha quem da equipe' using errcode = '22023';
  end if;
  if length(coalesce(v_coment, '')) > 300 then
    raise exception 'Comentário com mais de 300 letras' using errcode = '22023';
  end if;

  insert into public.rotina_registro (id, empresa_id, tarefa_id, van_id, data, feito, quem, comentario, hora_celular)
  values (p_id, v_empresa, v_t.id, v_van, p_data, p_feito, p_quem, v_coment, p_hora_celular)
  on conflict do nothing;
  if not found then
    return 'repetido';   -- a ocorrência já tinha um "Fiz"
  end if;

  -- a resposta chegou (mesmo atrasada, pela fila): o aviso "sem resposta" aberto dessa ocorrência sai do sino
  delete from public.aviso
   where id = priv.rotina_aviso_id(v_t.id, v_van, p_data) and tipo = 'rotina_sem_resposta' and resolvido_em is null;

  if not p_feito then
    insert into public.aviso (id, empresa_id, tipo, van_id, data, texto)
    select p_id, v_empresa, 'rotina_nao_fiz', v_van, p_data,
           format('%s · Rotina não feita: %s (%s, %s)%s', v.nome, v_t.nome, p.nome, to_char(p_data, 'DD/MM'),
                  coalesce(': ' || v_coment, ''))
      from public.van v, public.prestador p
     where v.id = v_van and p.id = p_quem
    on conflict (id) do nothing;
  end if;
  return 'aplicado';
end $$;
revoke execute on function public.registrar_rotina(uuid, uuid, date, boolean, uuid, text, timestamptz) from public, anon;
grant execute on function public.registrar_rotina(uuid, uuid, date, boolean, uuid, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------- "sem resposta" (dia seguinte)
-- Ocorrências dos últimos 7 dias (até ontem) sem nenhuma resposta da van viram aviso, um por ocorrência e van.
-- p_empresa nulo = todas (pg_cron).
create function priv.gerar_avisos_rotina(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := priv.hoje();
  v_n    integer;
begin
  insert into public.aviso (id, empresa_id, tipo, van_id, data, texto)
  select priv.rotina_aviso_id(t.id, v.id, g.d), t.empresa_id, 'rotina_sem_resposta', v.id, g.d,
         format('%s · Rotina sem resposta: %s (%s)', v.nome, t.nome, to_char(g.d, 'DD/MM'))
    from public.rotina_tarefa t
    join public.van v on v.empresa_id = t.empresa_id and v.ativa and (t.van_id is null or t.van_id = v.id)
    cross join lateral (select gs::date as d
                          from generate_series(greatest(t.data_inicio, v_hoje - 7), v_hoje - 1, interval '1 day') gs) g
   where t.ativo and (p_empresa is null or t.empresa_id = p_empresa)
     and priv.rotina_ocorre(t, g.d)
     and not exists (select 1 from public.rotina_registro r
                      where r.tarefa_id = t.id and r.van_id = v.id and r.data = g.d)
  on conflict (id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function priv.gerar_avisos_rotina(uuid) from public, anon, authenticated;

-- A rodada diária (pg_cron 8h10 e ao abrir Planejamento/Contas a pagar) passa a gerar também os avisos da rotina
create or replace function priv.rodar_contas_a_pagar(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
begin
  perform priv.gerar_contas_fixas(p_empresa);
  return priv.gerar_avisos_contas(p_empresa) + priv.gerar_avisos_rotina(p_empresa);
end $$;
revoke execute on function priv.rodar_contas_a_pagar(uuid) from public, anon, authenticated;

-- fase de testes (o teste 087 cobra): tarefa é cadastro; resposta é lançamento
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('rotina_tarefa', 'Tarefa da rotina', 18, false, true, $d$t.nome$d$),
('rotina_registro', 'Resposta da rotina', 66, true, true,
  $d$to_char(t.data, 'DD/MM/YYYY') || ' · ' || coalesce((select v.nome from public.van v where v.id = t.van_id), '') || ' · '
     || coalesce((select r.nome from public.rotina_tarefa r where r.id = t.tarefa_id), '')
     || case when t.feito then ' · fiz' else ' · não fiz' end$d$);
