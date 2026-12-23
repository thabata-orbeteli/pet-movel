-- U119: o que o Carlos já respondeu à van sai de "Para fazer hoje" no Painel.
-- Igual à de 20261219100000, mais a condição alerta_respondido_em is null.
create or replace function public.pendencias_painel(p_hoje date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_desde   date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  -- dias que passaram: desde os dados reais (no máximo 60 dias para trás)
  select greatest(coalesce(e.dados_reais_desde, v_hoje - 60), v_hoje - 60) into v_desde
  from public.empresa e where e.id = v_empresa;
  v_desde := coalesce(v_desde, v_hoje - 60);

  return jsonb_build_object(
    'hoje', v_hoje,
    'dias_passados', (
      select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'sem_finalizar', d.sf, 'sem_preco', d.sp) order by d.data), '[]'::jsonb)
      from (
        select x.data, sum(x.sf)::int as sf, sum(x.sp)::int as sp
        from (
          select a.data, 1 as sf, 0 as sp
          from public.atendimento a
          where a.empresa_id = v_empresa and a.data >= v_desde and a.data < v_hoje
            and a.situacao in ('agendado', 'em_andamento')
          union all
          select a.data, 0, 1
          from public.atendimento a
          join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
          left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
          where a.empresa_id = v_empresa and a.data >= v_desde and a.data < v_hoje
            and a.situacao = 'finalizado' and v.valor is null
        ) x
        group by x.data
      ) d),
    'dias_sem_trabalho', (
      select coalesce(jsonb_agg(jsonb_build_object('data', d.data, 'motivo', d.motivo, 'atendimentos', d.n) order by d.data), '[]'::jsonb)
      from (
        select a.data, priv.dia_sem_trabalho(v_empresa, a.data) as motivo, count(*)::int as n
        from public.atendimento a
        where a.empresa_id = v_empresa and a.data >= v_hoje and a.data < v_hoje + 60
          and a.situacao <> 'cancelado'
        group by a.data
      ) d
      where d.motivo is not null),
    'avisar_hoje', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', a.id, 'van', vn.nome, 'cliente', c.nome, 'motivo', a.alerta_motivo, 'hora', a.alerta_em)
             order by a.alerta_em desc), '[]'::jsonb)
      from public.atendimento a
      join public.van vn on vn.id = a.van_id
      join public.cliente c on c.id = a.cliente_id
      where a.empresa_id = v_empresa and a.data = v_hoje and a.alerta_em is not null and a.alerta_respondido_em is null and a.situacao <> 'cancelado'),
    'pedidos_encaixe', (
      select count(*)::int from public.pedido_encaixe p where p.empresa_id = v_empresa and p.situacao = 'aberto')
  );
end $$;
revoke execute on function public.pendencias_painel(date) from public, anon;
grant execute on function public.pendencias_painel(date) to authenticated;
