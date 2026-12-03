-- 0019 · "Editar este dia" no planejamento (R24)
-- editar_atendimento: reagendar para outro dia, trocar de van, mudar janela, pets e serviços de UM
-- atendimento, numa transação só e só enquanto está "agendado". Reagendar mantém data_projetada
-- (a projeção não recria o dia antigo) e o gatilho da 0016 marca o dia como alterado.
-- security invoker: só o admin consegue (RLS).
--
-- p_mudancas: data, van_id, janela_inicio, janela_fim (só as chaves enviadas mudam).
-- p_itens: nova lista [{pet_id, servico_id}] ou null = mantém.

create function public.editar_atendimento(p_atendimento uuid, p_mudancas jsonb, p_itens jsonb default null)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_at    public.atendimento;
  v_data  date;
  v_van   uuid;
  v_ini   time;
  v_fim   time;
begin
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if not found then
    raise exception 'Atendimento não encontrado' using errcode = 'P0002';
  end if;
  if v_at.situacao <> 'agendado' then
    raise exception 'Só dá para editar um atendimento que ainda não começou' using errcode = '22023';
  end if;

  v_data := coalesce((p_mudancas ->> 'data')::date, v_at.data);
  v_van  := coalesce((p_mudancas ->> 'van_id')::uuid, v_at.van_id);
  v_ini  := case when p_mudancas ? 'janela_inicio' then (p_mudancas ->> 'janela_inicio')::time else v_at.janela_inicio end;
  v_fim  := case when p_mudancas ? 'janela_fim' then (p_mudancas ->> 'janela_fim')::time else v_at.janela_fim end;

  if v_data <> v_at.data and v_data < priv.hoje() then
    raise exception 'Não dá para reagendar para um dia que já passou' using errcode = '22023';
  end if;
  if v_at.data < priv.hoje() then
    raise exception 'Este dia já passou' using errcode = '22023';
  end if;
  if extract(isodow from v_data) = 7 then
    raise exception 'Não há atendimento no domingo' using errcode = '22023';
  end if;
  if v_van <> v_at.van_id and not exists (select 1 from public.van where id = v_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;
  if (v_ini is null) <> (v_fim is null) or (v_ini is not null and v_ini >= v_fim) then
    raise exception 'A janela precisa de início e fim, com o fim depois do início' using errcode = '22023';
  end if;
  if v_data <> v_at.data and exists (select 1 from public.atendimento
                                     where cliente_id = v_at.cliente_id and data = v_data
                                       and situacao <> 'cancelado' and id <> p_atendimento) then
    raise exception 'O cliente já tem atendimento nesse dia' using errcode = '22023';
  end if;
  if p_itens is not null then
    if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
      raise exception 'Escolha pelo menos um pet e um serviço' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
               left join public.pet p on p.id = x.pet_id and p.cliente_id = v_at.cliente_id
               where p.id is null) then
      raise exception 'O pet escolhido não é deste cliente' using errcode = '22023';
    end if;
  end if;

  if (v_data, v_van) is distinct from (v_at.data, v_at.van_id) then
    -- entra no fim da lista do dia e van de destino; a lista de onde saiu é renumerada
    update public.atendimento set data = v_data, van_id = v_van,
      ordem = coalesce((select max(ordem) from public.atendimento
                        where data = v_data and van_id = v_van and id <> p_atendimento), 0) + 1
    where id = p_atendimento;
    update public.atendimento a set ordem = x.n
    from (select id, row_number() over (order by ordem, id) as n from public.atendimento
           where data = v_at.data and van_id = v_at.van_id) x
    where a.id = x.id and a.ordem is distinct from x.n;
  end if;

  if (v_ini, v_fim) is distinct from (v_at.janela_inicio, v_at.janela_fim) then
    update public.atendimento set janela_inicio = v_ini, janela_fim = v_fim where id = p_atendimento;
  end if;

  if p_itens is not null then
    -- tira o que saiu e põe o que entrou (o que ficou mantém o id)
    delete from public.atendimento_item i
    where i.atendimento_id = p_atendimento
      and not exists (select 1 from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
                      where x.pet_id = i.pet_id and x.servico_id = i.servico_id);
    insert into public.atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem)
    select distinct v_at.empresa_id, p_atendimento, x.pet_id, x.servico_id, 'agendado'::public.origem_item
    from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
    on conflict (atendimento_id, pet_id, servico_id) do nothing;
  end if;
end $$;

revoke execute on function public.editar_atendimento(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.editar_atendimento(uuid, jsonb, jsonb) to authenticated;
