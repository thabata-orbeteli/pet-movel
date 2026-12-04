-- 0079 · NF do mês por prestador (R87, Thábata 04/12)
-- Todo mês a Thábata informa a cada prestador o valor da nota fiscal a emitir.
-- nf_do_mes(mes), só o Carlos. Mês do pagamento (regime de caixa): soma as semanas PAGAS cujo sábado cai no mês
-- (a semana de 30/11 a 05/12 entra em dezembro), com os valores congelados no pagamento (o que foi pago).
-- - semana: diárias + horas; comissoes: todas (semanais e o G do mês); vales ficam fora (são adiantamento).
-- - extra: entra no total da NF (é pagamento pelo serviço).
-- - acertos: ajuste do Carlos + correções de semanas já pagas (sem o saldo negativo levado da R58, que vem de vale);
--   mostrados, mas fora do total.
-- - total = semana + comissoes + extra.
-- - semanas: as semanas do mês (sábado no mês) e quantas pessoas já foram pagas em cada uma.
-- PROVISÓRIA (D-121): extra dentro e acertos fora do total; ver docs/decisoes-pendentes.md.

create function public.nf_do_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  return (
    with pagas as (
      select sp.prestador_id, sp.semana, sp.congelado c
      from public.semana_pagamento sp
      where sp.empresa_id = v_empresa and sp.pago_em is not null
        and sp.semana + 5 >= v_ini and sp.semana + 5 < v_fim
    ),
    valores as (
      select g.prestador_id, g.semana,
             coalesce((c ->> 'valor_diarias')::numeric, 0) + coalesce((c ->> 'valor_horas')::numeric, 0) as semana_valor,
             coalesce((c ->> 'comissoes')::numeric, 0) + coalesce((c ->> 'comissoes_g')::numeric, 0) as comissoes,
             coalesce((c ->> 'extra')::numeric, 0) as extra,
             coalesce((c ->> 'ajuste')::numeric, 0)
               + coalesce((select sum((e ->> 'valor')::numeric - coalesce((e ->> 'saldo')::numeric, 0))
                           from jsonb_array_elements(coalesce(c -> 'ajuste_semanas', '[]'::jsonb)) e), 0) as acertos
      from pagas g
    ),
    pessoas as (
      select v.prestador_id, p.nome, p.funcao, p.forma_pagamento,
             sum(v.semana_valor) as semana, sum(v.comissoes) as comissoes, sum(v.extra) as extra,
             sum(v.acertos) as acertos, array_agg(v.semana order by v.semana) as semanas
      from valores v join public.prestador p on p.id = v.prestador_id and p.empresa_id = v_empresa
      group by v.prestador_id, p.nome, p.funcao, p.forma_pagamento
    ),
    semanas as (   -- segundas-feiras cujo sábado cai no mês
      select s::date as semana,
             (select count(*) from pagas g where g.semana = s::date) as pagas
      from generate_series(v_ini - 5, v_fim - 6, interval '1 day') s
      where extract(isodow from s) = 1
    )
    select jsonb_build_object(
      'mes', v_ini,
      'semanas', coalesce((select jsonb_agg(jsonb_build_object('semana', s.semana, 'pagas', s.pagas) order by s.semana) from semanas s), '[]'::jsonb),
      'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
          'prestador_id', x.prestador_id, 'nome', x.nome, 'funcao', x.funcao, 'forma_pagamento', x.forma_pagamento,
          'semana', x.semana, 'comissoes', x.comissoes, 'extra', x.extra, 'acertos', x.acertos,
          'total', x.semana + x.comissoes + x.extra, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;

revoke execute on function public.nf_do_mes(date) from public, anon;
grant execute on function public.nf_do_mes(date) to authenticated;
