-- Dias sem trabalho, aviso de comissão e pendências do Painel (Thábata 19/12, PDF "Melhorias Claude").
--
-- 1. Dia sem trabalho = dia da semana desmarcado em Cadastros › Empresa › "Dias de trabalho" ou dia da empresa
--    "Sem expediente" (feriado com abrangência 'empresa' e sem meio expediente). Feriado nacional/estadual
--    continua só sem meta e com aviso na Agenda (o Carlos decide se trabalha), como antes.
--    - priv.dia_sem_trabalho(empresa, dia): o motivo (nome do dia da semana ou da folga), nulo se é dia de trabalho.
--    - priv.fracao_util passa a usar os dias de trabalho da empresa no lugar do domingo fixo: dia sem trabalho
--      não tem meta (meta, dias úteis, previsão e dias perdidos dos indicadores usam essa função).
--    - Agenda: não dá para marcar nem mudar atendimento para dia sem trabalho (gatilho na tabela, vale para todas
--      as telas). A agenda fixa continua projetando nesses dias, para o Carlos ver quem precisa mudar de dia
--      (aparece nas pendências do Painel); cancelar ou mudar de dia continua livre.
-- 2. Avisos de comissão "comissoes_refeitas" e "comissao_sem_liberacao" deixam de ser criados: quem tem cada
--    comissão já está no cadastro do prestador. "comissao_conferir" (comissão definida à mão que ficou sem
--    serviço) continua. Os avisos já criados não são apagados; a tela deixa de mostrá-los.
-- 3. public.pendencias_painel(): o que o Carlos precisa resolver, para o Painel do negócio.

-- ---------------------------------------------------------------- 1. dias sem trabalho
create function priv.dia_sem_trabalho(p_empresa uuid, p_dia date) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select f.nome from public.feriado f
      where f.empresa_id = p_empresa and f.data = p_dia and f.abrangencia = 'empresa' and not f.meio_expediente
      order by f.nome limit 1),
    case when not (extract(isodow from p_dia)::smallint = any (
                     coalesce((select e.dias_trabalho from public.empresa e where e.id = p_empresa), '{1,2,3,4,5,6}'::smallint[])))
         then (array['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'])
                [extract(isodow from p_dia)::int] end)
$$;
revoke execute on function priv.dia_sem_trabalho(uuid, date) from public, anon, authenticated;

-- Fração útil do dia: fora dos dias de trabalho da empresa 0; senão o menor entre os cadastros do dia (sem cadastro = 1)
create or replace function priv.fracao_util(p_empresa uuid, p_dia date) returns numeric
language sql stable set search_path = '' as $$
  select case when not (extract(isodow from p_dia)::smallint = any (
                          coalesce((select e.dias_trabalho from public.empresa e where e.id = p_empresa), '{1,2,3,4,5,6}'::smallint[])))
              then 0
              else coalesce((select min(case when f.abrangencia = 'municipal' then 1
                                             when f.abrangencia = 'empresa' and f.meio_expediente then 0.5
                                             else 0 end)
                             from public.feriado f where f.empresa_id = p_empresa and f.data = p_dia), 1) end
$$;
revoke execute on function priv.fracao_util(uuid, date) from public, anon, authenticated;

create function priv.bloquear_dia_sem_trabalho() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text;
begin
  -- a agenda fixa projeta mesmo assim (o Carlos vê nas pendências e muda de dia); cancelado não trabalha
  if tg_op = 'INSERT' and new.origem = 'projetado' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.data is not distinct from old.data then
    return new;
  end if;
  if new.situacao = 'cancelado' then
    return new;
  end if;
  v_motivo := priv.dia_sem_trabalho(new.empresa_id, new.data);
  if v_motivo is not null then
    raise exception 'A empresa não trabalha em % (%). Escolha outro dia.', to_char(new.data, 'DD/MM'), v_motivo
      using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.bloquear_dia_sem_trabalho() from public, anon, authenticated;

create trigger atendimento_dia_sem_trabalho before insert or update of data on public.atendimento
  for each row execute function priv.bloquear_dia_sem_trabalho();

-- ---------------------------------------------------------------- 2. sem aviso de comissão
create function priv.sem_aviso_comissao() returns trigger
language plpgsql set search_path = '' as $$
begin
  return null;   -- não grava
end $$;
revoke execute on function priv.sem_aviso_comissao() from public, anon, authenticated;

create trigger aviso_sem_comissao before insert on public.aviso
  for each row when (new.tipo in ('comissoes_refeitas', 'comissao_sem_liberacao'))
  execute function priv.sem_aviso_comissao();

-- ---------------------------------------------------------------- 3. pendências do Painel
create function public.pendencias_painel(p_hoje date default null) returns jsonb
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
      where a.empresa_id = v_empresa and a.data = v_hoje and a.alerta_em is not null and a.situacao <> 'cancelado'),
    'pedidos_encaixe', (
      select count(*)::int from public.pedido_encaixe p where p.empresa_id = v_empresa and p.situacao = 'aberto')
  );
end $$;
revoke execute on function public.pendencias_painel(date) from public, anon;
grant execute on function public.pendencias_painel(date) to authenticated;
