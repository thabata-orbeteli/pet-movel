-- U100 (Tata 22/12, prévia conferida e aprovada): clientes semanais que viraram duas posições quinzenais, uma A e C e
-- outra B e D, no MESMO dia da semana e com os MESMOS pets e serviços, voltam a ser UMA posição semanal.
-- Quem toma banho 2x por semana tem 2 semanais e não entra aqui (só quinzenais). Casos com dias ou pets diferentes
-- (a lista "conferir" da prévia) ficam como estão.
-- Como: as duas quinzenais terminam hoje (vigencia_fim exclusiva) e nasce uma semanal a partir de hoje, cópia da que
-- vale na próxima ocorrência do dia (van, ordem, janela, endereço) com os mesmos pets e serviços. Os dias já marcados
-- de hoje em diante só trocam de vínculo para a semanal: data, van, ordem, janela e pets que o Carlos mexeu ficam como
-- estão; nada é apagado. Depois, projeta o que faltar.
create function priv.juntar_quinzenais_em_semanal() returns int
language plpgsql set search_path = '' as $$
declare
  v_hoje date := priv.hoje();
  v_par  record;
  v_dia  date;
  v_base public.recorrencia;
  v_ac   public.recorrencia;
  v_bd   public.recorrencia;
  v_id   uuid;
  v_n    int := 0;
begin
  for v_par in
    with vigentes as (
      select r.id, r.cliente_id, r.dia_semana, r.quinzena,
             (select string_agg(ri.pet_id::text || ':' || ri.servico_id::text, ',' order by ri.pet_id, ri.servico_id)
                from public.recorrencia_item ri where ri.recorrencia_id = r.id) as itens
        from public.recorrencia r
       where r.frequencia = 'quinzenal' and (r.vigencia_fim is null or r.vigencia_fim > v_hoje)
    )
    select ac.id as ac, bd.id as bd
      from vigentes ac
      join vigentes bd on bd.cliente_id = ac.cliente_id and ac.quinzena = 'AC' and bd.quinzena = 'BD'
                      and bd.dia_semana = ac.dia_semana and bd.itens is not distinct from ac.itens
     where ac.itens is not null
       -- um par por cliente e dia (se houver mais de um, fica para conferir à mão)
       and (select count(*) from vigentes x where x.cliente_id = ac.cliente_id and x.dia_semana = ac.dia_semana) = 2
  loop
    select * into v_ac from public.recorrencia where id = v_par.ac;
    select * into v_bd from public.recorrencia where id = v_par.bd;
    -- próxima ocorrência do dia a partir de hoje; a quinzenal que cai nela dá van, ordem, janela e endereço
    v_dia := v_hoje + ((v_ac.dia_semana - extract(isodow from v_hoje)::int + 7) % 7);
    v_base := case when public.recorrencia_cai_em(v_bd, v_dia) and not public.recorrencia_cai_em(v_ac, v_dia)
                   then v_bd else v_ac end;

    update public.recorrencia set vigencia_fim = greatest(v_hoje, vigencia_inicio), updated_at = now()
     where id in (v_ac.id, v_bd.id);

    insert into public.recorrencia
      (empresa_id, cliente_id, frequencia, quinzena, semana_do_mes, dia_semana, van_id, posicao,
       janela_inicio, janela_fim, vigencia_inicio, endereco_id, endereco_avulso)
    values (v_base.empresa_id, v_base.cliente_id, 'semanal', null, null, v_base.dia_semana, v_base.van_id, v_base.posicao,
            v_base.janela_inicio, v_base.janela_fim, v_hoje, v_base.endereco_id, v_base.endereco_avulso)
    returning id into v_id;

    insert into public.recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id)
    select ri.empresa_id, v_id, ri.pet_id, ri.servico_id from public.recorrencia_item ri where ri.recorrencia_id = v_base.id;

    -- dias de hoje em diante: só o vínculo muda
    update public.atendimento set recorrencia_id = v_id
     where recorrencia_id in (v_ac.id, v_bd.id) and data_projetada >= v_hoje;

    perform set_config('app.projetar_desde', v_hoje::text, true);
    perform public.projetar_agenda(null, v_id);
    perform set_config('app.projetar_desde', '', true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function priv.juntar_quinzenais_em_semanal() from public, anon, authenticated;

select priv.juntar_quinzenais_em_semanal();
