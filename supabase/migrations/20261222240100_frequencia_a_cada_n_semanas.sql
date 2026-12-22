-- U102 (Tata 22/12, "muito cuidado, sem perder informação"): frequência "a cada N semanas", sem letras A/B/C/D.
-- recorrencia.intervalo_semanas (1 a 8) + recorrencia.data_base (segunda-feira de uma semana em que a posição cai):
-- cai na semana se (semana da data − semana da data_base) é múltiplo de N. Semanal = 1, quinzenal = 2, "semanas" = 3 a 8.
-- Conversão: semanal → 1; quinzenal A e C → 2 com data_base numa segunda de semana A; B e D → 2 numa segunda de semana B
-- (o ciclo A/B/C/D é contínuo, então A e C é sempre de 2 em 2 semanas). Mensal fica como está.
-- Conferência automática (Tata 22/12, no lugar da planilha): antes e depois da troca, as datas de cada posição de
-- 01/12/2026 a 31/03/2027 têm que ser idênticas; uma só diferença e a migration para sem mudar nada.
-- `quinzena` e semana_ciclo ficam no banco (só leitura) até tudo conferido; o gatilho mantém os dois em dia.

-- 1) o que a regra de hoje gera (antes de mexer)
create temporary table _u102_antes as
select r.id, d::date as dia
from public.recorrencia r
cross join generate_series(date '2026-12-01', date '2027-03-31', interval '1 day') d
where public.recorrencia_cai_em(r, d::date);

do $$ begin
  if public.semana_ciclo(date '2026-12-07') <> 'A' or public.semana_ciclo(date '2026-12-14') <> 'B' then
    raise exception 'U102: semana_ciclo mudou; conversão parada';
  end if;
end $$;

-- 2) colunas novas
alter table public.recorrencia
  add column intervalo_semanas smallint check (intervalo_semanas between 1 and 8),
  add column data_base date check (data_base is null or extract(isodow from data_base) = 1);

-- segunda-feira da semana da data
create function priv.segunda_da_semana(p date) returns date
language sql immutable set search_path = '' as $$ select p - (extract(isodow from p)::int - 1) $$;
revoke all on function priv.segunda_da_semana(date) from public, anon, authenticated;

update public.recorrencia set
  intervalo_semanas = case frequencia when 'semanal' then 1 when 'quinzenal' then 2 end,
  data_base = case when frequencia = 'semanal' then priv.segunda_da_semana(vigencia_inicio)
                   when quinzena = 'AC' then date '2026-12-07'
                   when quinzena = 'BD' then date '2026-12-14' end
where frequencia <> 'mensal';

-- 3) regras da tabela: a quinzena deixa de ser obrigatória; N e data-base valem para tudo que não é mensal
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.recorrencia'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%quinzenal%quinzena IS NOT NULL%';
  if c is null then raise exception 'U102: regra da quinzena não encontrada'; end if;
  execute format('alter table public.recorrencia drop constraint %I', c);
end $$;
alter table public.recorrencia
  add constraint recorrencia_quinzena_so_quinzenal check (quinzena is null or frequencia = 'quinzenal'),
  add constraint recorrencia_intervalo check (coalesce(
    case frequencia when 'mensal' then intervalo_semanas is null and data_base is null
                    when 'semanal' then intervalo_semanas = 1 and data_base is not null
                    when 'quinzenal' then intervalo_semanas = 2 and data_base is not null
                    else intervalo_semanas between 3 and 8 and data_base is not null end, false));

-- 4) gatilho: quem ainda manda só "quinzena" (telas antigas, trocar_quinzena) continua funcionando
-- security definer: roda também quando o admin (authenticated) grava, e usa funções de priv
create function priv.recorrencia_intervalo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.frequencia = 'mensal' then
    new.intervalo_semanas := null; new.data_base := null; new.quinzena := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.frequencia is distinct from old.frequencia and new.intervalo_semanas is not distinct from old.intervalo_semanas then
    new.intervalo_semanas := null;
  end if;
  if tg_op = 'UPDATE' and new.quinzena is distinct from old.quinzena and new.data_base is not distinct from old.data_base then
    new.data_base := null;
  end if;
  new.intervalo_semanas := coalesce(new.intervalo_semanas, case new.frequencia when 'semanal' then 1 when 'quinzenal' then 2 end);
  if new.data_base is null then
    new.data_base := case when new.frequencia = 'quinzenal' and new.quinzena = 'AC' then date '2026-12-07'
                          when new.frequencia = 'quinzenal' and new.quinzena = 'BD' then date '2026-12-14'
                          else priv.segunda_da_semana(new.vigencia_inicio) end;
  end if;
  new.data_base := priv.segunda_da_semana(new.data_base);
  -- quinzenal: a letra antiga acompanha (só leitura)
  new.quinzena := case when new.frequencia = 'quinzenal' then
                    case when public.semana_ciclo(new.data_base) in ('A', 'C') then 'AC' else 'BD' end::public.quinzena end;
  return new;
end $$;
revoke all on function priv.recorrencia_intervalo() from public, anon, authenticated;
create trigger trg_recorrencia_b_intervalo before insert or update on public.recorrencia
  for each row execute function priv.recorrencia_intervalo();

-- 5) a regra nova
create or replace function public.recorrencia_cai_em(r public.recorrencia, p_data date) returns boolean
language sql immutable set search_path = '' as $$
  select p_data >= r.vigencia_inicio
     and (r.vigencia_fim is null or p_data < r.vigencia_fim)
     and extract(isodow from p_data) = r.dia_semana
     and case
           when r.frequencia = 'mensal' then case
             when r.semana_do_mes = -1 then extract(month from p_data + 7) <> extract(month from p_data)
             else (extract(day from p_data)::int - 1) / 7 + 1 = r.semana_do_mes end
           when r.intervalo_semanas is not null and r.data_base is not null then
             ((((p_data - (extract(isodow from p_data)::int - 1)) - r.data_base) / 7) % r.intervalo_semanas + r.intervalo_semanas)
               % r.intervalo_semanas = 0
           when r.frequencia = 'semanal' then true
           else position(public.semana_ciclo(p_data) in r.quinzena::text) > 0
         end
$$;

-- 6) conferência: as datas têm que ser as mesmas
do $$
declare v_dif int;
begin
  select count(*) into v_dif from (
    (select id, dia from _u102_antes
     except
     select r.id, d::date from public.recorrencia r
     cross join generate_series(date '2026-12-01', date '2027-03-31', interval '1 day') d
     where public.recorrencia_cai_em(r, d::date))
    union all
    (select r.id, d::date from public.recorrencia r
     cross join generate_series(date '2026-12-01', date '2027-03-31', interval '1 day') d
     where public.recorrencia_cai_em(r, d::date)
     except
     select id, dia from _u102_antes)) x;
  if v_dif > 0 then
    raise exception 'U102: % datas mudariam na agenda fixa; nada foi trocado', v_dif;
  end if;
end $$;
drop table _u102_antes;

-- criar e mudar levam N e data-base
create or replace function public.criar_recorrencia(p_cliente uuid, p_dados jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_inicio date := (p_dados ->> 'vigencia_inicio')::date;
  v_id     uuid;
  v_rec    public.recorrencia;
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
    (cliente_id, frequencia, quinzena, semana_do_mes, intervalo_semanas, data_base, dia_semana, van_id, posicao,
     janela_inicio, janela_fim, vigencia_inicio, endereco_id, endereco_avulso)
  values (p_cliente,
          (p_dados ->> 'frequencia')::public.frequencia,
          (p_dados ->> 'quinzena')::public.quinzena,
          (p_dados ->> 'semana_do_mes')::smallint,
          (p_dados ->> 'intervalo_semanas')::smallint,
          (p_dados ->> 'data_base')::date,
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

  -- novo (20/12): dias presos a um cartão que não vale mais no dia passam para este (só o vínculo)
  select * into v_rec from public.recorrencia where id = v_id;
  update public.atendimento a set recorrencia_id = v_id
  from (select distinct on (a2.data_projetada) a2.id
          from public.atendimento a2
          join public.recorrencia rv on rv.id = a2.recorrencia_id
         where a2.cliente_id = p_cliente and a2.origem = 'projetado'
           and a2.data_projetada >= v_inicio
           and not public.recorrencia_cai_em(rv, a2.data_projetada)
           and public.recorrencia_cai_em(v_rec, a2.data_projetada)
         order by a2.data_projetada, (a2.situacao = 'cancelado'), a2.created_at) x
  where a.id = x.id;

  -- data passada (dezembro com dados reais): monta também os dias que já foram
  perform set_config('app.projetar_desde', v_inicio::text, true);
  perform public.projetar_agenda(null, v_id);
  perform set_config('app.projetar_desde', '', true);
  return v_id;
end $$;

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
  -- U102: a cada N semanas. Mudou a frequência ou a quinzena sem mandar N/data-base: o gatilho recalcula
  v_nova.intervalo_semanas := case when p_mudancas ? 'intervalo_semanas' then (p_mudancas ->> 'intervalo_semanas')::smallint
                                   when v_freq = v_velha.frequencia and not p_mudancas ? 'quinzena' then v_velha.intervalo_semanas end;
  v_nova.data_base     := case when p_mudancas ? 'data_base' then (p_mudancas ->> 'data_base')::date
                               when v_freq = v_velha.frequencia and not p_mudancas ? 'quinzena' then v_velha.data_base end;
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
      intervalo_semanas = v_nova.intervalo_semanas, data_base = v_nova.data_base,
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
      (empresa_id, cliente_id, frequencia, quinzena, semana_do_mes, intervalo_semanas, data_base, dia_semana, van_id, posicao,
       janela_inicio, janela_fim, vigencia_inicio, vigencia_fim, endereco_id, endereco_avulso)
    values (v_velha.empresa_id, v_velha.cliente_id, v_nova.frequencia, v_nova.quinzena, v_nova.semana_do_mes,
            v_nova.intervalo_semanas, v_nova.data_base,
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


-- 7) "Mudar › Dia ou data" (Tata 22/12): "Próximo banho em" uma data. Daí em diante, de N em N semanas nesse dia.
-- Os dias antes da data nova que ninguém mexeu saem; o que o Carlos mexeu fica.
create function public.mudar_proximo_banho(p_recorrencia uuid, p_data date) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_velha public.recorrencia;
  v_desde date;
  v_id    uuid;
begin
  select * into v_velha from public.recorrencia where id = p_recorrencia;
  if not found then
    raise exception 'Recorrência não encontrada' using errcode = 'P0002';
  end if;
  if v_velha.frequencia = 'mensal' then
    raise exception 'No mensal, mude a semana do mês e o dia' using errcode = '22023';
  end if;
  if p_data is null or extract(isodow from p_data) = 7 then
    raise exception 'Escolha um dia de segunda a sábado' using errcode = '22023';
  end if;
  v_desde := greatest(priv.agenda_fixa_desde(), v_velha.vigencia_inicio);
  if p_data < v_desde or (v_velha.vigencia_fim is not null and p_data >= v_velha.vigencia_fim) then
    raise exception 'A data está fora do período desta posição' using errcode = '22023';
  end if;
  v_id := public.alterar_recorrencia(p_recorrencia, v_desde,
            jsonb_build_object('dia_semana', extract(isodow from p_data)::int, 'data_base', p_data - (extract(isodow from p_data)::int - 1)));
  -- antes da data nova: nenhum banho que ninguém mexeu
  delete from public.atendimento a
   where a.recorrencia_id = v_id and a.data_projetada >= v_desde and a.data_projetada < p_data
     and a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
     and a.hora_no_local is null and a.hora_iniciado is null;
  update public.recorrencia set vigencia_inicio = p_data where id = v_id and vigencia_inicio < p_data;
  return v_id;
end $$;
revoke execute on function public.mudar_proximo_banho(uuid, date) from public, anon;
grant execute on function public.mudar_proximo_banho(uuid, date) to authenticated;

notify pgrst, 'reload schema';
