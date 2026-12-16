-- 0194 · "Mudar o dia" e "Trocar quinzena" da agenda fixa a partir de um dia que já passou (Thábata 16/12):
-- mesma regra da 0189 (criar e encerrar): aceita desde dados_reais_desde (01/12), para a rastreabilidade ficar certa.
-- Os dias passados que ninguém mexeu saem da posição velha e são montados pela nova. trocar_quinzena usa esta função.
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

  if p_a_partir = v_velha.vigencia_inicio then
    -- Mesma data de início: corrige a posição no lugar
    update public.recorrencia set
      frequencia = v_nova.frequencia, quinzena = v_nova.quinzena, semana_do_mes = v_nova.semana_do_mes,
      dia_semana = v_nova.dia_semana, van_id = v_nova.van_id, posicao = v_nova.posicao,
      janela_inicio = v_nova.janela_inicio, janela_fim = v_nova.janela_fim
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
       janela_inicio, janela_fim, vigencia_inicio, vigencia_fim)
    values (v_velha.empresa_id, v_velha.cliente_id, v_nova.frequencia, v_nova.quinzena, v_nova.semana_do_mes,
            v_nova.dia_semana, v_nova.van_id, v_nova.posicao, v_nova.janela_inicio, v_nova.janela_fim,
            p_a_partir, v_velha.vigencia_fim)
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
