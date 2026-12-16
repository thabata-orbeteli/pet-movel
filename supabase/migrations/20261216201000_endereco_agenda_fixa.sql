-- Endereço na agenda fixa (Thábata 16/12): tem cliente atendido sempre em outro endereço, não o do cadastro.
-- - recorrencia.endereco_id (um dos "Outros endereços" da ficha) ou recorrencia.endereco_avulso (digitado);
--   os dois nulos = o endereço do cadastro, como sempre foi.
-- - Os dias gerados pela posição herdam o endereço (projetar_agenda), e "Mudar → Endereço" a partir de uma data
--   troca o endereço dos dias que ninguém mexeu (alterar_recorrencia + refazer_dias). Dia mexido só naquele dia
--   continua como está.
-- - Endereço removido da ficha depois: os dias novos voltam para o endereço do cadastro (não quebra a projeção).
-- - A van vê o aviso "Hoje NÃO é no endereço de sempre" como em qualquer dia com outro endereço.

alter table public.recorrencia
  add column endereco_id     uuid references public.endereco_cliente(id),
  add column endereco_avulso text check (length(endereco_avulso) <= 300),
  add constraint recorrencia_um_endereco check (endereco_id is null or endereco_avulso is null);
select priv.fk_empresa('public.recorrencia'::regclass, 'endereco_id', 'public.endereco_cliente'::regclass);
comment on column public.recorrencia.endereco_id is 'Outro endereço do cliente onde a posição é atendida (nulo = o do cadastro).';
comment on column public.recorrencia.endereco_avulso is 'Endereço digitado para a posição (texto livre).';

-- O endereço da posição tem de ser do próprio cliente; texto em branco vira nulo.
create function priv.conferir_endereco_recorrencia() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.endereco_avulso := nullif(btrim(new.endereco_avulso), '');
  if new.endereco_id is not null
     and (tg_op = 'INSERT' or new.endereco_id is distinct from old.endereco_id or new.cliente_id <> old.cliente_id)
     and not exists (select 1 from public.endereco_cliente e
                     where e.id = new.endereco_id and e.cliente_id = new.cliente_id and e.ativo) then
    raise exception 'Esse endereço não é deste cliente' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.conferir_endereco_recorrencia() from public, anon, authenticated;
create trigger trg_recorrencia_a_endereco before insert or update of endereco_id, endereco_avulso, cliente_id
  on public.recorrencia for each row execute function priv.conferir_endereco_recorrencia();

-- ---------------------------------------------------------------- refazer_dias e projetar_agenda (200800 + endereço)
-- _proj ganhou colunas e virou _proj2 (nunca reaproveita uma tabela temporária do formato antigo).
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
      recorrencia_id = v_nova.id, van_id = v_nova.van_id, ordem = v_nova.posicao,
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
  end if;

  delete from public.atendimento a using _dias d where d.id = a.id and not d.fica;
  get diagnostics v_sairam = row_count;
  perform set_config('app.projetando', '', true);
  perform public.projetar_agenda(null, coalesce(p_nova, p_velha));
  return v_sairam;
end $function$
;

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
  select r.id, r.empresa_id, r.cliente_id, d::date, r.van_id, r.posicao, r.janela_inicio, r.janela_fim,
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

-- ---------------------------------------------------------------- criar (0189 + endereço)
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
     janela_inicio, janela_fim, vigencia_inicio, endereco_id, endereco_avulso)
  values (p_cliente,
          (p_dados ->> 'frequencia')::public.frequencia,
          (p_dados ->> 'quinzena')::public.quinzena,
          (p_dados ->> 'semana_do_mes')::smallint,
          (p_dados ->> 'dia_semana')::smallint,
          (p_dados ->> 'van_id')::uuid,
          coalesce((p_dados ->> 'posicao')::int, 99),
          (p_dados ->> 'janela_inicio')::time,
          (p_dados ->> 'janela_fim')::time,
          v_inicio,
          (p_dados ->> 'endereco_id')::uuid,
          p_dados ->> 'endereco_avulso')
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

-- ---------------------------------------------------------------- mudar a partir de (0194 + endereço)
create or replace function public.alterar_recorrencia(p_recorrencia uuid, p_a_partir date, p_mudancas jsonb,
                                           p_itens jsonb default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_velha public.recorrencia;
  v_nova  public.recorrencia;
  v_freq  public.frequencia;
begin
  select * into v_velha from public.recorrencia where id = p_recorrencia;
  if not found then
    raise exception 'Recorrência não encontrada' using errcode = 'P0002';
  end if;
  -- Thábata 16/12: com dados reais desde 01/12, o Carlos muda também a partir de um dia que já passou
  if p_a_partir is null or p_a_partir < priv.agenda_fixa_desde() then
    if priv.agenda_fixa_desde() = priv.hoje() then
      raise exception 'A mudança "para sempre" vale de hoje em diante' using errcode = '22023';
    end if;
    raise exception 'A mudança vale de % em diante', to_char(priv.agenda_fixa_desde(), 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if p_a_partir < v_velha.vigencia_inicio
     or (v_velha.vigencia_fim is not null and p_a_partir >= v_velha.vigencia_fim) then
    raise exception 'A data está fora do período desta posição' using errcode = '22023';
  end if;

  v_nova := v_velha;
  v_freq := coalesce((p_mudancas ->> 'frequencia')::public.frequencia, v_velha.frequencia);
  v_nova.frequencia    := v_freq;
  v_nova.quinzena      := case when p_mudancas ? 'quinzena' then (p_mudancas ->> 'quinzena')::public.quinzena
                               when v_freq = 'quinzenal' then v_velha.quinzena end;
  v_nova.semana_do_mes := case when p_mudancas ? 'semana_do_mes' then (p_mudancas ->> 'semana_do_mes')::smallint
                               when v_freq = 'mensal' then v_velha.semana_do_mes end;
  v_nova.dia_semana    := coalesce((p_mudancas ->> 'dia_semana')::smallint, v_velha.dia_semana);
  v_nova.van_id        := coalesce((p_mudancas ->> 'van_id')::uuid, v_velha.van_id);
  v_nova.posicao       := coalesce((p_mudancas ->> 'posicao')::int, v_velha.posicao);
  v_nova.janela_inicio := case when p_mudancas ? 'janela_inicio' then (p_mudancas ->> 'janela_inicio')::time else v_velha.janela_inicio end;
  v_nova.janela_fim    := case when p_mudancas ? 'janela_fim' then (p_mudancas ->> 'janela_fim')::time else v_velha.janela_fim end;
  -- endereço (Thábata 16/12): mandar um dos dois troca os dois (como em editar_atendimento)
  if p_mudancas ? 'endereco_id' or p_mudancas ? 'endereco_avulso' then
    v_nova.endereco_id     := (p_mudancas ->> 'endereco_id')::uuid;
    v_nova.endereco_avulso := nullif(btrim(p_mudancas ->> 'endereco_avulso'), '');
  end if;

  if p_a_partir = v_velha.vigencia_inicio then
    -- Mesma data de início: corrige a posição no lugar
    update public.recorrencia set
      frequencia = v_nova.frequencia, quinzena = v_nova.quinzena, semana_do_mes = v_nova.semana_do_mes,
      dia_semana = v_nova.dia_semana, van_id = v_nova.van_id, posicao = v_nova.posicao,
      janela_inicio = v_nova.janela_inicio, janela_fim = v_nova.janela_fim,
      endereco_id = v_nova.endereco_id, endereco_avulso = v_nova.endereco_avulso
    where id = p_recorrencia
    returning * into v_nova;
    if p_itens is not null then
      delete from public.recorrencia_item where recorrencia_id = p_recorrencia;
      insert into public.recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id)
      select v_velha.empresa_id, p_recorrencia, x.pet_id, x.servico_id
      from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid);
    end if;
  else
    update public.recorrencia set vigencia_fim = p_a_partir where id = p_recorrencia;
    insert into public.recorrencia
      (empresa_id, cliente_id, frequencia, quinzena, semana_do_mes, dia_semana, van_id, posicao,
       janela_inicio, janela_fim, vigencia_inicio, vigencia_fim, endereco_id, endereco_avulso)
    values (v_velha.empresa_id, v_velha.cliente_id, v_nova.frequencia, v_nova.quinzena, v_nova.semana_do_mes,
            v_nova.dia_semana, v_nova.van_id, v_nova.posicao, v_nova.janela_inicio, v_nova.janela_fim,
            p_a_partir, v_velha.vigencia_fim, v_nova.endereco_id, v_nova.endereco_avulso)
    returning * into v_nova;
    insert into public.recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id)
    select v_velha.empresa_id, v_nova.id, pet_id, servico_id
    from (select pet_id, servico_id from public.recorrencia_item
           where recorrencia_id = p_recorrencia and p_itens is null
          union all
          select x.pet_id, x.servico_id from jsonb_to_recordset(coalesce(p_itens, '[]')) as x(pet_id uuid, servico_id uuid)
           where p_itens is not null) i;
  end if;

  -- data passada: os dias que já foram (e ninguém mexeu) são refeitos pela posição nova
  perform set_config('app.projetar_desde', p_a_partir::text, true);
  perform priv.refazer_dias(p_recorrencia, v_nova.id, p_a_partir, p_itens is not null);
  perform public.projetar_agenda(null, v_nova.id);
  perform set_config('app.projetar_desde', '', true);
  return v_nova.id;
end $$;

notify pgrst, 'reload schema';
