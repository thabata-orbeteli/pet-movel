-- 0075 · Relatórios: clientes (T75, etapa 5)
-- Requisito Relatórios: "Clientes: novos; os que pararam (60 dias sem atendimento finalizado, contados do último;
-- cliente com agenda fixa ativa não conta); semanais, quinzenais, mensais e avulsos; condomínios com mais clientes;
-- maiores faturas; clientes que mais fazem esperar, para entregar (do 'No local' ao 'Iniciado') e para buscar (do
-- 'Finalizado' ao 'Entregue')."
-- relatorio_clientes(mes), só o Carlos. Só id e nome do cliente (sem telefone nem endereço). Data de referência =
-- último dia do mês (ou hoje, se o mês ainda não terminou).
-- - novos: primeiro atendimento finalizado da vida do cliente cai no mês.
-- - pararam: cliente ativo cujo último finalizado foi há mais de 60 dias da referência, sem posição-padrão vigente
--   na referência e sem atendimento agendado depois dela.
-- - frequencias: clientes atendidos no mês pela posição-padrão vigente na referência (semanal, quinzenal, mensal);
--   sem posição = avulso. Com mais de uma posição, vale a mais frequente; duas quinzenais (A+C e B+D) = semanal.
-- - condominios: os 10 com mais clientes atendidos no mês.
-- - maiores_faturas: as 10 maiores faturas do mês (total).
-- - esperas: os 10 que mais fazem esperar para entregar (média de "No local" → "Iniciado") e para buscar
--   ("Finalizado" → "Entregue"), em minutos, só nos atendimentos do mês com os dois toques; n = em quantos.
--   O "No local" é da parada: o segundo cliente do condomínio espera também o atendimento do primeiro.
-- PROVISÓRIA (D-108): ver docs/decisoes-pendentes.md.

create function public.relatorio_clientes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_ref     date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_ref := least(v_fim - 1, priv.hoje());

  return (
    with fin as (
      select a.* from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
    ),
    atendidos as (select distinct cliente_id from fin),
    primeiro as (
      select a.cliente_id, min(a.data) as primeiro, max(a.data) filter (where a.data <= v_ref) as ultimo
      from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado'
      group by a.cliente_id
    ),
    vigente as (
      select r.cliente_id,
             case when bool_or(r.frequencia = 'semanal') or count(*) filter (where r.frequencia = 'quinzenal') >= 2 then 'semanal'
                  when bool_or(r.frequencia = 'quinzenal') then 'quinzenal'
                  else 'mensal' end as frequencia
      from public.recorrencia r
      where r.empresa_id = v_empresa and r.vigencia_inicio <= v_ref and (r.vigencia_fim is null or r.vigencia_fim > v_ref)
      group by r.cliente_id
    ),
    esp as (
      select f.cliente_id,
             avg(extract(epoch from f.hora_iniciado - f.hora_no_local) / 60)
               filter (where f.hora_no_local is not null and f.hora_iniciado is not null) as entregar,
             count(*) filter (where f.hora_no_local is not null and f.hora_iniciado is not null)::int as n_entregar,
             avg(extract(epoch from f.hora_entregue - f.hora_finalizado) / 60)
               filter (where f.hora_entregue is not null) as buscar,
             count(*) filter (where f.hora_entregue is not null)::int as n_buscar
      from fin f group by f.cliente_id
    )
    select jsonb_build_object(
      'mes', v_ini, 'referencia', v_ref,
      'novos', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', c.id, 'nome', c.nome, 'primeiro', p.primeiro)
                                          order by p.primeiro, c.nome)
                         from primeiro p join public.cliente c on c.id = p.cliente_id
                         where c.empresa_id = v_empresa and p.primeiro >= v_ini and p.primeiro < v_fim), '[]'::jsonb),
      'pararam', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', c.id, 'nome', c.nome, 'ultimo', p.ultimo,
                                                               'dias', v_ref - p.ultimo) order by p.ultimo desc, c.nome)
                           from primeiro p join public.cliente c on c.id = p.cliente_id
                           where c.empresa_id = v_empresa and c.ativo and p.ultimo < v_ref - 60
                             and not exists (select 1 from vigente vg where vg.cliente_id = c.id)
                             and not exists (select 1 from public.atendimento a where a.cliente_id = c.id
                                             and a.situacao = 'agendado' and a.data > v_ref)), '[]'::jsonb),
      'frequencias', (select jsonb_build_object(
                         'semanal', count(*) filter (where vg.frequencia = 'semanal'),
                         'quinzenal', count(*) filter (where vg.frequencia = 'quinzenal'),
                         'mensal', count(*) filter (where vg.frequencia = 'mensal'),
                         'avulso', count(*) filter (where vg.frequencia is null))
                       from atendidos t left join vigente vg on vg.cliente_id = t.cliente_id),
      'condominios', coalesce((select jsonb_agg(x order by (x ->> 'clientes')::int desc, x ->> 'nome') from (
                                 select jsonb_build_object('condominio_id', cd.id, 'nome', cd.nome, 'clientes', count(*)) as x
                                 from atendidos t join public.cliente c on c.id = t.cliente_id
                                 join public.condominio cd on cd.id = c.condominio_id
                                 group by cd.id, cd.nome order by count(*) desc, cd.nome limit 10) z), '[]'::jsonb),
      'maiores_faturas', coalesce((select jsonb_agg(x order by (x ->> 'total')::numeric desc, x ->> 'nome') from (
                                     select jsonb_build_object('fatura_id', f.id, 'cliente_id', c.id, 'nome', c.nome, 'total', f.total) as x
                                     from public.fatura f join public.cliente c on c.id = f.cliente_id
                                     where f.empresa_id = v_empresa and f.mes = v_ini and f.total > 0
                                     order by f.total desc, c.nome limit 10) z), '[]'::jsonb),
      'esperam_entregar', coalesce((select jsonb_agg(x order by (x ->> 'minutos')::numeric desc, x ->> 'nome') from (
                                      select jsonb_build_object('cliente_id', c.id, 'nome', c.nome,
                                                                'minutos', round(e.entregar, 0), 'n', e.n_entregar) as x
                                      from esp e join public.cliente c on c.id = e.cliente_id
                                      where e.n_entregar > 0 order by e.entregar desc, c.nome limit 10) z), '[]'::jsonb),
      'esperam_buscar', coalesce((select jsonb_agg(x order by (x ->> 'minutos')::numeric desc, x ->> 'nome') from (
                                    select jsonb_build_object('cliente_id', c.id, 'nome', c.nome,
                                                              'minutos', round(e.buscar, 0), 'n', e.n_buscar) as x
                                    from esp e join public.cliente c on c.id = e.cliente_id
                                    where e.n_buscar > 0 order by e.buscar desc, c.nome limit 10) z), '[]'::jsonb)
    )
  );
end $$;

revoke execute on function public.relatorio_clientes(date) from public, anon;
grant execute on function public.relatorio_clientes(date) to authenticated;
