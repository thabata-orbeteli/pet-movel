-- 0174 · D-192 respondida (Thábata 14/12: "Já pode ter banho" no dia da volta).
-- A viagem bloqueia da ida até a VÉSPERA da volta; no dia da volta o cliente já é atendido.
-- Viagens já anotadas pela 0173 (volta inclusiva) passam para a regra nova somando 1 dia à volta,
-- para bloquear os mesmos dias. A volta passa a ser depois da ida (pelo menos 1 dia de viagem).

update public.viagem_cliente set volta = volta + 1;

do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.viagem_cliente'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%volta >= ida%'
  loop
    execute format('alter table public.viagem_cliente drop constraint %I', c);
  end loop;
end $$;
alter table public.viagem_cliente add constraint viagem_cliente_volta_depois_ida check (volta > ida);
comment on table public.viagem_cliente is
  'Viagem do cliente (U62): sem atendimento da ida até a véspera da volta. Gravar e apagar só por registrar_viagem/remover_viagem.';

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
    and public.recorrencia_cai_em(r, d::date)
    -- U62/D-192: dia da ida até a véspera da volta não é projetado
    and not exists (select 1 from public.viagem_cliente v
                     where v.cliente_id = r.cliente_id and d::date >= v.ida and d::date < v.volta);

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

create or replace function public.registrar_viagem(p_cliente uuid, p_ida date, p_volta date, p_observacao text default null)
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_n int;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_ida is null or p_volta is null then
    raise exception 'Informe a ida e a volta' using errcode = '22023';
  end if;
  if p_volta <= p_ida then
    raise exception 'A volta tem que ser depois da ida' using errcode = '22023';
  end if;
  perform 1 from public.cliente where id = p_cliente for update;
  if not found then
    raise exception 'Cliente não encontrado' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.viagem_cliente v
             where v.cliente_id = p_cliente and v.ida < p_volta and v.volta > p_ida) then
    raise exception 'Já existe uma viagem anotada nesse período' using errcode = '23P01';
  end if;
  insert into public.viagem_cliente (cliente_id, ida, volta, observacao)
  values (p_cliente, p_ida, p_volta, nullif(btrim(coalesce(p_observacao, '')), ''));

  update public.atendimento a set situacao = 'cancelado', motivo_cancelamento = 'Viagem do cliente'
  where a.cliente_id = p_cliente and a.data >= p_ida and a.data < p_volta and a.situacao = 'agendado';
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.remover_viagem(p_viagem uuid) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v public.viagem_cliente;
  v_n int;
  v_rec uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v from public.viagem_cliente where id = p_viagem for update;
  if v.id is null then
    raise exception 'Viagem não encontrada' using errcode = 'P0002';
  end if;

  create temporary table if not exists _volta (id uuid primary key, projetado boolean) on commit drop;
  delete from _volta;
  insert into _volta
  select a.id, a.origem = 'projetado' and a.data_projetada is not null
  from public.atendimento a
  where a.cliente_id = v.cliente_id and a.data >= v.ida and a.data < v.volta
    and a.situacao = 'cancelado' and a.motivo_cancelamento = 'Viagem do cliente'
    and a.hora_no_local is null and a.hora_iniciado is null
    and not exists (select 1 from public.atendimento_evento e where e.atendimento_id = a.id);
  get diagnostics v_n = row_count;

  delete from public.atendimento a using _volta x where x.id = a.id and x.projetado;
  update public.atendimento a set situacao = 'agendado', motivo_cancelamento = null
  from _volta x where x.id = a.id and not x.projetado;
  delete from public.viagem_cliente where id = p_viagem;

  -- recria os dias da agenda fixa que caem no período (só até o horizonte da projeção)
  select r.id into v_rec from public.recorrencia r where r.cliente_id = v.cliente_id limit 1;
  if v_rec is not null then
    perform public.projetar_agenda(null, v_rec);
  end if;
  return v_n;
end $$;

revoke execute on function public.registrar_viagem(uuid, date, date, text), public.remover_viagem(uuid) from public, anon;
grant execute on function public.registrar_viagem(uuid, date, date, text), public.remover_viagem(uuid) to authenticated;
