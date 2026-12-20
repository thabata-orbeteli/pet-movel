-- Relatórios › Mês › Clientes: mais três listas (Thábata 20/12; quantidade e, ao abrir, os nomes):
--   atendidos  = clientes com ao menos um atendimento finalizado no mês, com quantos atendimentos cada um;
--   voltaram   = atendidos no mês cujo atendimento anterior (antes do primeiro do mês) foi há mais de 90 dias
--                (a mesma régua de "Pararam"), com quantos dias ficaram sem vir;
--   cancelados = clientes com atendimento cancelado no mês (inclui "não atendido"), com quantas vezes e os motivos.
-- O ticket médio por cliente já está em "Números do mês" (Média por cliente = faturamento ÷ clientes ativos).

create or replace function public.relatorio_clientes_metricas(p_mes date) returns jsonb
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
    with fin as (
      select a.cliente_id, count(distinct a.data)::int as n, min(a.data) as primeiro
      from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
      group by a.cliente_id
    ),
    antes as (
      select f.cliente_id, f.primeiro,
             (select max(a.data) from public.atendimento a
              where a.cliente_id = f.cliente_id and a.situacao = 'finalizado' and a.data < v_ini) as anterior
      from fin f
    ),
    canc as (
      select a.cliente_id, count(*)::int as n,
             array_remove(array_agg(distinct nullif(btrim(a.motivo_cancelamento), '')), null) as motivos
      from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'cancelado' and a.data >= v_ini and a.data < v_fim
      group by a.cliente_id
    )
    select jsonb_build_object(
      'mes', v_ini,
      'atendidos', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', c.id, 'nome', c.nome, 'n', f.n)
                                              order by f.n desc, c.nome)
                             from fin f join public.cliente c on c.id = f.cliente_id), '[]'::jsonb),
      'voltaram', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', c.id, 'nome', c.nome, 'voltou', b.primeiro,
                                                                'anterior', b.anterior, 'dias', b.primeiro - b.anterior)
                                             order by b.primeiro - b.anterior desc, c.nome)
                            from antes b join public.cliente c on c.id = b.cliente_id
                            where b.anterior is not null and b.primeiro - b.anterior > 90), '[]'::jsonb),
      'cancelados', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', c.id, 'nome', c.nome, 'n', k.n,
                                                                  'motivos', to_jsonb(k.motivos))
                                               order by k.n desc, c.nome)
                              from canc k join public.cliente c on c.id = k.cliente_id), '[]'::jsonb)
    )
  );
end $$;
revoke execute on function public.relatorio_clientes_metricas(date) from public, anon;
grant execute on function public.relatorio_clientes_metricas(date) to authenticated;
