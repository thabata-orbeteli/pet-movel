-- Tata 20/12 (Claudia, T1 14): mudou de quinzenal para semanal a partir de 21/12 e o dia 21 seguiu "quinzenal" na Agenda.
-- Causa: o dia 21 já tinha sido mexido na Agenda (van, janela, pets...), e priv.refazer_dias só passava para a posição
-- nova os dias que ninguém mexeu. O mexido ficava preso à posição velha (encerrada) e o card mostrava a frequência dela.
-- Agora, ao mudar, os dias mexidos a partir da data também passam para a posição nova quando ela cai no dia fixo deles
-- (data_projetada). Só troca o vínculo: data, van, ordem, janela e pets que o Carlos ajustou ficam como estão.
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

    -- novo (20/12): dias mexidos pelo Carlos só trocam de posição (frequência certa no card), sem mexer no resto
    update public.atendimento a set recorrencia_id = v_nova.id
    where a.recorrencia_id = p_velha and a.data >= p_a_partir
      and a.data_projetada is not null and a.data_projetada >= p_a_partir
      and not exists (select 1 from _dias d where d.id = a.id)
      and public.recorrencia_cai_em(v_nova, a.data_projetada)
      and not exists (select 1 from public.atendimento b
                       where b.recorrencia_id = v_nova.id and b.data_projetada = a.data_projetada);
  end if;

  delete from public.atendimento a using _dias d where d.id = a.id and not d.fica;
  get diagnostics v_sairam = row_count;
  perform set_config('app.projetando', '', true);
  perform public.projetar_agenda(null, coalesce(p_nova, p_velha));
  return v_sairam;
end $function$
;
