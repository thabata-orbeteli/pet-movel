-- 130001 · Painel do negócio (Thábata 16/12, item 10): o que só existia espalhado e que os relatórios não mostram.
-- O resto do painel (faturamento, despesas, prestadores, meta, contas) vem das funções que os Relatórios já usam.
--   hoje    = atendimentos de hoje por situação e por van (acompanhamento em tempo real);
--   regioes = bairros mais atendidos no mês (endereço do dia, senão o do condomínio, senão o do cliente),
--             contando atendimentos não cancelados e pets; "Sem bairro" quando o cadastro não tem;
--   semana  = atendimentos e pets por dia da semana no mês (qual dia é mais cheio).
-- Só o administrador.

create function public.painel_negocio(p_mes date) returns jsonb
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
  return jsonb_build_object(
    'mes', v_ini,
    'hoje', (
      select jsonb_build_object(
        'data', v_hoje,
        'agendados', count(*) filter (where a.situacao = 'agendado'),
        'em_andamento', count(*) filter (where a.situacao = 'em_andamento'),
        'finalizados', count(*) filter (where a.situacao = 'finalizado'),
        'cancelados', count(*) filter (where a.situacao = 'cancelado'),
        'vans', coalesce((
          select jsonb_agg(jsonb_build_object('van', x.nome, 'total', x.total, 'finalizados', x.fin) order by x.nome)
          from (select v.nome, count(*) as total, count(*) filter (where b.situacao = 'finalizado') as fin
                from public.atendimento b join public.van v on v.id = b.van_id
                where b.empresa_id = v_empresa and b.data = v_hoje and b.situacao <> 'cancelado'
                group by v.nome) x), '[]'::jsonb))
      from public.atendimento a
      where a.empresa_id = v_empresa and a.data = v_hoje),
    'regioes', coalesce((
      select jsonb_agg(jsonb_build_object('bairro', r.bairro, 'atendimentos', r.n, 'pets', r.pets)
                       order by r.n desc, r.bairro)
      from (
        select coalesce(nullif(btrim(coalesce(ec.bairro, eco.bairro, co.bairro, c.bairro)), ''), 'Sem bairro') as bairro,
               count(distinct a.id) as n,
               count(distinct (a.id, i.pet_id)) filter (where i.pet_id is not null) as pets
        from public.atendimento a
        join public.cliente c on c.id = a.cliente_id
        left join public.condominio co on co.id = c.condominio_id
        left join public.endereco_cliente ec on ec.id = a.endereco_id
        left join public.condominio eco on eco.id = ec.condominio_id
        left join public.atendimento_item i on i.atendimento_id = a.id
        where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao <> 'cancelado'
        group by 1
        order by 2 desc, 1
        limit 10) r), '[]'::jsonb),
    'semana', coalesce((
      select jsonb_agg(jsonb_build_object('dia_semana', s.d, 'atendimentos', s.n, 'pets', s.pets) order by s.d)
      from (
        select extract(isodow from a.data)::int as d, count(distinct a.id) as n,
               count(distinct (a.id, i.pet_id)) filter (where i.pet_id is not null) as pets
        from public.atendimento a
        left join public.atendimento_item i on i.atendimento_id = a.id
        where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao <> 'cancelado'
        group by 1) s), '[]'::jsonb));
end $$;

revoke execute on function public.painel_negocio(date) from public, anon;
grant execute on function public.painel_negocio(date) to authenticated;
