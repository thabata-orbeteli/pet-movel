-- 0037 · Correção do ponto pelo Carlos (R41)
-- - corrigir_ponto(prestador, data, entrada, saida_almoco, volta_almoco, saida, motivo): só admin; cria o dia
--   se faltar; motivo obrigatório; grava quem corrigiu, quando e por quê (e a auditoria guarda o antes);
--   "não fez almoço" = saída e volta do almoço iguais (almoço 0 min: não desconta a 1 h);
-- - pontos_pendentes(de, ate): dias passados de quem recebe por hora sem entrada ou sem saída, e dias em
--   que a pessoa estava na escala e não marcou nada (só admin);
-- - ponto_de_hoje(): passa a devolver o dia de quem a van pode escolher no ponto, marcado em qualquer van
--   (antes só o desta van: quem bateu entrada na Van 1 via 4 botões livres na Van 2). Só horas, sem valor.
-- - bater_ponto: em dia passado já corrigido pelo Carlos, a marcação da van fica só registrada (não muda as
--   horas) e o Carlos é avisado.
-- PROVISÓRIA (D-054): as horas corrigidas precisam cair no dia do ponto (Brasília); dia de hoje não é pendente;
-- dia corrigido sai dos pendentes (corrigir sem horas = falta).

alter table public.ponto
  add column corrigido_em    timestamptz,
  add column corrigido_por   uuid references public.usuario(id),
  add column motivo_correcao text check (length(motivo_correcao) <= 300),
  add constraint ponto_corrigido_check check ((corrigido_em is null) = (corrigido_por is null));

select priv.fk_empresa('public.ponto'::regclass, 'corrigido_por', 'public.usuario'::regclass);

create function public.corrigir_ponto(p_prestador uuid, p_data date, p_entrada timestamptz, p_saida_almoco timestamptz,
                                      p_volta_almoco timestamptz, p_saida timestamptz, p_motivo text)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_id      uuid;
  v_hora    timestamptz;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo da correção' using errcode = '22023';
  end if;
  if p_prestador is null or p_data is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if p_data > priv.hoje() then
    raise exception 'Não dá para marcar ponto de um dia que ainda não chegou' using errcode = '22023';
  end if;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa and forma_pagamento = 'hora') then
    raise exception 'Esta pessoa não marca ponto' using errcode = '22023';
  end if;
  foreach v_hora in array array[p_entrada, p_saida_almoco, p_volta_almoco, p_saida] loop
    if v_hora is not null and (v_hora at time zone 'America/Sao_Paulo')::date <> p_data then
      raise exception 'As horas precisam ser do dia %', to_char(p_data, 'DD/MM') using errcode = '22023';
    end if;
  end loop;
  if greatest(p_entrada, p_saida_almoco, p_volta_almoco, p_saida) > now() then
    raise exception 'Não dá para marcar uma hora que ainda não chegou' using errcode = '22023';
  end if;
  if (p_saida_almoco is null) <> (p_volta_almoco is null) then
    raise exception 'Preencha a saída e a volta do almoço, ou nenhuma das duas' using errcode = '22023';
  end if;
  if p_saida_almoco is not null and (p_entrada is null or p_saida is null) then
    raise exception 'Com almoço, preencha também a entrada e a saída' using errcode = '22023';
  end if;
  if p_volta_almoco < p_saida_almoco then
    raise exception 'A volta do almoço precisa ser depois da saída para o almoço' using errcode = '22023';
  end if;
  if p_saida <= p_entrada or p_saida_almoco < p_entrada or p_volta_almoco > p_saida then
    raise exception 'Confira a ordem: entrada, almoço e saída' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ponto:' || p_prestador::text || ':' || p_data::text, 0));
  insert into public.ponto (empresa_id, prestador_id, data)
  values (v_empresa, p_prestador, p_data)
  on conflict (prestador_id, data) do nothing;
  update public.ponto set
    entrada = p_entrada, saida_almoco = p_saida_almoco, volta_almoco = p_volta_almoco, saida = p_saida,
    corrigido_em = now(), corrigido_por = auth.uid(), motivo_correcao = left(v_motivo, 300)
  where prestador_id = p_prestador and data = p_data and empresa_id = v_empresa
  returning id into v_id;
  return v_id;
end $$;

-- bater_ponto (0032) com a trava de dia corrigido
create or replace function public.bater_ponto(p_id uuid, p_prestador uuid, p_tipo public.tipo_ponto, p_hora_celular timestamptz)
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
  -- dia passado já corrigido pelo Carlos: a marcação fica só registrada e ele é avisado
  if v_aplica and v_ponto.corrigido_em is not null and v_dia < priv.hoje() then
    v_aplica := false;
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_empresa, 'ponto_conferir', v_van, v_dia,
            format('Ponto de %s em %s: chegou uma marcação às %s depois da sua correção; não foi aplicada. Confira.',
                   v_nome, to_char(v_dia, 'DD/MM'), to_char(v_hora at time zone 'America/Sao_Paulo', 'HH24:MI')));
  end if;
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

-- Dias passados que o Carlos precisa ver: sem entrada ou sem saída, ou na escala sem marcação nenhuma.
create function public.pontos_pendentes(p_de date, p_ate date)
returns table (prestador_id uuid, nome text, data date, ponto_id uuid, entrada timestamptz, saida_almoco timestamptz,
               volta_almoco timestamptz, saida timestamptz, motivo text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return query
  select p.prestador_id, pr.nome, p.data, p.id, p.entrada, p.saida_almoco, p.volta_almoco, p.saida,
         case when p.entrada is null then 'sem entrada' else 'sem saída' end
  from public.ponto p join public.prestador pr on pr.id = p.prestador_id
  where p.empresa_id = priv.empresa_id() and p.data between p_de and least(p_ate, priv.hoje() - 1)
    and (p.entrada is null or p.saida is null)
    and p.corrigido_em is null            -- o Carlos já olhou (inclusive falta: dia corrigido sem horas)
  union all
  select distinct e.prestador_id, pr.nome, e.data, null::uuid, null::timestamptz, null::timestamptz, null::timestamptz,
         null::timestamptz, 'na escala, sem ponto'
  from public.escala e join public.prestador pr on pr.id = e.prestador_id and pr.forma_pagamento = 'hora'
  where e.empresa_id = priv.empresa_id() and e.data between p_de and least(p_ate, priv.hoje() - 1)
    and not exists (select 1 from public.ponto p where p.prestador_id = e.prestador_id and p.data = e.data)
  order by 3, 2;
end $$;

-- Ponto de hoje de quem a van pode escolher, marcado em qualquer van. Só horas, nenhum valor.
create or replace function public.ponto_de_hoje()
returns table (prestador_id uuid, entrada timestamptz, saida_almoco timestamptz, volta_almoco timestamptz,
               saida timestamptz, minutos int, almoco_minutos int, pendente boolean)
language sql stable security definer set search_path = '' as $$
  select p.prestador_id, p.entrada, p.saida_almoco, p.volta_almoco, p.saida, h.minutos, h.almoco_minutos, h.pendente
  from public.ponto p
  join public.prestador pr on pr.id = p.prestador_id and pr.ativo and pr.forma_pagamento = 'hora'
  cross join lateral public.horas_do_ponto(p.entrada, p.saida_almoco, p.volta_almoco, p.saida) h
  where priv.van_id() is not null and p.empresa_id = priv.empresa_id() and p.data = priv.hoje()
$$;

revoke execute on function
  public.corrigir_ponto(uuid, date, timestamptz, timestamptz, timestamptz, timestamptz, text),
  public.pontos_pendentes(date, date)
  from public, anon;
grant execute on function
  public.corrigir_ponto(uuid, date, timestamptz, timestamptz, timestamptz, timestamptz, text),
  public.pontos_pendentes(date, date)
  to authenticated;
