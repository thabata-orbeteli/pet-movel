-- 0060 · Prestadores por van sem proporção de dias (R55; resposta da Thábata na D-080.3, 03/12)
-- "Nada de proporção de dias: tudo vai para a van onde aconteceu (diárias, horas, comissões, vales lançados na
-- van). O extra e o vale lançado pelo Carlos ficam na van que o Carlos escolher. O ajuste (correção de semana já
-- paga) vai para a van do dia corrigido."
-- - vale.van_id (vale do Carlos) e semana_pagamento.van_id (van do extra e do ajuste manual): escolhidos pelo
--   Carlos; no banco podem ficar vazios (vales e extras de antes), e aí vão para a van do dia / da semana.
-- - priv.partes_dias(empresa, prestador, dias): reparte as linhas dia a dia (o formato de resumo_semana) por van:
--   diária e horas → van do dia (escala; sem escala, a do ponto); comissões → van do atendimento (proporção das
--   comissões atuais do dia; sem nenhuma, van do dia); vales → van do caixa ou a van do vale do Carlos (proporção
--   dos vales atuais do dia; sem van, van do dia). Dia sem van → "van da semana" (a mais frequente da pessoa na
--   semana; empate ou nenhuma: a primeira van ativa em ordem de nome).
-- - No "Pago" (gatilho), a repartição por van é congelada junto (congelado.vans e vans_base): dias + extra e
--   ajuste manual (van escolhida ou van da semana) + ajuste automático de cada semana de origem, que vai para as
--   vans cuja diferença (refeito − base congelada daquela semana) tem o mesmo sinal do ajuste (van do dia
--   corrigido). Arredonda por pessoa e semana; centavo na primeira van em ordem de nome: soma = total pago.
-- - priv.prestadores_van(empresa, mes): soma a repartição congelada das semanas pagas com sábado no mês (semana
--   paga antes desta migration: refeita com os dados de agora). Mês já apurado não muda com correção posterior.
-- PROVISÓRIA (D-089): ver docs/decisoes-pendentes.md.

alter table public.vale add column van_id uuid references public.van(id);
select priv.fk_empresa('public.vale'::regclass, 'van_id', 'public.van'::regclass);
alter table public.semana_pagamento add column van_id uuid references public.van(id);
select priv.fk_empresa('public.semana_pagamento'::regclass, 'van_id', 'public.van'::regclass);

-- ---------------------------------------------------------------- Carlos escolhe a van
drop function public.lancar_vale(uuid, date, numeric, text);
create function public.lancar_vale(p_prestador uuid, p_data date, p_valor numeric, p_obs text default null,
                                   p_van uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor <= 0 or round(p_valor, 2) <> p_valor or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_data is null or p_data > priv.hoje() then
    raise exception 'A data do vale não pode ser no futuro' using errcode = '22023';
  end if;
  if p_data < priv.hoje() - 60 then
    raise exception 'Data do vale antiga demais (mais de 60 dias): confira o ano' using errcode = '22023';
  end if;
  if length(btrim(p_obs)) > 300 then
    raise exception 'Observação longa demais (até 300 letras)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Pessoa não encontrada' using errcode = 'P0002';
  end if;
  if p_van is not null and not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = 'P0002';
  end if;
  insert into public.vale (empresa_id, prestador_id, data, valor, origem, obs, lancado_por, van_id)
  values (v_empresa, p_prestador, p_data, p_valor, 'carlos', nullif(btrim(p_obs), ''), auth.uid(), p_van)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.lancar_vale(uuid, date, numeric, text, uuid) from public, anon;
grant execute on function public.lancar_vale(uuid, date, numeric, text, uuid) to authenticated;

drop function public.definir_extra(uuid, date, numeric, text);
create function public.definir_extra(p_prestador uuid, p_semana date, p_valor numeric, p_motivo text,
                                     p_van uuid default null) returns void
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
  if p_van is not null and not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.semana_pagamento where empresa_id = v_empresa and prestador_id = p_prestador
             and semana = v_semana and pago_em is not null) then
    raise exception 'Semana já paga: desmarque o pago para mudar o extra' using errcode = '22023';
  end if;
  insert into public.semana_pagamento (empresa_id, prestador_id, semana, extra, motivo_extra, van_id)
  values (v_empresa, p_prestador, v_semana, p_valor, case when p_valor > 0 then left(v_motivo, 300) end,
          case when p_valor > 0 then p_van end)
  on conflict (empresa_id, prestador_id, semana) do update
    set extra = excluded.extra, motivo_extra = excluded.motivo_extra, van_id = excluded.van_id;
end $$;
revoke execute on function public.definir_extra(uuid, date, numeric, text, uuid) from public, anon;
grant execute on function public.definir_extra(uuid, date, numeric, text, uuid) to authenticated;

-- ---------------------------------------------------------------- repartição
-- Van do dia da pessoa: escala; sem escala, a do ponto com entrada
create function priv.van_do_dia(p_empresa uuid, p_prestador uuid, p_data date) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    (select e.van_id from public.escala e
     where e.empresa_id = p_empresa and e.prestador_id = p_prestador and e.data = p_data
     order by e.van_id limit 1),
    (select pt.van_id from public.ponto pt
     where pt.empresa_id = p_empresa and pt.prestador_id = p_prestador and pt.data = p_data and pt.entrada is not null))
$$;

-- Van da semana: a mais frequente da pessoa (domingo a sábado); empate → primeira em ordem de nome;
-- nenhuma → primeira van ativa (ou qualquer uma, se nenhuma estiver ativa)
create function priv.van_da_semana(p_empresa uuid, p_prestador uuid, p_semana date) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    (select x.van from (select priv.van_do_dia(p_empresa, p_prestador, p_semana - 1 + g.k) as van
                        from generate_series(0, 6) g(k)) x
     join public.van vn on vn.id = x.van
     group by x.van, vn.nome order by count(*) desc, vn.nome, x.van limit 1),
    (select vn.id from public.van vn where vn.empresa_id = p_empresa order by not vn.ativa, vn.nome, vn.id limit 1))
$$;

-- Reparte linhas dia a dia ({data, diaria, valor_horas, comissoes, vales}) entre as vans, sem arredondar.
create function priv.partes_dias(p_empresa uuid, p_prestador uuid, p_semana date, p_dias jsonb)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with d as (
    select (x ->> 'data')::date as data,
           coalesce((x ->> 'diaria')::numeric, 0) + coalesce((x ->> 'valor_horas')::numeric, 0) as fixo,
           coalesce((x ->> 'comissoes')::numeric, 0) as comissoes,
           coalesce((x ->> 'vales')::numeric, 0) as vales
    from jsonb_array_elements(coalesce(p_dias, '[]'::jsonb)) x
  ),
  dv as (
    select d.*, coalesce(priv.van_do_dia(p_empresa, p_prestador, d.data), priv.van_da_semana(p_empresa, p_prestador, p_semana)) as van
    from d
  ),
  -- comissões atuais do dia por van do atendimento
  cm as (
    select a.data, a.van_id, sum(c.valor) as valor
    from public.comissao c join public.atendimento a on a.id = c.atendimento_id
    where c.empresa_id = p_empresa and c.prestador_id = p_prestador and not c.pendente and a.situacao = 'finalizado'
      and a.data in (select data from d)
    group by a.data, a.van_id
  ),
  -- vales atuais do dia por van: caixa → van do caixa; Carlos → van escolhida (vazia: fica para a van do dia)
  vl as (
    select v.data, coalesce(cx.van_id, v.van_id) as van_id, sum(v.valor) as valor
    from public.vale v
    left join public.movimento_caixa m on m.id = v.movimento_caixa_id
    left join public.caixa_van cx on cx.id = m.caixa_van_id
    where v.empresa_id = p_empresa and v.prestador_id = p_prestador and v.apagado_em is null
      and v.data in (select data from d)
    group by v.data, coalesce(cx.van_id, v.van_id)
  )
  select van, fixo from dv where fixo <> 0
  union all
  -- comissões: proporção das atuais; sem nenhuma atual, van do dia
  select coalesce(c.van_id, dv.van),
         case when c.van_id is null then dv.comissoes
              else dv.comissoes * c.valor / sum(c.valor) over (partition by dv.data) end
  from dv left join cm c on c.data = dv.data and c.valor > 0
  where dv.comissoes <> 0
  union all
  -- vales (descontam): proporção dos atuais; sem van ou sem atual, van do dia
  select coalesce(v.van_id, dv.van),
         case when v.data is null then -dv.vales
              else -dv.vales * v.valor / sum(v.valor) over (partition by dv.data) end
  from dv left join vl v on v.data = dv.data and v.valor > 0
  where dv.vales <> 0
$$;

-- Repartição por van de uma semana (linha de resumo_semana/congelado), com os dados de agora:
-- valor = parte final arredondada (soma = total da linha; centavo na primeira van em ordem de nome);
-- base = só a parte dos dias, sem arredondar (é com ela que um ajuste futuro dessa semana é comparado).
-- Ajuste automático de cada semana de origem: diferença por van entre o refeito agora e a base congelada
-- daquela semana; o valor do ajuste vai só para as vans cuja diferença tem o mesmo sinal, na proporção do
-- tamanho; nenhuma → van da semana de origem.
create function priv.repartir_semana(p_empresa uuid, p_prestador uuid, p_semana date, p_linha jsonb, p_van uuid)
returns table (van_id uuid, valor numeric, base numeric)
language sql stable set search_path = '' as $$
  with l as (select p_linha as c, priv.van_da_semana(p_empresa, p_prestador, p_semana) as vs),
  dias as (select p.van_id, p.valor from l, lateral priv.partes_dias(p_empresa, p_prestador, p_semana, l.c -> 'dias') p),
  aj as (
    select (e ->> 'semana')::date as semana, (e ->> 'valor')::numeric as valor
    from l, jsonb_array_elements(coalesce(l.c -> 'ajuste_semanas', '[]'::jsonb)) e
  ),
  dif as (  -- por van: refeito agora − base congelada da semana de origem
    select aj.semana, aj.valor as aj_valor, x.van_id, sum(x.valor) as v
    from aj, lateral (
      select p.van_id, p.valor from priv.partes_dias(p_empresa, p_prestador, aj.semana,
        (select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'diaria', d.diaria, 'valor_horas', d.valor_horas,
                                                      'comissoes', d.comissoes, 'vales', d.vales)), '[]'::jsonb)
         from priv.dias_semana(p_empresa, aj.semana) d where d.prestador_id = p_prestador)) p
      union all
      select (b.key)::uuid, -(b.value #>> '{}')::numeric
      from public.semana_pagamento o, jsonb_each(o.congelado -> 'vans_base') b
      where o.empresa_id = p_empresa and o.prestador_id = p_prestador and o.semana = aj.semana and o.pago_em is not null
      union all   -- semana de origem paga antes da 0060 (sem base congelada): base pelos dias de lá
      select p.van_id, -p.valor from public.semana_pagamento o,
        lateral priv.partes_dias(p_empresa, p_prestador, aj.semana, o.congelado -> 'dias') p
      where o.empresa_id = p_empresa and o.prestador_id = p_prestador and o.semana = aj.semana and o.pago_em is not null
        and not (o.congelado ? 'vans_base')
    ) x
    group by aj.semana, aj.valor, x.van_id
  ),
  mesmo as (select * from dif where aj_valor <> 0 and sign(v) = sign(aj_valor)),
  peso as (select semana, sum(abs(v)) as s from mesmo group by semana),
  todas as (
    select d.van_id, d.valor from dias d
    union all
    select coalesce(p_van, l.vs), coalesce((l.c ->> 'extra')::numeric, 0) + coalesce((l.c ->> 'ajuste')::numeric, 0) from l
    union all
    select m.van_id, m.aj_valor * abs(m.v) / w.s from mesmo m join peso w on w.semana = m.semana
    union all
    select priv.van_da_semana(p_empresa, p_prestador, aj.semana), aj.valor
    from aj where not exists (select 1 from peso w where w.semana = aj.semana)
  ),
  s as (select t.van_id, round(sum(t.valor), 2) as valor from todas t where t.van_id is not null group by t.van_id),
  tot as (select coalesce(round((l.c ->> 'total')::numeric, 2), (select sum(valor) from s), 0) as total, l.vs from l),
  o as (select s.*, row_number() over (order by vn.nome, vn.id) as ordem from s join public.van vn on vn.id = s.van_id),
  final as (
    select o.van_id, case when o.ordem = 1 then o.valor + tot.total - (select sum(valor) from s) else o.valor end as valor
    from o, tot
    union all
    select tot.vs, tot.total from tot where not exists (select 1 from s) and tot.vs is not null
  )
  select f.van_id, f.valor, (select sum(d.valor) from dias d where d.van_id = f.van_id)
  from final f
  union all   -- van só com base (parte zerada no final) também guarda a base
  select d.van_id, 0, sum(d.valor) from dias d
  where d.van_id is not null and not exists (select 1 from final f where f.van_id = d.van_id)
  group by d.van_id
$$;

-- No "Pago", congela a repartição por van (vans e vans_base): o resultado de um mês já apurado não muda
-- com correção posterior de escala, ponto, comissão ou vale (a diferença vira ajuste, na van do dia corrigido).
create function priv.congelar_vans() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pago_em is not null and new.congelado is not null and not (new.congelado ? 'vans') then
    new.congelado := new.congelado || jsonb_build_object(
      'vans', coalesce((select jsonb_object_agg(r.van_id, r.valor) from
                        priv.repartir_semana(new.empresa_id, new.prestador_id, new.semana, new.congelado, new.van_id) r
                        where r.van_id is not null and r.valor <> 0), '{}'::jsonb),
      'vans_base', coalesce((select jsonb_object_agg(r.van_id, r.base) from
                             priv.repartir_semana(new.empresa_id, new.prestador_id, new.semana, new.congelado, new.van_id) r
                             where r.van_id is not null and r.base is not null), '{}'::jsonb));
  end if;
  return new;
end $$;
create trigger congelar_vans before insert or update of pago_em, congelado on public.semana_pagamento
  for each row execute function priv.congelar_vans();

-- A semana paga repartida por van: a congelada no "Pago"; semana paga antes da 0060, refeita agora
create function priv.partes_pago(p_empresa uuid, p_prestador uuid, p_semana date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  select (v.key)::uuid, (v.value #>> '{}')::numeric
  from public.semana_pagamento s, jsonb_each(s.congelado -> 'vans') v
  where s.empresa_id = p_empresa and s.prestador_id = p_prestador and s.semana = p_semana and s.pago_em is not null
  union all
  select r.van_id, r.valor
  from public.semana_pagamento s, lateral priv.repartir_semana(p_empresa, p_prestador, p_semana, s.congelado, s.van_id) r
  where s.empresa_id = p_empresa and s.prestador_id = p_prestador and s.semana = p_semana and s.pago_em is not null
    and not (s.congelado ? 'vans') and r.van_id is not null and r.valor <> 0
$$;

create or replace function priv.prestadores_van(p_empresa uuid, p_mes date)
returns table (van_id uuid, valor numeric)
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  partes as (
    select p.van_id, p.valor
    from m, public.semana_pagamento s, lateral priv.partes_pago(p_empresa, s.prestador_id, s.semana) p
    where s.empresa_id = p_empresa and s.pago_em is not null
      and s.semana + 5 >= m.ini and s.semana + 5 < m.fim
  ),
  soma as (select van_id, sum(valor) as valor from partes group by van_id)
  select vn.id, coalesce(s.valor, 0)
  from public.van vn left join soma s on s.van_id = vn.id
  where vn.empresa_id = p_empresa and (vn.ativa or s.valor is not null)
$$;

revoke execute on function priv.van_do_dia(uuid, uuid, date), priv.van_da_semana(uuid, uuid, date),
  priv.partes_dias(uuid, uuid, date, jsonb), priv.partes_pago(uuid, uuid, date),
  priv.repartir_semana(uuid, uuid, date, jsonb, uuid), priv.congelar_vans()
  from public, anon, authenticated;
