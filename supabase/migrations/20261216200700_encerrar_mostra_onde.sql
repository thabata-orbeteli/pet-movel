-- Erro 21000 ao encerrar a posição do Rodrigo pelo app (16/12), que não aparece no diagnóstico em SQL.
-- O encerrar passa a rodar os recálculos de fatura na hora (set constraints all immediate) dentro de um bloco
-- que, se algo falhar, mostra no app o código e onde falhou, para o print levar a causa.
create or replace function public.encerrar_recorrencia(p_recorrencia uuid, p_a_partir date)
returns integer language plpgsql set search_path = '' as $$
declare
  v_ini date;
  v_n   integer;
  v_cod text;
  v_msg text;
  v_ctx text;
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
  begin
    update public.recorrencia set vigencia_fim = greatest(p_a_partir, v_ini)
    where id = p_recorrencia and (vigencia_fim is null or vigencia_fim > p_a_partir);
    v_n := priv.refazer_dias(p_recorrencia, null, p_a_partir, false);
    set constraints all immediate;
  exception when others then
    get stacked diagnostics v_cod = returned_sqlstate, v_msg = message_text, v_ctx = pg_exception_context;
    if v_cod in ('22023', 'P0001', 'P0002', '42501') then
      raise;
    end if;
    raise exception 'Não deu para encerrar (erro %). Mande este print: %', v_cod,
      left(regexp_replace(v_msg || ' | ' || coalesce(v_ctx, ''), '\s+', ' ', 'g'), 400)
      using errcode = 'P0001';
  end;
  return v_n;
end $$;
