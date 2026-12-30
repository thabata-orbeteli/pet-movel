-- "Como cada um foi pago" (Tata 30/12): semanas pagas no mês (pelo dia do pagamento) e vales, em dinheiro ou não. Dinheiro =
-- o que se disse que saiu do dinheiro retirado pelo sócio. O resto é Pix para quem emite NF; para quem não emite, falta dizer.
create function public.relatorio_forma_prestadores(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  return (
    with semanas as (
      select sp.prestador_id, pr.emite_nf, round((sp.congelado ->> 'total')::numeric, 2) as total,
             coalesce((select sum(rp.valor) from public.retirada_parte rp where rp.semana_pagamento_id = sp.id), 0) as dinheiro
      from public.semana_pagamento sp join public.prestador pr on pr.id = sp.prestador_id and not pr.sem_custo
      where sp.empresa_id = v_empresa and sp.pago_em is not null
        and (sp.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini and (sp.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
    ),
    partes as (
      select prestador_id, dinheiro, case when emite_nf then greatest(total - dinheiro, 0) else 0 end as pix,
             case when emite_nf then 0 else greatest(total - dinheiro, 0) end as falta_dizer, 0::numeric as vale_caixa, 0::numeric as vale_carlos
      from semanas
      union all
      select v.prestador_id, 0, 0, 0, case when v.origem = 'caixa' then v.valor else 0 end, case when v.origem = 'carlos' then v.valor else 0 end
      from public.vale v join public.prestador pr on pr.id = v.prestador_id and not pr.sem_custo
      where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
    )
    select coalesce(jsonb_agg(jsonb_build_object('prestador_id', t.id, 'nome', t.nome, 'dinheiro', t.dinheiro, 'pix', t.pix,
             'falta_dizer', t.falta_dizer, 'vale_caixa', t.vale_caixa, 'vale_carlos', t.vale_carlos) order by t.nome, t.id), '[]'::jsonb)
    from (select p.id, p.nome, sum(x.dinheiro) as dinheiro, sum(x.pix) as pix, sum(x.falta_dizer) as falta_dizer,
                 sum(x.vale_caixa) as vale_caixa, sum(x.vale_carlos) as vale_carlos
          from partes x join public.prestador p on p.id = x.prestador_id group by p.id, p.nome) t
    where t.dinheiro + t.pix + t.falta_dizer + t.vale_caixa + t.vale_carlos > 0
  );
end $$;
revoke execute on function public.relatorio_forma_prestadores(date) from public, anon;
grant execute on function public.relatorio_forma_prestadores(date) to authenticated;

notify pgrst, 'reload schema';
