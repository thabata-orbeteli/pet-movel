-- Tata 20/12 (Ana Cláudia, T1 14): encerrou os dois cartões quinzenais (AC e BD) em 20/12 e criou um cartão semanal a
-- partir de 21/12. O dia 21 já tinha sido mexido na Agenda, então o encerrar não o tirou (dia mexido fica como o Carlos
-- deixou) e o cartão novo não criou outro (um atendimento por cliente e dia). O dia ficou preso ao cartão quinzenal
-- encerrado e o card seguia "quinzenal".
-- Agora, ao criar um cartão, os dias da agenda fixa do cliente que estão presos a um cartão que não vale mais naquele
-- dia (data_projetada) passam para o cartão novo, se ele cai nesse dia. Só troca o vínculo: data, van, ordem, janela e
-- pets que o Carlos ajustou ficam como estão.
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
;
