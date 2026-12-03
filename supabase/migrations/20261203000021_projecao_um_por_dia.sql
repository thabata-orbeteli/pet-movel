-- 0021 · Projeção com regra única para cliente com duas posições no mesmo dia (R26)
-- Antes, projetar tudo junto criava dois atendimentos (um por posição) e projetar uma posição por vez
-- criava um só, sem os pets e serviços da segunda. Regra única (PROVISÓRIA, D-025):
--   um atendimento por cliente e dia, com os pets e serviços de TODAS as posições dele que caem no dia;
--   a van, a ordem e a janela vêm da posição com menor número na lista (empate: a de menor id).
-- Dias que o Carlos mexeu (alterado), já começados ou que não são projetados não mudam.
-- projetar_agenda(…, p_recorrencia) passa a olhar todas as posições do cliente daquela recorrência,
-- para dar o mesmo resultado projetando junto ou separado.

create or replace function public.projetar_agenda(p_ate date default null, p_recorrencia uuid default null)
returns int
language plpgsql security invoker set search_path = '' as $$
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
  create temporary table if not exists _proj (
    recorrencia_id uuid, empresa_id uuid, cliente_id uuid, dia date, van_id uuid, posicao int,
    janela_inicio time, janela_fim time) on commit drop;
  delete from _proj;
  insert into _proj
  select r.id, r.empresa_id, r.cliente_id, d::date, r.van_id, r.posicao, r.janela_inicio, r.janela_fim
  from public.recorrencia r
  join public.cliente c on c.id = r.cliente_id and c.ativo
  cross join generate_series(greatest(priv.hoje(), r.vigencia_inicio), v_ate, interval '1 day') d
  where (v_cliente is null or r.cliente_id = v_cliente)
    and public.recorrencia_cai_em(r, d::date);

  -- um atendimento por cliente e dia, se ainda não existe nenhum (nem movido, nem cancelado pelo Carlos)
  with criadores as (
    select distinct on (cliente_id, dia) * from _proj order by cliente_id, dia, posicao, recorrencia_id
  ), novos as (
    insert into public.atendimento
      (empresa_id, data, data_projetada, van_id, cliente_id, ordem, janela_inicio, janela_fim, recorrencia_id, origem)
    select x.empresa_id, x.dia, x.dia, x.van_id, x.cliente_id, x.posicao, x.janela_inicio, x.janela_fim, x.recorrencia_id, 'projetado'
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
  delete from _alvo;
  insert into _alvo
  select distinct a.id, a.empresa_id, a.cliente_id, a.data
  from _proj p
  join public.atendimento a
    on a.cliente_id = p.cliente_id and a.data_projetada = p.dia and a.data = p.dia
   and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
   and a.hora_no_local is null and a.hora_iniciado is null;

  delete from public.atendimento_item i using _alvo t
  where i.atendimento_id = t.id and i.origem = 'agendado'
    and not exists (select 1 from _proj p join public.recorrencia_item ri on ri.recorrencia_id = p.recorrencia_id
                    where p.cliente_id = t.cliente_id and p.dia = t.dia
                      and ri.pet_id = i.pet_id and ri.servico_id = i.servico_id);
  insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
  select distinct t.empresa_id, t.id, ri.pet_id, ri.servico_id, 'agendado'::public.origem_item
  from _alvo t
  join _proj p on p.cliente_id = t.cliente_id and p.dia = t.dia
  join public.recorrencia_item ri on ri.recorrencia_id = p.recorrencia_id
  on conflict (atendimento_id, pet_id, servico_id) do nothing;

  perform set_config('app.projetando', '', true);
  return v_n;
end $$;

-- refazer_dias: igual à 0016, mas os pets e serviços trocados juntam os das outras posições do
-- cliente que caem no mesmo dia, e no fim projeta o cliente de novo (o dia que saiu de uma posição
-- mas ainda cai em outra volta, e os itens das outras posições continuam lá).
create or replace function priv.refazer_dias(p_velha uuid, p_nova uuid, p_a_partir date, p_itens_mudaram boolean)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_nova public.recorrencia;
  v_sairam int;
begin
  perform set_config('app.projetando', 'sim', true);
  select * into v_nova from public.recorrencia where id = p_nova;

  create temporary table if not exists _dias (id uuid primary key, fica boolean) on commit drop;
  delete from _dias;
  insert into _dias
  select a.id, v_nova.id is not null and public.recorrencia_cai_em(v_nova, a.data)
  from public.atendimento a
  where a.recorrencia_id = p_velha and a.data >= p_a_partir
    and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
    and a.hora_no_local is null and a.hora_iniciado is null;

  if v_nova.id is not null then
    update public.atendimento a set
      recorrencia_id = v_nova.id, van_id = v_nova.van_id, ordem = v_nova.posicao,
      janela_inicio = v_nova.janela_inicio, janela_fim = v_nova.janela_fim
    from _dias d where d.id = a.id and d.fica;

    if p_itens_mudaram then
      delete from public.atendimento_item i using _dias d
      where d.id = i.atendimento_id and d.fica and i.origem = 'agendado';
      insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
      select v_nova.empresa_id, d.id, ri.pet_id, ri.servico_id, 'agendado'
      from _dias d join public.recorrencia_item ri on ri.recorrencia_id = v_nova.id
      where d.fica;
    end if;
  end if;

  delete from public.atendimento a using _dias d where d.id = a.id and not d.fica;
  get diagnostics v_sairam = row_count;
  perform set_config('app.projetando', '', true);
  -- devolve ao dia os itens das outras posições e recria o dia que ainda cai em outra posição
  perform public.projetar_agenda(null, coalesce(p_nova, p_velha));
  return v_sairam;
end $$;
