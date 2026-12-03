-- 0018 · Agenda fixa na ficha do cliente (R23)
-- criar_recorrencia: posição-padrão nova numa transação só (recorrência + pets/serviços + dias projetados).
-- Pet da posição-padrão tem que ser do próprio cliente (vale também para alterar_recorrencia).

create function priv.recorrencia_item_pet_do_cliente() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Posição que quem grava não enxerga: deixa a RLS e as chaves estrangeiras recusarem
  if exists (select 1 from public.recorrencia r where r.id = new.recorrencia_id)
     and not exists (select 1 from public.recorrencia r join public.pet p on p.cliente_id = r.cliente_id
                     where r.id = new.recorrencia_id and p.id = new.pet_id) then
    raise exception 'O pet escolhido não é deste cliente' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger recorrencia_item_pet_do_cliente
  before insert or update of pet_id, recorrencia_id on public.recorrencia_item
  for each row execute function priv.recorrencia_item_pet_do_cliente();

-- p_dados: frequencia, quinzena, semana_do_mes, dia_semana, van_id, posicao (opcional, padrão 99),
-- janela_inicio, janela_fim, vigencia_inicio. p_itens: [{pet_id, servico_id}] (pelo menos um).
create function public.criar_recorrencia(p_cliente uuid, p_dados jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_inicio date := (p_dados ->> 'vigencia_inicio')::date;
  v_id     uuid;
begin
  if v_inicio is null then
    raise exception 'Escolha a data de início' using errcode = '22023';
  end if;
  if v_inicio < priv.hoje() then
    raise exception 'A data de início não pode ser no passado' using errcode = '22023';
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

  perform public.projetar_agenda(null, v_id);
  return v_id;
end $$;

revoke execute on function public.criar_recorrencia(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.criar_recorrencia(uuid, jsonb, jsonb) to authenticated;
