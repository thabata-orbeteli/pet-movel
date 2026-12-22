-- U108 · Resumo das despesas do mês (Thábata 22/12, prévia aprovada): todas as saídas num lugar só, por grupo e
-- categoria, com o mês anterior. Só soma o que as telas de origem já mostram (não copia dados):
--   Prestadores    = ganho do mês dos prestadores (o mesmo do Resultado do mês; vales são adiantamento desse ganho)
--   Contas e boletos = despesas lançadas sem cartão, no mês do vencimento (como a tela Despesas), sem impostos
--   Cartão         = despesas da fatura do cartão, no mês delas
--   Caixa das vans = gastos do caixa de cada dia
--   Impostos       = categorias do grupo Impostos (DAS)
-- Retiradas dos sócios ficam fora do total (não são despesa). Reservas guardadas também ficam fora (não saem do banco).
-- Multas entram pela categoria em que forem pagas (Despesas), para não contar duas vezes.

create function priv.saidas_mes(p_empresa uuid, p_ini date, p_res jsonb) returns table (grupo text, categoria text, valor numeric)
language sql stable set search_path = '' as $$
  with base as (
    select case when cg.codigo = 'das' or cg.grupo = 'Impostos' or (cg.grupo is null and cg.nome = 'Impostos') then 'Impostos'
                when l.fatura_cartao_id is not null then 'Cartão'
                else 'Contas e boletos' end as grupo,
           coalesce(cg.rotulo, 'Sem categoria') as categoria, l.valor
    from public.lancamento_financeiro l
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = p_ini
    union all
    select 'Caixa das vans', coalesce(cg.rotulo, 'Sem categoria'), mv.valor
    from public.movimento_caixa mv
    join public.caixa_van c on c.id = mv.caixa_van_id
    left join public.categoria_gasto cg on cg.id = mv.categoria_gasto_id
    where mv.empresa_id = p_empresa and mv.tipo = 'gasto'
      and c.data >= p_ini and c.data < (p_ini + interval '1 month')::date
    union all
    select 'Prestadores', 'Diárias, horas, comissões e extras', coalesce((p_res -> 'total' ->> 'prestadores')::numeric, 0)
  )
  select b.grupo, b.categoria, sum(b.valor) from base b group by b.grupo, b.categoria
$$;
revoke all on function priv.saidas_mes(uuid, date, jsonb) from public, anon, authenticated;

create function public.resumo_despesas(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_ant     date;
  v_linhas  jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_ant := (v_ini - interval '1 month')::date;

  select coalesce(jsonb_agg(jsonb_build_object('grupo', x.grupo, 'categoria', x.categoria,
           'valor', x.valor, 'anterior', x.anterior) order by x.grupo, x.valor desc, x.categoria), '[]'::jsonb)
  into v_linhas
  from (
    select coalesce(a.grupo, b.grupo) as grupo, coalesce(a.categoria, b.categoria) as categoria,
           coalesce(a.valor, 0) as valor, coalesce(b.valor, 0) as anterior
    from priv.saidas_mes(v_empresa, v_ini, public.resultado_mes(v_ini)) a
    full join priv.saidas_mes(v_empresa, v_ant, public.resultado_mes(v_ant)) b
      on b.grupo = a.grupo and b.categoria = a.categoria
  ) x
  where x.valor <> 0 or x.anterior <> 0;

  return jsonb_build_object('mes', v_ini, 'anterior', v_ant, 'linhas', v_linhas,
    'retirada', (select rm.valor from public.retirada_mes rm where rm.empresa_id = v_empresa and rm.mes = v_ini),
    'retirada_anterior', (select rm.valor from public.retirada_mes rm where rm.empresa_id = v_empresa and rm.mes = v_ant));
end $$;
revoke execute on function public.resumo_despesas(date) from public, anon;
grant execute on function public.resumo_despesas(date) to authenticated;
