-- 0102 · Relatórios: multas × motorista (U11, Thábata 04/12)
-- relatorio_multas(mes), só o Carlos: multas das vans com a data da infração (em Brasília) no mês, com quem estava
-- na escala daquela van naquele dia.
-- - data_hora (timestamptz), van, local, descricao, valor, vencimento, pago_em.
-- - situacao: 'paga' (tem pago_em), 'vencida' (não paga e o vencimento já passou: vencimento < hoje) ou 'em_aberto'.
-- - motorista: nome(s) do motorista na escala da van no dia ("Rui" ou "Rui e Zeca"); profissional: os outros da
--   escala ("Angela e José"). Sem ninguém daquela função na escala: 'ninguém na escala'.
-- Ordem: data e hora da infração.

create function public.relatorio_multas(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_hoje    date := priv.hoje();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  return coalesce((
    with m as (
      select mu.*, (mu.data_hora at time zone 'America/Sao_Paulo')::date as dia
      from public.multa_van mu
      where mu.empresa_id = v_empresa
        and mu.data_hora >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
        and mu.data_hora <  (v_fim::timestamp at time zone 'America/Sao_Paulo')
    )
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'data_hora', m.data_hora, 'van_id', m.van_id, 'van', v.nome,
             'local', m.local, 'descricao', m.descricao, 'valor', m.valor,
             'vencimento', m.vencimento, 'pago_em', m.pago_em,
             'situacao', case when m.pago_em is not null then 'paga'
                              when m.vencimento < v_hoje then 'vencida'
                              else 'em_aberto' end,
             'motorista', coalesce(e.motorista, 'ninguém na escala'),
             'profissional', coalesce(e.profissional, 'ninguém na escala'))
           order by m.data_hora, v.nome, m.id)
    from m
    join public.van v on v.id = m.van_id
    left join lateral (
      select string_agg(distinct p.nome, ' e ') filter (where es.funcao = 'motorista') as motorista,
             string_agg(distinct p.nome, ' e ') filter (where es.funcao <> 'motorista') as profissional
      from public.escala es join public.prestador p on p.id = es.prestador_id
      where es.empresa_id = v_empresa and es.van_id = m.van_id and es.data = m.dia
    ) e on true
  ), '[]'::jsonb);
end $$;

revoke execute on function public.relatorio_multas(date) from public, anon;
grant execute on function public.relatorio_multas(date) to authenticated;
