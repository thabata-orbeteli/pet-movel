-- 0063 · Semana negativa (R58; resposta da Thábata na D-074, 03/12)
-- "A semana fecha com R$ 0 e o negativo entra como desconto na próxima semana da pessoa, com aviso."
-- - priv.pagar: total negativo (vales maiores que o ganho) agora paga: congela a linha com total 0 e
--   saldo_seguinte = o negativo, e abre um aviso para o Carlos. Sem nenhum dia na semana (só o saldo trazido),
--   não paga: o saldo segue sozinho para a semana atual, sem "Pago" de R$ 0 toda semana.
-- - priv.ajustes_empresa: o saldo_seguinte entra na diferença da semana paga (como uma correção), então vai para
--   a semana aberta da pessoa (a primeira não paga a partir da semana de hoje), com o rótulo "saldo"; quando
--   essa semana é paga, ele fica absorvido. Desmarcar o pago da semana negativa tira o desconto (a semana deixa
--   de estar paga); se a seguinte já foi paga, o desmarcar é recusado como antes.
-- - priv.repartir_semana: na semana negativa, o saldo levado volta para a van da semana (soma das vans = 0 pago);
--   na semana seguinte ele sai da van da semana de origem (ajuste sem correção por dia).
-- - O "Pago" negativo congela a van que recebe o saldo (van_saldo); na semana seguinte o saldo sai dela e só a
--   correção (valor − saldo) segue a regra do mesmo sinal por van. Pagar de novo depois de desmarcar resolve o
--   aviso anterior da mesma semana e pessoa.
-- PROVISÓRIA (D-093): ver docs/decisoes-pendentes.md.

create or replace function priv.ajustes_empresa(p_empresa uuid) returns table (prestador_id uuid, lista jsonb)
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
           coalesce(b.base, 0) - (p.congelado ->> 'base')::numeric - coalesce(a.valor, 0)
             + coalesce((p.congelado ->> 'saldo_seguinte')::numeric, 0) as valor,
           -- saldo negativo ainda não levado (rótulo "saldo da semana" na tela e no extrato)
           case when a.valor is null then (p.congelado ->> 'saldo_seguinte')::numeric end as saldo
    from pagas p
    left join bases b on b.semana = p.semana and b.prestador_id = p.prestador_id
    left join absorvido a on a.semana = p.semana and a.prestador_id = p.prestador_id
  )
  select prestador_id, jsonb_agg(jsonb_build_object('semana', semana, 'valor', valor)
                                || case when saldo < 0 then jsonb_build_object('saldo', saldo) else '{}'::jsonb end
                                order by semana)
  from dif where valor <> 0 group by prestador_id
$$;

create or replace function priv.pagar(p_empresa uuid, p_prestador uuid, p_semana date, p_linha jsonb default null) returns text
language plpgsql set search_path = '' as $$
declare
  v_linha jsonb;
  v_total numeric;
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
  v_total := (v_linha ->> 'total')::numeric;
  if v_total < 0 and jsonb_array_length(v_linha -> 'dias') = 0 then
    -- nada trabalhado: não "paga" R$ 0 toda semana; o saldo segue sozinho para a semana atual
    return 'sem dias nesta semana: o saldo negativo continua para a próxima';
  end if;
  if jsonb_array_length(v_linha -> 'dias') = 0 and (v_linha ->> 'total')::numeric = 0
     and jsonb_array_length(v_linha -> 'ajuste_semanas') = 0 then
    return 'nada a pagar nesta semana';
  end if;
  if v_total < 0 then
    -- R58 (D-074): paga R$ 0 e o negativo vira desconto na semana seguinte da pessoa (priv.ajustes_empresa)
    v_linha := v_linha || jsonb_build_object('total', 0, 'saldo_seguinte', v_total,
                                             'van_saldo', priv.van_da_semana(p_empresa, p_prestador, p_semana));
    -- pagar de novo depois de desmarcar: o aviso antigo é resolvido e entra um novo, com o valor de agora
    update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
    where empresa_id = p_empresa and tipo = 'semana_negativa' and resolvido_em is null and data = p_semana + 5
      and texto like '% de ' || (select nome from public.prestador where id = p_prestador) || ' fechou negativa%';
    insert into public.aviso (empresa_id, tipo, data, texto)
    values (p_empresa, 'semana_negativa', p_semana + 5,
            format('A semana de %s de %s fechou negativa (vales maiores que o ganho): marcada como paga com R$ 0 e − R$ %s entra como desconto na semana seguinte.',
                   to_char(p_semana - 1, 'DD/MM'),
                   (select nome from public.prestador where id = p_prestador),
                   replace(to_char(-v_total, 'FM999999990.00'), '.', ',')));
  end if;
  insert into public.semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values (p_empresa, p_prestador, p_semana, now(), auth.uid(), v_linha)
  on conflict (empresa_id, prestador_id, semana) do update
    set pago_em = now(), pago_por = auth.uid(), congelado = v_linha;
  return null;
end $$;

create or replace function priv.repartir_semana(p_empresa uuid, p_prestador uuid, p_semana date, p_linha jsonb, p_van uuid)
returns table (van_id uuid, valor numeric, base numeric)
language sql stable set search_path = '' as $$
  with l as (select p_linha as c, priv.van_da_semana(p_empresa, p_prestador, p_semana) as vs),
  dias as (select p.van_id, p.valor from l, lateral priv.partes_dias(p_empresa, p_prestador, p_semana, l.c -> 'dias') p),
  aj as (
    select (e ->> 'semana')::date as semana, (e ->> 'valor')::numeric as valor,
           coalesce((e ->> 'saldo')::numeric, 0) as saldo,   -- parte que é saldo negativo levado (R58)
           (select (o.congelado ->> 'van_saldo')::uuid from public.semana_pagamento o
            where o.empresa_id = p_empresa and o.prestador_id = p_prestador and o.semana = (e ->> 'semana')::date
              and o.pago_em is not null) as van_saldo
    from l, jsonb_array_elements(coalesce(l.c -> 'ajuste_semanas', '[]'::jsonb)) e
  ),
  dif as (  -- por van: refeito agora − base congelada da semana de origem
    select aj.semana, aj.valor - aj.saldo as aj_valor, x.van_id, sum(x.valor) as v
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
    group by aj.semana, aj.valor - aj.saldo, x.van_id
  ),
  mesmo as (select * from dif where aj_valor <> 0 and sign(v) = sign(aj_valor)),
  peso as (select semana, sum(abs(v)) as s from mesmo group by semana),
  todas as (
    select d.van_id, d.valor from dias d
    union all
    select coalesce(p_van, l.vs), coalesce((l.c ->> 'extra')::numeric, 0) + coalesce((l.c ->> 'ajuste')::numeric, 0) from l
    union all   -- semana negativa paga com R$ 0: o saldo levado volta na van da semana (sai de lá na semana seguinte)
    select coalesce((l.c ->> 'van_saldo')::uuid, l.vs), -(l.c ->> 'saldo_seguinte')::numeric from l where l.c ? 'saldo_seguinte'
    union all
    select m.van_id, m.aj_valor * abs(m.v) / w.s from mesmo m join peso w on w.semana = m.semana
    union all
    select priv.van_da_semana(p_empresa, p_prestador, aj.semana), aj.valor - aj.saldo
    from aj where not exists (select 1 from peso w where w.semana = aj.semana) and aj.valor <> aj.saldo
    union all   -- saldo negativo levado: sai da van onde a semana negativa o deixou (congelada no "Pago")
    select coalesce(aj.van_saldo, priv.van_da_semana(p_empresa, p_prestador, aj.semana)), aj.saldo
    from aj where aj.saldo <> 0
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
