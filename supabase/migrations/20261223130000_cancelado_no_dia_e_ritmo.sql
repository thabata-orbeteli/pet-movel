-- Cancelado e ritmo dos clientes (Thábata 23/12)
--   1. Cancelado = imprevisto: só o que saiu da agenda no próprio dia (ou depois). O que o Carlos tira em qualquer
--      dia anterior é ele montando a agenda, e não conta. Quem marca é o banco, na hora em que a situação muda.
--   2. relatorio_clientes_ritmo: quem está vindo menos ou mais que o próprio costume.

-- nulo = não está cancelado; true = saiu no dia ou depois; false = saiu antes do dia
alter table public.atendimento add column cancelado_no_dia boolean;

create function priv.marcar_cancelado_no_dia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.situacao <> 'cancelado' then
    new.cancelado_no_dia := null;
  elsif tg_op = 'INSERT' or old.situacao <> 'cancelado' then
    new.cancelado_no_dia := priv.hoje() >= new.data;
  else
    new.cancelado_no_dia := old.cancelado_no_dia;
  end if;
  return new;
end $$;
revoke execute on function priv.marcar_cancelado_no_dia() from public;

-- Correção do histórico: fora de um toque da van, app.toque_van pode nunca ter sido definida na conexão (nula), e aí
-- "situação" e as horas mudadas pelo Carlos ficavam sem registro. Só muda o coalesce.
create or replace function priv.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old   jsonb;
  v_new   jsonb;
  v_row   jsonb;
  v_emp   uuid;
  v_toque boolean;
  k       text;
begin
  if tg_table_name = 'atendimento_evento' then
    return coalesce(new, old);
  end if;

  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row := coalesce(v_new, v_old);
  v_emp := coalesce(v_row ->> 'empresa_id',
                    case when tg_table_name = 'empresa' then v_row ->> 'id' end)::uuid;
  v_toque := tg_table_name = 'atendimento' and coalesce(current_setting('app.toque_van', true), '') = 'sim';

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k not in ('updated_at') and (v_old -> k) is distinct from (v_new -> k)
         and not (v_toque and k in ('situacao', 'hora_a_caminho', 'hora_no_local', 'hora_iniciado',
                                    'hora_finalizado', 'hora_entregue', 'alerta_motivo', 'alerta_em',
                                    'conflito_conferir')) then
        insert into public.log_alteracao
          (empresa_id, tabela, registro_id, operacao, campo, valor_antigo, valor_novo, usuario_id)
        values
          (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, k, v_old -> k, v_new -> k, priv.autor());
      end if;
    end loop;
  else
    insert into public.log_alteracao
      (empresa_id, tabela, registro_id, operacao, valor_antigo, valor_novo, usuario_id)
    values
      (v_emp, tg_table_name, (v_row ->> 'id')::uuid, tg_op, v_old, v_new, priv.autor());
  end if;

  return coalesce(new, old);
end $$;

-- Os que já estão cancelados: a hora sai do registro de alterações. Como a situação nem sempre foi registrada (acima),
-- vale a última mudança do atendimento, menos quando ela foi outra coisa (ex.: só a ordem na lista): aí, o registro do
-- motivo ou do "alterado à mão", que mudam junto com o cancelamento.
-- Gatilhos desligados só aqui: é uma marca nova, não uma alteração do atendimento (nem da fatura, nem do histórico).
create function priv.quando_cancelou(p_atendimento uuid, p_ultima timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  with l as (
    select x.campo, x.valor_novo, x.quando from public.log_alteracao x
    where x.tabela = 'atendimento' and x.registro_id = p_atendimento and x.operacao = 'UPDATE'
  ), junto as (
    select max(l.quando) as quando from l where l.campo in ('motivo_cancelamento', 'alterado_manualmente')
  )
  select coalesce(
    (select max(l.quando) from l where l.campo = 'situacao' and l.valor_novo = '"cancelado"'::jsonb),
    case when exists (select 1 from l where l.quando = p_ultima) then (select quando from junto) end,
    p_ultima)
$$;
revoke execute on function priv.quando_cancelou(uuid, timestamptz) from public;

alter table public.atendimento disable trigger user;
update public.atendimento a
set cancelado_no_dia = (priv.quando_cancelou(a.id, a.updated_at) at time zone 'America/Sao_Paulo')::date >= a.data
where a.situacao = 'cancelado';
alter table public.atendimento enable trigger user;

create trigger trg_atendimento_cancelado_no_dia before insert or update on public.atendimento
  for each row execute function priv.marcar_cancelado_no_dia();

-- Métricas de clientes: "cancelados" segue a mesma regra (e "Adiantado para" mudou de dia, não cancelou)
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
      where a.empresa_id = v_empresa and a.situacao = 'cancelado' and a.cancelado_no_dia
        and coalesce(a.motivo_cancelamento, '') not like 'Adiantado para %'
        and a.data >= v_ini and a.data < v_fim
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

-- Vindo menos / vindo mais que o próprio costume.
--   vezes   = dias diferentes com atendimento finalizado no mês; no mês atual, soma o que já está marcado até o fim dele;
--   costume = média de vezes nos 3 meses anteriores, só meses completos no app (a partir de dados_reais_desde) e desde
--             que o cliente começou (o mês de estreia só vale se ele veio até o dia 15). Pede 2 meses: com 1 é chute;
--   menos   = pelo menos 1 vez a menos e 25% abaixo; mais = pelo menos 1 a mais e 60% acima. As réguas deixam de fora a
--             diferença normal do calendário (mês com 5 segundas, quinzenal que cai 3 vezes no mês);
--   no mês atual, cliente sem agenda fixa só entra em "menos" depois que o mês termina: ele ainda pode marcar.
create function public.relatorio_clientes_ritmo(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := priv.hoje();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_base    date;   -- primeiro mês com histórico
  v_pronto  date;   -- primeiro mês que já dá para comparar
  v_atual   boolean;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_atual := v_hoje >= v_ini and v_hoje < v_fim;

  select date_trunc('month', greatest(min(a.data), (select e.dados_reais_desde from public.empresa e where e.id = v_empresa)))::date
    into v_base
  from public.atendimento a
  where a.empresa_id = v_empresa and a.situacao = 'finalizado';
  v_pronto := (v_base + interval '2 months')::date;

  if v_pronto is null or v_ini < v_pronto or v_ini > v_hoje then
    return jsonb_build_object('mes', v_ini, 'atual', v_atual, 'pronto_em', v_pronto, 'menos', '[]'::jsonb, 'mais', '[]'::jsonb);
  end if;

  return (
    with visitas as (   -- um dia por cliente
      select distinct a.cliente_id, a.data, date_trunc('month', a.data)::date as mes
      from public.atendimento a
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_base and a.data < v_fim
    ),
    estreia as (
      select v.cliente_id, min(v.data) as primeira from visitas v group by v.cliente_id
    ),
    meses as (
      select m::date as mes
      from generate_series(greatest(v_base, (v_ini - interval '3 months')::date)::timestamp, (v_ini - interval '1 month')::timestamp, interval '1 month') m
    ),
    costume as (
      select e.cliente_id, avg((select count(*) from visitas v where v.cliente_id = e.cliente_id and v.mes = m.mes)) as media
      from estreia e
      join meses m on m.mes > date_trunc('month', e.primeira)::date
                   or (m.mes = date_trunc('month', e.primeira)::date and extract(day from e.primeira) <= 15)
      group by e.cliente_id
      having count(*) >= 2
    ),
    agora as (
      select x.cliente_id, count(distinct x.data)::int as n
      from (select v.cliente_id, v.data from visitas v where v.mes = v_ini
            union
            select a.cliente_id, a.data from public.atendimento a
            where v_atual and a.empresa_id = v_empresa and a.situacao in ('agendado', 'em_andamento')
              and a.data >= v_hoje and a.data < v_fim) x
      group by x.cliente_id
    ),
    comparado as (
      select c.id, c.nome, coalesce(g.n, 0) as n, round(k.media, 1) as media, coalesce(g.n, 0) - k.media as dif,
             exists (select 1 from public.recorrencia r
                     where r.cliente_id = c.id and r.vigencia_inicio < v_fim
                       and (r.vigencia_fim is null or r.vigencia_fim > greatest(v_hoje, v_ini))) as fixo
      from costume k
      join public.cliente c on c.id = k.cliente_id and c.ativo
      left join agora g on g.cliente_id = k.cliente_id
    )
    select jsonb_build_object(
      'mes', v_ini, 'atual', v_atual, 'pronto_em', v_pronto,
      'menos', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', x.id, 'nome', x.nome, 'n', x.n, 'media', x.media)
                                          order by x.dif, x.nome)
                         from comparado x
                         where x.dif <= -1 and x.dif <= -0.25 * (x.n - x.dif) and (x.fixo or not v_atual)), '[]'::jsonb),
      'mais', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', x.id, 'nome', x.nome, 'n', x.n, 'media', x.media)
                                         order by x.dif desc, x.nome)
                        from comparado x
                        where x.dif >= 1 and x.dif >= 0.6 * (x.n - x.dif)), '[]'::jsonb)
    )
  );
end $$;
revoke execute on function public.relatorio_clientes_ritmo(date) from public, anon;
grant execute on function public.relatorio_clientes_ritmo(date) to authenticated;
