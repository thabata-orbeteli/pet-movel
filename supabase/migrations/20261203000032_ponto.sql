-- 0032 · Ponto de quem recebe por hora (T36)
-- - ponto: um por prestador e dia (van, entrada, saída para o almoço, volta, saída);
-- - ponto_marcacao: cada toque como chegou do celular (id do celular = idempotência); só o admin lê;
-- - bater_ponto(id, prestador, tipo, hora_celular): só quem recebe por hora; não sobrescreve hora;
--   fora da escala da van no dia → aviso ao Carlos;
-- - prestadores_do_ponto(): quem a van pode escolher (por hora, ativo), primeiro quem está na escala dela;
-- - ponto_de_hoje(): as marcações de hoje feitas nesta van, com as horas trabalhadas (sem valor);
-- - horas_do_ponto(ponto): da entrada à saída menos o almoço; almoço não marcado desconta 1 h;
--   sem entrada ou sem saída = pendente para o Carlos;
-- - correção: só o admin (update direto, com registro na auditoria).

create type public.tipo_ponto as enum ('entrada', 'saida_almoco', 'volta_almoco', 'saida');

create table public.ponto (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  prestador_id   uuid not null references public.prestador(id),
  data           date not null,
  van_id         uuid references public.van(id),
  entrada        timestamptz,
  saida_almoco   timestamptz,
  volta_almoco   timestamptz,
  saida          timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (prestador_id, data),
  check (saida is null or entrada is null or saida > entrada),
  check (volta_almoco is null or saida_almoco is null or volta_almoco >= saida_almoco)
);

create table public.ponto_marcacao (
  id             uuid primary key,                  -- gerado no celular
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  ponto_id       uuid not null references public.ponto(id),
  tipo           public.tipo_ponto not null,
  hora_celular   timestamptz not null,
  hora_servidor  timestamptz not null default now(),
  van_id         uuid references public.van(id),
  usuario_id     uuid references public.usuario(id),
  aplicada       boolean not null,                  -- false = a hora já estava marcada (não sobrescreve)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index ponto_marcacao_ponto_idx on public.ponto_marcacao (ponto_id);

do $$
declare t text;
begin
  foreach t in array array['ponto', 'ponto_marcacao'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('ponto', 'prestador_id', 'prestador'), ('ponto', 'van_id', 'van'),
    ('ponto_marcacao', 'ponto_id', 'ponto'), ('ponto_marcacao', 'van_id', 'van'), ('ponto_marcacao', 'usuario_id', 'usuario')
  ) x(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;

-- ---------------------------------------------------------------- horas
-- Da entrada à saída, menos o almoço marcado; almoço não marcado (ou só metade) desconta 1 hora.
-- Sem entrada ou sem saída: pendente (horas nulas).
create function public.horas_do_ponto(p_entrada timestamptz, p_saida_almoco timestamptz,
                                      p_volta_almoco timestamptz, p_saida timestamptz)
returns table (minutos int, almoco_minutos int, pendente boolean)
language sql immutable set search_path = '' as $$
  select
    case when p_entrada is null or p_saida is null then null
         else greatest(0, (extract(epoch from p_saida - p_entrada) / 60)::int
                          - case when p_saida_almoco is not null and p_volta_almoco is not null
                                 then (extract(epoch from p_volta_almoco - p_saida_almoco) / 60)::int else 60 end)
    end,
    case when p_saida_almoco is not null and p_volta_almoco is not null
         then (extract(epoch from p_volta_almoco - p_saida_almoco) / 60)::int end,
    p_entrada is null or p_saida is null
$$;

-- ---------------------------------------------------------------- funções da van

create function public.bater_ponto(p_id uuid, p_prestador uuid, p_tipo public.tipo_ponto, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_hora    timestamptz;
  v_dia     date;
  v_ponto   public.ponto;
  v_marc    public.ponto_marcacao;
  v_nome    text;
  v_aplica  boolean;
begin
  if v_van is null then
    raise exception 'Só o celular da van marca o ponto' using errcode = '42501';
  end if;
  if p_id is null or p_prestador is null or p_tipo is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());
  v_dia := (v_hora at time zone 'America/Sao_Paulo')::date;

  select nome into v_nome from public.prestador
  where id = p_prestador and empresa_id = v_empresa and ativo and forma_pagamento = 'hora';
  if v_nome is null then
    raise exception 'Esta pessoa não marca ponto' using errcode = '22023';
  end if;

  -- trava o prestador no dia: reenvio simultâneo do mesmo id vira 'repetido'
  perform pg_advisory_xact_lock(hashtextextended('ponto:' || p_prestador::text || ':' || v_dia::text, 0));

  select * into v_marc from public.ponto_marcacao where id = p_id;
  if v_marc.id is not null then
    if v_marc.empresa_id = v_empresa and v_marc.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Marcação não encontrada' using errcode = '22023';
  end if;
  if v_dia < priv.hoje() - 7 then
    raise exception 'Marcação com mais de 7 dias não é aceita' using errcode = '22023';
  end if;

  insert into public.ponto (empresa_id, prestador_id, data, van_id)
  values (v_empresa, p_prestador, v_dia, v_van)
  on conflict (prestador_id, data) do nothing;
  select * into v_ponto from public.ponto where prestador_id = p_prestador and data = v_dia for update;

  -- não sobrescreve hora já marcada (o Carlos corrige se precisar)
  v_aplica := case p_tipo when 'entrada' then v_ponto.entrada is null
                          when 'saida_almoco' then v_ponto.saida_almoco is null
                          when 'volta_almoco' then v_ponto.volta_almoco is null
                          else v_ponto.saida is null end;
  if v_aplica then
    begin
      update public.ponto set
        entrada      = case when p_tipo = 'entrada' then v_hora else entrada end,
        saida_almoco = case when p_tipo = 'saida_almoco' then v_hora else saida_almoco end,
        volta_almoco = case when p_tipo = 'volta_almoco' then v_hora else volta_almoco end,
        saida        = case when p_tipo = 'saida' then v_hora else saida end
      where id = v_ponto.id;
    exception when check_violation then
      v_aplica := false;   -- fora de ordem impossível (ex.: saída antes da entrada): fica só registrada
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (v_empresa, 'ponto_conferir', v_van, v_dia,
              format('Ponto de %s em %s: marcação fora de ordem às %s; confira.', v_nome, to_char(v_dia, 'DD/MM'),
                     to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI')));
    end;
  end if;

  insert into public.ponto_marcacao (id, empresa_id, ponto_id, tipo, hora_celular, van_id, usuario_id, aplicada)
  values (p_id, v_empresa, v_ponto.id, p_tipo, p_hora_celular, v_van, auth.uid(), v_aplica);

  -- fora da escala da van no dia: o Carlos é avisado (uma vez por pessoa, van e dia)
  if not exists (select 1 from public.escala where data = v_dia and van_id = v_van and prestador_id = p_prestador)
     and not exists (select 1 from public.aviso where tipo = 'ponto_fora_escala' and van_id = v_van and data = v_dia
                       and texto like '%' || v_nome || '%') then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_empresa, 'ponto_fora_escala', v_van, v_dia,
            format('%s marcou o ponto de %s em %s, mas não está na escala desta van.',
                   (select nome from public.van where id = v_van), v_nome, to_char(v_dia, 'DD/MM')));
  end if;
  return case when v_aplica then 'aplicado' else 'repetido' end;
end $$;

-- Quem a van pode escolher no ponto: quem recebe por hora e está ativo; quem está na escala da van hoje vem primeiro.
create function public.prestadores_do_ponto()
returns table (id uuid, nome text, na_escala boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome,
         exists (select 1 from public.escala e where e.prestador_id = p.id and e.data = priv.hoje() and e.van_id = priv.van_id())
  from public.prestador p
  where priv.van_id() is not null and p.empresa_id = priv.empresa_id() and p.ativo and p.forma_pagamento = 'hora'
  order by 3 desc, 2
$$;

-- Ponto de hoje marcado nesta van (para "Trabalhado hoje"); só horas, nenhum valor.
create function public.ponto_de_hoje()
returns table (prestador_id uuid, entrada timestamptz, saida_almoco timestamptz, volta_almoco timestamptz,
               saida timestamptz, minutos int, almoco_minutos int, pendente boolean)
language sql stable security definer set search_path = '' as $$
  select p.prestador_id, p.entrada, p.saida_almoco, p.volta_almoco, p.saida, h.minutos, h.almoco_minutos, h.pendente
  from public.ponto p
  cross join lateral public.horas_do_ponto(p.entrada, p.saida_almoco, p.volta_almoco, p.saida) h
  where priv.van_id() is not null and p.empresa_id = priv.empresa_id() and p.data = priv.hoje() and p.van_id = priv.van_id()
$$;

revoke execute on function
  public.horas_do_ponto(timestamptz, timestamptz, timestamptz, timestamptz),
  public.bater_ponto(uuid, uuid, public.tipo_ponto, timestamptz),
  public.prestadores_do_ponto(), public.ponto_de_hoje()
  from public, anon;
grant execute on function
  public.horas_do_ponto(timestamptz, timestamptz, timestamptz, timestamptz),
  public.bater_ponto(uuid, uuid, public.tipo_ponto, timestamptz),
  public.prestadores_do_ponto(), public.ponto_de_hoje()
  to authenticated;
