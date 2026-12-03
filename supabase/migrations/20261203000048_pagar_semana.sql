-- 0048 · Pagar a semana (T58). Só admin.
-- - definir_extra(prestador, semana, valor, motivo): extra da semana (0 tira); semana paga recusa.
-- - marcar_pago(prestador, semana): grava quando e quem pagou e congela a linha da pessoa (o objeto de
--   resumo_semana naquele momento). Pagar de novo não muda nada. Recusa com ponto pendente ou sem valor.
-- - marcar_todos_pagos(semana): paga quem pode; devolve os pagos e os pulados com o motivo.
-- - desmarcar_pago(prestador, semana, motivo): motivo obrigatório, registro de quem e quando; só se não houver
--   semana paga depois dessa da mesma pessoa (os ajustes já levados adiante dependem dela).
-- - Ajuste de semana paga: correção depois do pagamento (ponto, comissão, escala, vale, valor) não muda o
--   congelado; a diferença (total refeito − congelado − o que outras semanas já levaram) entra como ajuste na
--   semana aberta atual da pessoa (a primeira não paga a partir da semana de hoje), com o detalhe por semana.
--   Olha as semanas pagas dos últimos 6 meses (calculadas uma vez por semana, não por pessoa).
-- - Não paga: total negativo (vale maior que o ganho), ponto pendente, sem valor, ainda trabalhando hoje
--   (entrada sem saída), nada na semana; marcar_pago recebe o total que a tela mostrou e recusa se mudou.
-- - Valor de diária/hora com vigência dentro de semana já paga é recusado (semana paga não muda).
-- PROVISÓRIA (D-074): ver docs/decisoes-pendentes.md.

alter table public.semana_pagamento
  add column desmarcado_em      timestamptz,
  add column desmarcado_por     uuid references public.usuario(id),
  add column motivo_desmarcado  text check (length(motivo_desmarcado) <= 300);
select priv.fk_empresa('public.semana_pagamento'::regclass, 'desmarcado_por', 'public.usuario'::regclass);

-- Primeira semana não paga da pessoa a partir da semana de hoje (onde os ajustes entram)
create function priv.semana_alvo(p_empresa uuid, p_prestador uuid) returns date
language plpgsql stable set search_path = '' as $$
declare v date := priv.semana_de(priv.hoje());
begin
  while exists (select 1 from public.semana_pagamento s where s.empresa_id = p_empresa and s.prestador_id = p_prestador
                and s.semana = v and s.pago_em is not null) loop
    v := v + 7;
  end loop;
  return v;
end $$;

-- Diferenças das semanas pagas (últimos 6 meses) ainda não levadas para outra semana, por pessoa:
-- [{semana, valor}]. dias_semana roda uma vez por semana paga, para todo mundo.
create function priv.ajustes_empresa(p_empresa uuid) returns table (prestador_id uuid, lista jsonb)
language sql stable set search_path = '' as $$
  with pagas as (
    select s.prestador_id, s.semana, s.congelado from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana >= priv.semana_de(priv.hoje()) - 182
  ),
  semanas as (select distinct semana from pagas),
  bases as (
    select w.semana, d.prestador_id, sum(d.diaria + d.valor_horas + d.comissoes - d.vales) as base
    from semanas w, lateral priv.dias_semana(p_empresa, w.semana) d
    group by w.semana, d.prestador_id
  ),
  absorvido as (
    select x.prestador_id, (e ->> 'semana')::date as semana, sum((e ->> 'valor')::numeric) as valor
    from public.semana_pagamento x, jsonb_array_elements(coalesce(x.congelado -> 'ajuste_semanas', '[]'::jsonb)) e
    where x.empresa_id = p_empresa and x.pago_em is not null
    group by x.prestador_id, (e ->> 'semana')::date
  ),
  dif as (
    select p.prestador_id, p.semana,
           coalesce(b.base, 0) - (p.congelado ->> 'base')::numeric - coalesce(a.valor, 0) as valor
    from pagas p
    left join bases b on b.semana = p.semana and b.prestador_id = p.prestador_id
    left join absorvido a on a.semana = p.semana and a.prestador_id = p.prestador_id
  )
  select prestador_id, jsonb_agg(jsonb_build_object('semana', semana, 'valor', valor) order by semana)
  from dif where valor <> 0 group by prestador_id
$$;

-- A linha da pessoa na semana (refeita agora; com os ajustes se for a semana alvo)
-- p_ajustes: os ajustes da pessoa já calculados (resumo); nulo = calcular aqui
create function priv.pessoa_semana(p_empresa uuid, p_prestador uuid, p_semana date, p_ajustes jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_p     public.prestador;
  v_sp    public.semana_pagamento;
  v_aj    jsonb := '[]'::jsonb;
  v_auto  numeric := 0;
  v_out   jsonb;
begin
  select * into v_p from public.prestador where id = p_prestador and empresa_id = p_empresa;
  select * into v_sp from public.semana_pagamento where empresa_id = p_empresa and prestador_id = p_prestador and semana = p_semana;
  if p_semana = priv.semana_alvo(p_empresa, p_prestador) then
    v_aj := coalesce(p_ajustes, (select a.lista from priv.ajustes_empresa(p_empresa) a where a.prestador_id = p_prestador), '[]'::jsonb);
    v_auto := coalesce((select sum((e ->> 'valor')::numeric) from jsonb_array_elements(v_aj) e), 0);
  end if;
  with dias as (select * from priv.dias_semana(p_empresa, p_semana) d where d.prestador_id = p_prestador),
  t as (
    select (select count(*) from dias where tem_diaria)::int as diarias,
           coalesce((select sum(diaria) from dias), 0) as valor_diarias,
           coalesce((select sum(minutos) from dias where not ponto_pendente), 0)::int as minutos,
           coalesce((select sum(valor_horas) from dias), 0) as valor_horas,
           coalesce((select sum(comissoes) from dias), 0) as comissoes,
           coalesce((select sum(vales) from dias), 0) as vales,
           coalesce((select jsonb_agg(jsonb_build_object(
               'data', data, 'diaria', diaria, 'minutos', minutos, 'valor_horas', valor_horas,
               'ponto_pendente', ponto_pendente, 'comissoes', comissoes, 'vales', vales,
               'sem_valor', sem_valor, 'van_avisou_diferenca', van_avisou) order by data) from dias), '[]'::jsonb) as dias,
           exists (select 1 from dias where ponto_pendente) as pendente,
           exists (select 1 from dias where sem_valor) as sem_valor,
           exists (select 1 from dias where van_avisou) as van_avisou,
           exists (select 1 from public.ponto pt where pt.empresa_id = p_empresa and pt.prestador_id = p_prestador
                   and pt.data = priv.hoje() and pt.data between p_semana - 1 and p_semana + 5
                   and pt.entrada is not null and pt.saida is null) as trabalhando
  )
  select jsonb_build_object(
    'prestador_id', v_p.id, 'nome', v_p.nome, 'funcao', v_p.funcao, 'forma_pagamento', v_p.forma_pagamento,
    'diarias', t.diarias, 'valor_diarias', t.valor_diarias, 'minutos', t.minutos, 'valor_horas', t.valor_horas,
    'comissoes', t.comissoes, 'vales', t.vales,
    'base', t.valor_diarias + t.valor_horas + t.comissoes - t.vales,
    'extra', coalesce(v_sp.extra, 0), 'motivo_extra', v_sp.motivo_extra,
    'ajuste', coalesce(v_sp.ajuste, 0), 'motivo_ajuste', v_sp.motivo_ajuste,
    'ajuste_auto', v_auto, 'ajuste_semanas', v_aj,
    'total', t.valor_diarias + t.valor_horas + t.comissoes - t.vales + coalesce(v_sp.extra, 0) + coalesce(v_sp.ajuste, 0) + v_auto,
    'pago_em', null, 'congelado', false, 'sem_valor', t.sem_valor,
    'ponto_pendente', t.pendente, 'van_avisou_diferenca', t.van_avisou, 'trabalhando_hoje', t.trabalhando, 'dias', t.dias)
  into v_out from t;
  return v_out;
end $$;

revoke execute on function priv.semana_alvo(uuid, uuid), priv.ajustes_empresa(uuid),
  priv.pessoa_semana(uuid, uuid, date, jsonb) from public, anon, authenticated;

create or replace function public.resumo_semana(p_semana date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null then
    raise exception 'Diga a semana' using errcode = '22023';
  end if;
  v_semana := priv.semana_de(p_semana);
  return (
    with pessoas as (
      select prestador_id from priv.dias_semana(v_empresa, v_semana)
      union select sp.prestador_id from public.semana_pagamento sp where sp.empresa_id = v_empresa and sp.semana = v_semana
      -- quem tem semana paga recente: pode ter ajuste a receber nesta semana
      union select sp.prestador_id from public.semana_pagamento sp
            where sp.empresa_id = v_empresa and sp.pago_em is not null and v_semana >= priv.semana_de(priv.hoje())
              and sp.semana >= priv.semana_de(priv.hoje()) - 182
    ),
    aj as (select * from priv.ajustes_empresa(v_empresa) where v_semana >= priv.semana_de(priv.hoje())),
    linhas as (
      select p.nome, case when sp.pago_em is not null
                          then sp.congelado || jsonb_build_object('pago_em', sp.pago_em, 'congelado', true)
                          else priv.pessoa_semana(v_empresa, p.id, v_semana,
                                                  coalesce((select aj.lista from aj where aj.prestador_id = p.id), '[]'::jsonb)) end as linha
      from pessoas pe join public.prestador p on p.id = pe.prestador_id and p.empresa_id = v_empresa
      left join public.semana_pagamento sp on sp.empresa_id = v_empresa and sp.prestador_id = p.id and sp.semana = v_semana
    )
    select jsonb_build_object(
      'semana', v_semana, 'de', v_semana - 1, 'ate', v_semana + 5,
      'comissoes_pendentes', (select count(*) from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
                              where cm.empresa_id = v_empresa and cm.pendente and a.situacao = 'finalizado'
                                and a.data between v_semana - 1 and v_semana + 5),
      'pessoas', coalesce((select jsonb_agg(l.linha order by l.nome) from linhas l
                           -- sem nada na semana e sem ajuste: fica de fora
                           where (l.linha ->> 'congelado')::boolean or jsonb_array_length(l.linha -> 'dias') > 0
                              or (l.linha ->> 'total')::numeric <> 0 or (l.linha ->> 'extra')::numeric <> 0
                              or jsonb_array_length(coalesce(l.linha -> 'ajuste_semanas', '[]'::jsonb)) > 0), '[]'::jsonb)
    )
  );
end $$;

-- ---------------------------------------------------------------- funções do Carlos
create function priv.travar_semanas() returns void
language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('semanas:' || priv.empresa_id()::text, 0))
$$;
revoke execute on function priv.travar_semanas() from public, anon, authenticated;

create function public.definir_extra(p_prestador uuid, p_semana date, p_valor numeric, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date := priv.semana_de(p_semana);
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null or v_semana > priv.semana_de(priv.hoje()) + 7 or v_semana < priv.semana_de(priv.hoje()) - 182 then
    raise exception 'Semana inválida' using errcode = '22023';
  end if;
  if p_valor is null or p_valor < 0 or round(p_valor, 2) <> p_valor then
    raise exception 'Valor inválido (desconto vai como vale)' using errcode = '22023';
  end if;
  if p_valor > 0 and v_motivo is null then
    raise exception 'Diga o motivo do extra' using errcode = '22023';
  end if;
  perform priv.travar_semanas();
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.semana_pagamento where empresa_id = v_empresa and prestador_id = p_prestador
             and semana = v_semana and pago_em is not null) then
    raise exception 'Semana já paga: desmarque o pago para mudar o extra' using errcode = '22023';
  end if;
  insert into public.semana_pagamento (empresa_id, prestador_id, semana, extra, motivo_extra)
  values (v_empresa, p_prestador, v_semana, p_valor, case when p_valor > 0 then left(v_motivo, 300) end)
  on conflict (empresa_id, prestador_id, semana) do update
    set extra = excluded.extra, motivo_extra = excluded.motivo_extra;
end $$;

-- paga uma pessoa; devolve null se pagou (ou já estava paga) ou o motivo de não pagar.
-- p_linha: a linha já calculada (marcar todos reaproveita a do resumo); nula = calcular aqui.
create function priv.pagar(p_empresa uuid, p_prestador uuid, p_semana date, p_linha jsonb default null) returns text
language plpgsql set search_path = '' as $$
declare v_linha jsonb;
begin
  if exists (select 1 from public.semana_pagamento where empresa_id = p_empresa and prestador_id = p_prestador
             and semana = p_semana and pago_em is not null) then
    return null;
  end if;
  v_linha := coalesce(p_linha, priv.pessoa_semana(p_empresa, p_prestador, p_semana));
  if (v_linha ->> 'ponto_pendente')::boolean then
    return 'tem dia de ponto pendente: corrija o ponto antes de pagar';
  end if;
  if (v_linha ->> 'sem_valor')::boolean then
    return 'falta o valor da diária ou da hora no cadastro';
  end if;
  if (v_linha ->> 'trabalhando_hoje')::boolean then
    return 'ainda está trabalhando hoje (ponto sem saída)';
  end if;
  if (v_linha ->> 'total')::numeric < 0 then
    return 'o total ficou negativo (vales maiores que o ganho): o Carlos decide como descontar';
  end if;
  if jsonb_array_length(v_linha -> 'dias') = 0 and (v_linha ->> 'total')::numeric = 0
     and jsonb_array_length(v_linha -> 'ajuste_semanas') = 0 then
    return 'nada a pagar nesta semana';
  end if;
  insert into public.semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values (p_empresa, p_prestador, p_semana, now(), auth.uid(), v_linha)
  on conflict (empresa_id, prestador_id, semana) do update
    set pago_em = now(), pago_por = auth.uid(), congelado = v_linha;
  return null;
end $$;
revoke execute on function priv.pagar(uuid, uuid, date, jsonb) from public, anon, authenticated;

-- p_total: o total que a tela mostrou (nulo = não conferir)
create function public.marcar_pago(p_prestador uuid, p_semana date, p_total numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date := priv.semana_de(p_semana);
  v_motivo  text;
  v_linha   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null then
    raise exception 'Diga a semana' using errcode = '22023';
  end if;
  if v_semana > priv.semana_de(priv.hoje()) then
    raise exception 'Essa semana ainda não começou' using errcode = '22023';
  end if;
  perform priv.travar_semanas();
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  if p_total is not null and not exists (select 1 from public.semana_pagamento where empresa_id = v_empresa
                                         and prestador_id = p_prestador and semana = v_semana and pago_em is not null) then
    v_linha := priv.pessoa_semana(v_empresa, p_prestador, v_semana);
    if (v_linha ->> 'total')::numeric <> p_total then
      raise exception 'O valor mudou (agora R$ %): confira antes de marcar como pago',
        replace(to_char((v_linha ->> 'total')::numeric, 'FM999999990.00'), '.', ',') using errcode = '22023';
    end if;
  end if;
  v_motivo := priv.pagar(v_empresa, p_prestador, v_semana, v_linha);
  if v_motivo is not null then
    raise exception 'Não dá para marcar como pago: %', v_motivo using errcode = '22023';
  end if;
end $$;

create function public.marcar_todos_pagos(p_semana date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date := priv.semana_de(p_semana);
  r         record;
  v_motivo  text;
  v_pagos   int := 0;
  v_pulados jsonb := '[]'::jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_semana is null or v_semana > priv.semana_de(priv.hoje()) then
    raise exception 'Essa semana ainda não começou' using errcode = '22023';
  end if;
  perform priv.travar_semanas();
  for r in select x ->> 'prestador_id' as id, x ->> 'nome' as nome, x as linha
           from jsonb_array_elements(public.resumo_semana(v_semana) -> 'pessoas') x
           where not (x ->> 'congelado')::boolean loop
    v_motivo := priv.pagar(v_empresa, r.id::uuid, v_semana, r.linha);
    if v_motivo is null then
      v_pagos := v_pagos + 1;
    else
      v_pulados := v_pulados || jsonb_build_object('nome', r.nome, 'motivo', v_motivo);
    end if;
  end loop;
  return jsonb_build_object('pagos', v_pagos, 'pulados', v_pulados);
end $$;

create function public.desmarcar_pago(p_prestador uuid, p_semana date, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_semana  date := priv.semana_de(p_semana);
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  perform priv.travar_semanas();
  if exists (select 1 from public.semana_pagamento where empresa_id = v_empresa and prestador_id = p_prestador
             and semana > v_semana and pago_em is not null) then
    raise exception 'Há semana paga depois desta: desmarque primeiro a mais recente' using errcode = '22023';
  end if;
  update public.semana_pagamento
  set pago_em = null, pago_por = null, congelado = null,
      desmarcado_em = now(), desmarcado_por = auth.uid(), motivo_desmarcado = v_motivo
  where empresa_id = v_empresa and prestador_id = p_prestador and semana = v_semana and pago_em is not null;
  if not found then
    raise exception 'Esta semana não está marcada como paga' using errcode = '22023';
  end if;
end $$;

revoke execute on function public.definir_extra(uuid, date, numeric, text), public.marcar_pago(uuid, date, numeric),
  public.marcar_todos_pagos(date), public.desmarcar_pago(uuid, date, text) from public, anon;
grant execute on function public.definir_extra(uuid, date, numeric, text), public.marcar_pago(uuid, date, numeric),
  public.marcar_todos_pagos(date), public.desmarcar_pago(uuid, date, text) to authenticated;

-- Semana paga não muda: valor novo de diária/hora só a partir do domingo seguinte à última semana paga.
create function priv.valor_depois_do_pago() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ultima date;
begin
  select max(s.semana) into v_ultima from public.semana_pagamento s
  where s.prestador_id = new.prestador_id and s.pago_em is not null;
  if v_ultima is not null and new.vigencia_inicio <= v_ultima + 5 then
    raise exception 'A semana de % já foi paga: o valor novo vale a partir de %',
      to_char(v_ultima, 'DD/MM'), to_char(v_ultima + 6, 'DD/MM') using errcode = '22023';
  end if;
  return new;
end $$;
create trigger valor_depois_do_pago before insert or update of vigencia_inicio, valor, forma_pagamento on public.prestador_valor
for each row execute function priv.valor_depois_do_pago();
revoke execute on function priv.valor_depois_do_pago() from public, anon, authenticated;
