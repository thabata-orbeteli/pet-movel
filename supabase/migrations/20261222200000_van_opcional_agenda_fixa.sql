-- U105 (Tata 22/12) · Van opcional na agenda fixa
-- A posição da agenda fixa não pede mais van (recorrencia.van_id aceita vazio; posições novas nascem sem van).
-- Na projeção, cada dia nasce na ÚLTIMA van em que o cliente foi atendido (finalizado; sem finalizado, o último
-- agendado); sem histórico, a van da posição antiga; sem nada, a van com mais vaga no dia pelo limite de pets
-- (empate: a de menos pets). Dias já projetados não mudam (mudar a posição mantém a van do dia).

alter table public.recorrencia alter column van_id drop not null;

-- Executada por projetar_agenda (security invoker, o Carlos): entra na lista do teste 030.
create or replace function priv.van_da_projecao(p_cliente uuid, p_dia date, p_van_posicao uuid) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    (select a.van_id from public.atendimento a
      where a.cliente_id = p_cliente and a.situacao = 'finalizado' order by a.data desc, a.hora_finalizado desc nulls last limit 1),
    (select a.van_id from public.atendimento a
      where a.cliente_id = p_cliente and a.situacao in ('agendado', 'em_andamento') order by a.data desc limit 1),
    p_van_posicao,
    (select v.id from public.van v
       join public.cliente c on c.id = p_cliente and c.empresa_id = v.empresa_id
       join public.empresa e on e.id = v.empresa_id
       cross join lateral (select count(distinct i.pet_id) as pets from public.atendimento a
                             join public.atendimento_item i on i.atendimento_id = a.id
                            where a.van_id = v.id and a.data = p_dia and a.situacao <> 'cancelado') q
      where v.ativa
      order by coalesce(v.limite_pets, e.limite_pets_van) - q.pets desc, q.pets, v.nome
      limit 1))
$$;
revoke all on function priv.van_da_projecao(uuid, date, uuid) from public;
grant execute on function priv.van_da_projecao(uuid, date, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.projetar_agenda(p_ate date DEFAULT NULL::date, p_recorrencia uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_ate     date := coalesce(p_ate, priv.hoje() + 56);
  v_cliente uuid;
  v_n       int;
begin
  if p_recorrencia is not null then
    select cliente_id into v_cliente from public.recorrencia where id = p_recorrencia;
    if v_cliente is null then
      return 0;
    end if;
  end if;
  perform set_config('app.projetando', 'sim', true);

  -- cada posição em cada dia em que cai
  create temporary table if not exists _proj2 (
    recorrencia_id uuid, empresa_id uuid, cliente_id uuid, dia date, van_id uuid, posicao int,
    janela_inicio time, janela_fim time, endereco_id uuid, endereco_avulso text) on commit drop;
  delete from _proj2 where true;
  insert into _proj2
  select r.id, r.empresa_id, r.cliente_id, d::date, priv.van_da_projecao(r.cliente_id, d::date, r.van_id), r.posicao, r.janela_inicio, r.janela_fim,
         (select e.id from public.endereco_cliente e where e.id = r.endereco_id and e.ativo), r.endereco_avulso
  from public.recorrencia r
  join public.cliente c on c.id = r.cliente_id and c.ativo
  cross join generate_series(greatest(coalesce(nullif(current_setting('app.projetar_desde', true), '')::date, priv.hoje()), r.vigencia_inicio), v_ate, interval '1 day') d
  where (v_cliente is null or r.cliente_id = v_cliente)
    and public.recorrencia_cai_em(r, d::date)
    -- U62/D-192: dia da ida até a véspera da volta não é projetado
    and not exists (select 1 from public.viagem_cliente v
                     where v.cliente_id = r.cliente_id and d::date >= v.ida and d::date < v.volta);

  -- um atendimento por cliente e dia, se ainda não existe nenhum (nem movido, nem cancelado pelo Carlos)
  with criadores as (
    select distinct on (cliente_id, dia) * from _proj2 order by cliente_id, dia, posicao, recorrencia_id
  ), novos as (
    insert into public.atendimento
      (empresa_id, data, data_projetada, van_id, cliente_id, ordem, janela_inicio, janela_fim, recorrencia_id, origem,
       endereco_id, endereco_avulso)
    select x.empresa_id, x.dia, x.dia, x.van_id, x.cliente_id, x.posicao, x.janela_inicio, x.janela_fim, x.recorrencia_id, 'projetado',
           x.endereco_id, x.endereco_avulso
    from criadores x
    where not exists (select 1 from public.atendimento a
                       where a.cliente_id = x.cliente_id
                         and (a.data_projetada = x.dia or (a.data = x.dia and a.situacao <> 'cancelado')))
    on conflict (recorrencia_id, data_projetada) where recorrencia_id is not null do nothing
    returning 1
  )
  select count(*) into v_n from novos;

  -- Dias projetados que ninguém mexeu: pets e serviços = os de todas as posições que caem no dia
  -- (tira o que nenhuma posição tem mais e põe o que falta; "a mais" da van não é mexido)
  create temporary table if not exists _alvo (id uuid primary key, empresa_id uuid, cliente_id uuid, dia date) on commit drop;
  delete from _alvo where true;
  insert into _alvo
  select distinct a.id, a.empresa_id, a.cliente_id, a.data
  from _proj2 p
  join public.atendimento a
    on a.cliente_id = p.cliente_id and a.data_projetada = p.dia and a.data = p.dia
   and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
   and a.hora_no_local is null and a.hora_iniciado is null;

  delete from public.atendimento_item i using _alvo t
  where i.atendimento_id = t.id and i.origem = 'agendado'
    and not exists (select 1 from _proj2 p join public.recorrencia_item ri on ri.recorrencia_id = p.recorrencia_id
                    where p.cliente_id = t.cliente_id and p.dia = t.dia
                      and ri.pet_id = i.pet_id and ri.servico_id = i.servico_id);
  insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
  select distinct t.empresa_id, t.id, ri.pet_id, ri.servico_id, 'agendado'::public.origem_item
  from _alvo t
  join _proj2 p on p.cliente_id = t.cliente_id and p.dia = t.dia
  join public.recorrencia_item ri on ri.recorrencia_id = p.recorrencia_id
  on conflict (atendimento_id, pet_id, servico_id) do nothing;

  perform set_config('app.projetando', '', true);
  return v_n;
end $function$
;

CREATE OR REPLACE FUNCTION priv.refazer_dias(p_velha uuid, p_nova uuid, p_a_partir date, p_itens_mudaram boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_nova public.recorrencia;
  v_sairam int;
begin
  perform set_config('app.projetando', 'sim', true);
  select * into v_nova from public.recorrencia where id = p_nova;

  create temporary table if not exists _dias (id uuid primary key, fica boolean) on commit drop;
  delete from _dias where true;
  insert into _dias
  select a.id, v_nova.id is not null and public.recorrencia_cai_em(v_nova, a.data)
  from public.atendimento a
  where a.recorrencia_id = p_velha and a.data >= p_a_partir
    and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
    and a.hora_no_local is null and a.hora_iniciado is null
    and not exists (select 1 from public.atendimento_evento e where e.atendimento_id = a.id);

  if v_nova.id is not null then
    update public.atendimento a set
      recorrencia_id = v_nova.id, ordem = v_nova.posicao,
      janela_inicio = v_nova.janela_inicio, janela_fim = v_nova.janela_fim,
      endereco_id = (select e.id from public.endereco_cliente e where e.id = v_nova.endereco_id and e.ativo), endereco_avulso = v_nova.endereco_avulso
    from _dias d where d.id = a.id and d.fica;

    if p_itens_mudaram then
      delete from public.atendimento_item i using _dias d
      where d.id = i.atendimento_id and d.fica and i.origem = 'agendado';
      insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
      select v_nova.empresa_id, d.id, ri.pet_id, ri.servico_id, 'agendado'
      from _dias d join public.recorrencia_item ri on ri.recorrencia_id = v_nova.id
      where d.fica;
    end if;

    -- novo (20/12): dias mexidos pelo Carlos só trocam de posição (frequência certa no card), sem mexer no resto
    update public.atendimento a set recorrencia_id = v_nova.id
    where a.recorrencia_id = p_velha and a.data >= p_a_partir
      and a.data_projetada is not null and a.data_projetada >= p_a_partir
      and not exists (select 1 from _dias d where d.id = a.id)
      and public.recorrencia_cai_em(v_nova, a.data_projetada)
      and not exists (select 1 from public.atendimento b
                       where b.recorrencia_id = v_nova.id and b.data_projetada = a.data_projetada);
  end if;

  delete from public.atendimento a using _dias d where d.id = a.id and not d.fica;
  get diagnostics v_sairam = row_count;
  perform set_config('app.projetando', '', true);
  perform public.projetar_agenda(null, coalesce(p_nova, p_velha));
  return v_sairam;
end $function$
;

create or replace function public.exportar_cadastros() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := priv.hoje();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'gerado_em', now(),
    'clientes', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'cond_nome', co.nome, 'cond_tipo', co.tipo,
        'ult_finalizado', (select max(a.data) from public.atendimento a
                           where a.cliente_id = c.id and a.situacao = 'finalizado'),
        'prox_agendado', (select min(a.data) from public.atendimento a
                          where a.cliente_id = c.id and a.situacao in ('agendado', 'em_andamento') and a.data >= v_hoje),
        'qtd_finalizados', (select count(*) from public.atendimento a
                            where a.cliente_id = c.id and a.situacao = 'finalizado')))
      from public.cliente c left join public.condominio co on co.id = c.condominio_id
      where c.empresa_id = v_empresa), '[]'),
    'enderecos', coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object('cond_nome', co.nome))
      from public.endereco_cliente e left join public.condominio co on co.id = e.condominio_id
      where e.empresa_id = v_empresa), '[]'),
    'contatos', coalesce((select jsonb_agg(to_jsonb(t)) from public.contato t where t.empresa_id = v_empresa), '[]'),
    'pets', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('raca_nome', r.nome, 'especie_nome', e.nome))
      from public.pet p left join public.raca r on r.id = p.raca_id left join public.especie e on e.id = p.especie_id
      where p.empresa_id = v_empresa), '[]'),
    'agenda_fixa', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('van_nome', v.nome))
      from public.recorrencia r left join public.van v on v.id = r.van_id
      where r.empresa_id = v_empresa and (r.vigencia_fim is null or r.vigencia_fim > v_hoje)), '[]'),
    'mensais', coalesce((select jsonb_agg(to_jsonb(m)) from public.cliente_mensal m where m.empresa_id = v_empresa), '[]'),
    'nf', coalesce((select jsonb_agg(to_jsonb(n)) from public.cliente_nf n where n.empresa_id = v_empresa), '[]'),
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', a.cliente_id, 'data', a.data, 'van', v.nome,
        'ordem', a.ordem, 'situacao', a.situacao, 'origem', a.origem, 'janela_inicio', a.janela_inicio, 'janela_fim', a.janela_fim,
        'servicos', (select string_agg(p.nome || ': ' || s.nome, '; ' order by p.nome, s.nome)
                     from public.atendimento_item i join public.pet p on p.id = i.pet_id join public.servico s on s.id = i.servico_id
                     where i.atendimento_id = a.id))
        order by a.data, v.nome, a.ordem)
      from public.atendimento a join public.van v on v.id = a.van_id
      where a.empresa_id = v_empresa and a.data between v_hoje and v_hoje + 60 and a.situacao <> 'cancelado'), '[]')
  );
end $$;
