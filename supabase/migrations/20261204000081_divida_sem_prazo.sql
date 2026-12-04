-- 0081 · Dívida da semana negativa sem prazo (S02, D-093.6, Thábata 04/12)
-- A semana negativa paga com R$ 0 leva o negativo para a semana seguinte (R58). Antes, a dívida só era procurada nas
-- semanas pagas dos últimos 6 meses e sumia depois disso. Agora a semana negativa mais antiga que 6 meses, com o
-- saldo ainda não levado, continua entrando na semana aberta da pessoa (só o saldo; correções de semana paga
-- continuam olhando 6 meses).

create or replace function priv.ajustes_empresa(p_empresa uuid) returns table (prestador_id uuid, lista jsonb)
language sql stable set search_path = '' as $$
  with pagas as (
    -- correções: semanas pagas dos últimos 6 meses
    select s.prestador_id, s.semana, s.congelado from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana >= priv.semana_de(priv.hoje()) - 182
  ),
  antigas as (
    -- D-093.6: dívida da semana negativa sem prazo: semana paga há mais de 6 meses com saldo ainda não levado
    select s.prestador_id, s.semana, (s.congelado ->> 'saldo_seguinte')::numeric as saldo
    from public.semana_pagamento s
    where s.empresa_id = p_empresa and s.pago_em is not null and s.semana < priv.semana_de(priv.hoje()) - 182
      and (s.congelado ->> 'saldo_seguinte')::numeric < 0
      and not exists (select 1 from public.semana_pagamento x, jsonb_array_elements(coalesce(x.congelado -> 'ajuste_semanas', '[]'::jsonb)) e
                      where x.empresa_id = p_empresa and x.prestador_id = s.prestador_id and x.pago_em is not null
                        and (e ->> 'semana')::date = s.semana)
  ),
  semanas as (select distinct semana from pagas),
  bases as (
    select w.semana, d.prestador_id, sum(d.diaria + d.valor_horas + d.comissoes + d.comissoes_g - d.vales) as base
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
    union all
    select an.prestador_id, an.semana, an.saldo, an.saldo from antigas an
  )
  select prestador_id, jsonb_agg(jsonb_build_object('semana', semana, 'valor', valor)
                                || case when saldo < 0 then jsonb_build_object('saldo', saldo) else '{}'::jsonb end
                                order by semana)
  from dif where valor <> 0 group by prestador_id
$$;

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
              and (sp.semana >= priv.semana_de(priv.hoje()) - 182
                   or (sp.congelado ->> 'saldo_seguinte')::numeric < 0)   -- dívida sem prazo (D-093.6)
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
      -- pendentes da semana do atendimento e, na semana do último sábado, também os G do mês (R65)
      'comissoes_pendentes', (select count(*) from public.comissao cm join public.atendimento a on a.id = cm.atendimento_id
                              join public.tipo_comissao t on t.id = cm.tipo_comissao_id
                              where cm.empresa_id = v_empresa and cm.pendente and a.situacao = 'finalizado'
                                and (a.data between v_semana - 1 and v_semana + 5
                                     or t.marcada_pela_equipe and a.data between v_semana - 43 and v_semana + 5
                                        and priv.pagamento_g(a.data) between v_semana - 1 and v_semana + 5)),
      'pessoas', coalesce((select jsonb_agg(l.linha order by l.nome) from linhas l
                           -- sem nada na semana e sem ajuste: fica de fora
                           where (l.linha ->> 'congelado')::boolean or jsonb_array_length(l.linha -> 'dias') > 0
                              or (l.linha ->> 'total')::numeric <> 0 or (l.linha ->> 'extra')::numeric <> 0
                              or jsonb_array_length(coalesce(l.linha -> 'ajuste_semanas', '[]'::jsonb)) > 0), '[]'::jsonb)
    )
  );
end $$;
