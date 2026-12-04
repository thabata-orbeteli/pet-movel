-- 0074 · Relatórios: números do mês e procedimentos (T74, etapa 5)
-- Requisito Relatórios: "Números gerais do mês: faturamento, visitas, pets atendidos, clientes ativos, média por
-- cliente e valor em aberto, comparados com o mês anterior"; "Procedimentos mais feitos: por pet, com detalhe por
-- porte e por van"; "Contagem: visita = parada; atendimento = cliente atendido; pets contados à parte".
-- Só o Carlos (admin). Conta só atendimentos finalizados do mês (pela data); serviço desmarcado (feito = false)
-- fica fora; cancelado fica fora.
-- - relatorio_geral(mes) → {mes, atual: {...}, anterior: {...}}, cada um com:
--     faturamento        = soma de priv.faturamento_van (o mesmo número do resultado e das faturas);
--     visitas            = paradas com ao menos um finalizado (priv.visitas_van);
--     atendimentos       = atendimentos finalizados (cliente atendido);
--     pets_atendidos     = pets atendidos somados por atendimento (o mesmo pet em 4 dias conta 4);
--     clientes_ativos    = clientes com ao menos um finalizado no mês;
--     media_por_cliente  = faturamento ÷ clientes ativos (nulo sem cliente);
--     em_aberto          = o "a cobrar" das faturas do mês pela dívida acumulada (regra da R49, priv.em_aberto_fatura),
--                          calculado hoje (inclui meses anteriores ainda devidos); nulo se o mês ainda não tem faturas.
-- - relatorio_procedimentos(mes) → lista por serviço, do mais feito: {servico_id, servico, quantidade (um por pet e
--   atendimento), por_porte {P, M, G}, por_van [{van_id, van, quantidade}]}. O porte é o do cadastro de hoje.
-- PROVISÓRIA (D-107): ver docs/decisoes-pendentes.md.

-- em_aberto_fatura filtra a fatura por cliente
create index if not exists fatura_cliente_mes_idx on public.fatura (cliente_id, mes);

create function priv.numeros_mes(p_empresa uuid, p_mes date) returns jsonb
language sql stable set search_path = '' as $$
  with m as (select date_trunc('month', p_mes)::date as ini, (date_trunc('month', p_mes) + interval '1 month')::date as fim),
  fat as (select coalesce(sum(valor), 0) as v from priv.faturamento_van(p_empresa, p_mes)),
  vis as (select coalesce(sum(visitas), 0)::int as visitas, coalesce(sum(atendimentos), 0)::int as atendimentos
          from priv.visitas_van(p_empresa, p_mes)),
  fin as (
    select a.id, a.cliente_id from m, public.atendimento a
    where a.empresa_id = p_empresa and a.situacao = 'finalizado' and a.data >= m.ini and a.data < m.fim
  ),
  pets as (
    select count(*)::int as n from (
      select distinct i.atendimento_id, i.pet_id from fin join public.atendimento_item i on i.atendimento_id = fin.id
      where i.feito is distinct from false) x
  ),
  cli as (select count(distinct cliente_id)::int as n from fin),
  aberto as (
    -- mês sem faturas geradas: nulo (a tela mostra "—"), não 0
    select sum(greatest(priv.em_aberto_fatura(f.id), 0)) as v
    from m, public.fatura f where f.empresa_id = p_empresa and f.mes = m.ini
  )
  select jsonb_build_object(
    'mes', m.ini, 'faturamento', fat.v, 'visitas', vis.visitas, 'atendimentos', vis.atendimentos,
    'pets_atendidos', pets.n, 'clientes_ativos', cli.n,
    'media_por_cliente', case when cli.n > 0 then round(fat.v / cli.n, 2) end,
    'em_aberto', aberto.v)
  from m, fat, vis, pets, cli, aberto
$$;

create function public.relatorio_geral(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'mes', date_trunc('month', p_mes)::date,
    'atual', priv.numeros_mes(v_empresa, p_mes),
    'anterior', priv.numeros_mes(v_empresa, (date_trunc('month', p_mes) - interval '1 month')::date));
end $$;

create function public.relatorio_procedimentos(p_mes date) returns jsonb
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
  return coalesce((
    with feitos as (
      select distinct i.atendimento_id, i.pet_id, i.servico_id, a.van_id, pe.porte
      from public.atendimento a
      join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
      join public.pet pe on pe.id = i.pet_id
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
    ),
    por_van as (
      select f.servico_id, jsonb_agg(jsonb_build_object('van_id', f.van_id, 'van', vn.nome, 'quantidade', f.n)
                                     order by f.n desc, vn.nome) as lista
      from (select servico_id, van_id, count(*)::int as n from feitos group by servico_id, van_id) f
      join public.van vn on vn.id = f.van_id
      group by f.servico_id
    ),
    s as (
      select f.servico_id, count(*)::int as n,
             count(*) filter (where f.porte = 'P')::int as p,
             count(*) filter (where f.porte = 'M')::int as m,
             count(*) filter (where f.porte = 'G')::int as g
      from feitos f group by f.servico_id
    )
    select jsonb_agg(jsonb_build_object(
             'servico_id', s.servico_id, 'servico', sv.nome, 'quantidade', s.n,
             'por_porte', jsonb_build_object('P', s.p, 'M', s.m, 'G', s.g),
             'por_van', pv.lista) order by s.n desc, sv.nome)
    from s join public.servico sv on sv.id = s.servico_id join por_van pv on pv.servico_id = s.servico_id
  ), '[]'::jsonb);
end $$;

revoke execute on function priv.numeros_mes(uuid, date) from public, anon, authenticated;
revoke execute on function public.relatorio_geral(date), public.relatorio_procedimentos(date) from public, anon;
grant execute on function public.relatorio_geral(date), public.relatorio_procedimentos(date) to authenticated;
