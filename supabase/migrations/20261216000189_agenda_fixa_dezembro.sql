-- 0189 · Agenda fixa em dezembro (Thábata 16/12): com dados reais desde 01/12 (empresa.dados_reais_desde),
-- "Nova posição" e "Encerrar" aceitam data passada até essa data. Posição nova em data passada monta também
-- os dias que já foram (agendados, para o Carlos finalizar); encerrar em data passada tira os dias que ninguém
-- mexeu. Antes de dados_reais_desde (ou sem ela) continua valendo só de hoje em diante.

-- Primeiro dia que a agenda fixa aceita: hoje, ou o início dos dados reais se for antes.
create function priv.agenda_fixa_desde() returns date
language sql stable set search_path = '' as $$
  select least(priv.hoje(), coalesce((select e.dados_reais_desde from public.empresa e where e.id = priv.empresa_id()),
                                     priv.hoje()))
$$;
revoke execute on function priv.agenda_fixa_desde() from public;
grant execute on function priv.agenda_fixa_desde() to authenticated;

-- projetar_agenda (0174) começa em app.projetar_desde quando a criação da posição pede (senão, hoje)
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
  cross join generate_series(greatest(coalesce(nullif(current_setting('app.projetar_desde', true), '')::date, priv.hoje()), r.vigencia_inicio), v_ate, interval '1 day') d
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

create or replace function public.criar_recorrencia(p_cliente uuid, p_dados jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_inicio date := (p_dados ->> 'vigencia_inicio')::date;
  v_id     uuid;
begin
  if v_inicio is null then
    raise exception 'Escolha a data de início' using errcode = '22023';
  end if;
  if v_inicio < priv.agenda_fixa_desde() then
    if priv.agenda_fixa_desde() = priv.hoje() then
      raise exception 'A data de início não pode ser no passado' using errcode = '22023';
    end if;
    raise exception 'A data de início não pode ser antes de %', to_char(priv.agenda_fixa_desde(), 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Escolha pelo menos um pet e um serviço' using errcode = '22023';
  end if;

  insert into public.recorrencia
    (cliente_id, frequencia, quinzena, semana_do_mes, dia_semana, van_id, posicao,
     janela_inicio, janela_fim, vigencia_inicio)
  values (p_cliente,
          (p_dados ->> 'frequencia')::public.frequencia,
          (p_dados ->> 'quinzena')::public.quinzena,
          (p_dados ->> 'semana_do_mes')::smallint,
          (p_dados ->> 'dia_semana')::smallint,
          (p_dados ->> 'van_id')::uuid,
          coalesce((p_dados ->> 'posicao')::int, 99),
          (p_dados ->> 'janela_inicio')::time,
          (p_dados ->> 'janela_fim')::time,
          v_inicio)
  returning id into v_id;

  insert into public.recorrencia_item (recorrencia_id, pet_id, servico_id)
  select distinct v_id, x.pet_id, x.servico_id
  from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid);

  -- data passada (dezembro com dados reais): monta também os dias que já foram
  perform set_config('app.projetar_desde', v_inicio::text, true);
  perform public.projetar_agenda(null, v_id);
  perform set_config('app.projetar_desde', '', true);
  return v_id;
end $$;

create or replace function public.encerrar_recorrencia(p_recorrencia uuid, p_a_partir date) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_ini date;
begin
  select vigencia_inicio into v_ini from public.recorrencia where id = p_recorrencia;
  if v_ini is null then
    raise exception 'Recorrência não encontrada' using errcode = 'P0002';
  end if;
  if p_a_partir is null or p_a_partir < priv.agenda_fixa_desde() then
    if priv.agenda_fixa_desde() = priv.hoje() then
      raise exception 'O encerramento vale de hoje em diante' using errcode = '22023';
    end if;
    raise exception 'O encerramento vale de % em diante', to_char(priv.agenda_fixa_desde(), 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  update public.recorrencia set vigencia_fim = greatest(p_a_partir, v_ini)
  where id = p_recorrencia and (vigencia_fim is null or vigencia_fim > p_a_partir);
  return priv.refazer_dias(p_recorrencia, null, p_a_partir, false);
end $$;

-- a coluna prestador.sem_custo (0188) precisa aparecer na API na hora
notify pgrst, 'reload schema';
