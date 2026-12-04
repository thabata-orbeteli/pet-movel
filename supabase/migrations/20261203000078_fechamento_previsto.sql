-- 0078 · Fechamento com o valor previsto das pendências (R79, achado A7 da revisão final T83)
-- Requisito Cobrança: o fechamento mostra o que ainda não foi finalizado; agora cada pendente (agendado ou em
-- andamento no mês) vem com o valor previsto pelo preço vigente na data (o mesmo de public.valor_previsto) e
-- quantos serviços estão sem preço, e o resumo traz a soma (previsto_pendentes).

-- Previsto de um atendimento pelo preço vigente na data (serviços que contam: feito ou ainda não marcado)
create function priv.previsto(p_atendimento uuid) returns table (total numeric, sem_preco int)
language sql stable set search_path = '' as $$
  select coalesce(sum(p.preco), 0)::numeric, count(*) filter (where p.preco is null)::int
  from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  cross join lateral (select public.preco_vigente(i.pet_id, i.servico_id, a.data) as preco) p
  where a.id = p_atendimento
$$;
revoke execute on function priv.previsto(uuid) from public, anon, authenticated;

create or replace function public.resumo_fechamento(p_mes date) returns jsonb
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
  return jsonb_build_object(
    'mes', v_ini,
    'fechado', priv.mes_fechado(v_empresa, v_ini),
    'fechado_em', (select m.fechado_em from public.mes_financeiro m where m.empresa_id = v_empresa and m.mes = v_ini),
    'a_cobrar', coalesce((select sum(greatest(priv.em_aberto_fatura(f.id), 0)) from public.fatura f
                          where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    'faturado', coalesce((select sum(f.total) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    'faturas', (select count(*) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini),
    'por_situacao', coalesce((select jsonb_object_agg(situacao, n) from (
                               select f.situacao, count(*) as n from public.fatura f
                               where f.empresa_id = v_empresa and f.mes = v_ini group by f.situacao) s), '{}'::jsonb),
    -- pendências calculadas na hora (as faturas só mudam quando gerar_faturas roda)
    'bloqueadas', (select count(distinct a.cliente_id) from public.atendimento a
                   where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                     and a.situacao in ('agendado', 'em_andamento')),
    'sem_preco', (select count(*) from public.atendimento a
                  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                    and a.situacao = 'finalizado' and v.valor is null),
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object(
                             'id', a.id, 'data', a.data, 'situacao', a.situacao, 'cliente', c.nome, 'van', v.nome,
                             'previsto', pv.total, 'previsto_sem_preco', pv.sem_preco)
                             order by a.data, v.nome, a.ordem)
                           from public.atendimento a
                           join public.cliente c on c.id = a.cliente_id
                           join public.van v on v.id = a.van_id
                           cross join lateral priv.previsto(a.id) pv
                           where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                             and a.situacao in ('agendado', 'em_andamento')), '[]'::jsonb),
    'previsto_pendentes', coalesce((select sum(pv.total) from public.atendimento a cross join lateral priv.previsto(a.id) pv
                                    where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                                      and a.situacao in ('agendado', 'em_andamento')), 0)
  );
end $$;
