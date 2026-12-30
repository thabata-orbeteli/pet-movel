-- Relatórios › Atendimentos › Números do mês (Thábata 30/12): sai o quadro "Atendimentos", entra "Total de serviços".
-- Mesmo corpo da 0074, só com o campo novo "servicos": serviços feitos nos atendimentos finalizados do mês, um por pet,
-- serviço e atendimento; o "não feito" fica fora. É a soma de "Serviços mais feitos" (relatorio_procedimentos).
create or replace function priv.numeros_mes(p_empresa uuid, p_mes date) returns jsonb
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
  serv as (
    select count(*)::int as n from (
      select distinct i.atendimento_id, i.pet_id, i.servico_id
      from fin join public.atendimento_item i on i.atendimento_id = fin.id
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
    'pets_atendidos', pets.n, 'servicos', serv.n, 'clientes_ativos', cli.n,
    'media_por_cliente', case when cli.n > 0 then round(fat.v / cli.n, 2) end,
    'em_aberto', aberto.v)
  from m, fat, vis, pets, serv, cli, aberto
$$;
