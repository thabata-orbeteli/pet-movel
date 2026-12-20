-- Juntar clientes junta também a fatura do mesmo mês (Thábata 20/12)
-- "Peço para juntar dois clientes, ele pede para juntar a fatura, coloco ok e não junta." A 0192 recusava juntar quando
-- os dois tinham fatura no mesmo mês ("junte as faturas antes"), mas o app não tem como juntar faturas: ficava sem saída.
-- Agora juntar_clientes junta essas faturas sozinho (passo 6): a fatura de quem fica recebe os pagamentos e os ajustes
-- do repetido e é recalculada com os atendimentos dos dois; a do repetido é apagada. Se a de quem fica já tinha sido
-- enviada e o valor mudou, aparece o aviso de reenviar, como em qualquer mudança. Mês fechado continua recusado
-- (os atendimentos não mudam de cliente num mês fechado).

create or replace function public.juntar_clientes(p_fica uuid, p_sai uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_emp    uuid := priv.empresa_id();
  r        record;
  v_pets   int := 0;
  v_dias   int := 0;
  v_recs   int := 0;
  v_fats   int := 0;
  v_meses  date[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_fica is null or p_sai is null or p_fica = p_sai then
    raise exception 'Escolha dois clientes diferentes' using errcode = '22023';
  end if;
  if (select count(*) from public.cliente where id in (p_fica, p_sai) and empresa_id = v_emp) <> 2 then
    raise exception 'Cliente não encontrado' using errcode = 'P0002';
  end if;
  -- não marca os dias como "mexidos pelo Carlos" (marcar_alterado) nem refaz plano
  perform set_config('app.projetando', 'sim', true);

  -- 1. pets: mesmo nome (sem acento e maiúsculas) vira o pet de quem fica
  for r in
    select s.id as sai, (select f.id from public.pet f where f.cliente_id = p_fica
                          and priv.sem_acento_minusculo(f.nome) = priv.sem_acento_minusculo(s.nome)
                          order by f.created_at limit 1) as fica
    from public.pet s where s.cliente_id = p_sai
  loop
    if r.fica is null then
      update public.pet set cliente_id = p_fica where id = r.sai;
    else
      delete from public.preco_cliente x where x.pet_id = r.sai
        and exists (select 1 from public.preco_cliente y where y.cliente_id = p_fica and y.pet_id = r.fica and y.servico_id = x.servico_id);
      update public.preco_cliente set pet_id = r.fica where pet_id = r.sai;
      delete from public.recorrencia_item x where x.pet_id = r.sai
        and exists (select 1 from public.recorrencia_item y where y.recorrencia_id = x.recorrencia_id and y.pet_id = r.fica and y.servico_id = x.servico_id);
      update public.recorrencia_item set pet_id = r.fica where pet_id = r.sai;
      delete from public.atendimento_item x where x.pet_id = r.sai
        and exists (select 1 from public.atendimento_item y where y.atendimento_id = x.atendimento_id and y.pet_id = r.fica and y.servico_id = x.servico_id);
      update public.atendimento_item set pet_id = r.fica where pet_id = r.sai;
      delete from public.comissao x where x.pet_id = r.sai
        and exists (select 1 from public.comissao y where y.atendimento_id = x.atendimento_id and y.pet_id = r.fica and y.tipo_comissao_id = x.tipo_comissao_id);
      update public.comissao set pet_id = r.fica where pet_id = r.sai;
      delete from public.pet where id = r.sai;
      v_pets := v_pets + 1;
    end if;
  end loop;

  -- 2. contatos: o mesmo WhatsApp já existe em quem fica = repetido; principal continua sendo o de quem fica
  delete from public.contato s where s.cliente_id = p_sai
    and exists (select 1 from public.contato f where f.cliente_id = p_fica and f.whatsapp = s.whatsapp);
  update public.contato s set
    principal_paga = s.principal_paga and not exists (select 1 from public.contato f where f.cliente_id = p_fica and f.principal_paga),
    principal_agenda = s.principal_agenda and not exists (select 1 from public.contato f where f.cliente_id = p_fica and f.principal_agenda),
    principal_leva_busca = s.principal_leva_busca and not exists (select 1 from public.contato f where f.cliente_id = p_fica and f.principal_leva_busca)
  where s.cliente_id = p_sai;
  update public.contato set cliente_id = p_fica where cliente_id = p_sai;

  -- 3. endereços extras (nome repetido ganha " (2)"), preços, NF, mensal, viagens
  update public.endereco_cliente s set nome = left(btrim(s.nome), 36) || ' (2)'
  where s.cliente_id = p_sai and s.ativo
    and exists (select 1 from public.endereco_cliente f where f.cliente_id = p_fica and f.ativo and lower(btrim(f.nome)) = lower(btrim(s.nome)));
  update public.endereco_cliente set cliente_id = p_fica where cliente_id = p_sai;
  delete from public.preco_cliente x where x.cliente_id = p_sai
    and exists (select 1 from public.preco_cliente y where y.cliente_id = p_fica and y.pet_id is not distinct from x.pet_id and y.servico_id = x.servico_id);
  update public.preco_cliente set cliente_id = p_fica where cliente_id = p_sai;
  delete from public.cliente_nf where cliente_id = p_sai and exists (select 1 from public.cliente_nf where cliente_id = p_fica);
  update public.cliente_nf set cliente_id = p_fica where cliente_id = p_sai;
  delete from public.cliente_mensal where cliente_id = p_sai and exists (select 1 from public.cliente_mensal where cliente_id = p_fica);
  update public.cliente_mensal set cliente_id = p_fica where cliente_id = p_sai;
  update public.viagem_cliente set cliente_id = p_fica where cliente_id = p_sai;

  -- 4. agenda fixa igual nos dois: a do repetido é encerrada (os dias dela que ninguém mexeu saem no passo 5)
  update public.recorrencia s set vigencia_fim = s.vigencia_inicio
  where s.cliente_id = p_sai and (s.vigencia_fim is null or s.vigencia_fim > s.vigencia_inicio)
    and exists (select 1 from public.recorrencia f where f.cliente_id = p_fica
                and f.frequencia = s.frequencia and f.dia_semana = s.dia_semana
                and f.quinzena is not distinct from s.quinzena and f.semana_do_mes is not distinct from s.semana_do_mes
                and (f.vigencia_fim is null or f.vigencia_fim > f.vigencia_inicio));
  get diagnostics v_recs = row_count;
  update public.recorrencia set cliente_id = p_fica where cliente_id = p_sai;

  -- 5. o mesmo dia nos dois: sai o agendado projetado que ninguém mexeu (do repetido, se os dois estão intocados)
  with dia as (
    select a.id, a.cliente_id, a.data,
           (a.origem = 'projetado' and not a.alterado_manualmente and a.situacao = 'agendado'
            and a.hora_no_local is null and a.hora_iniciado is null
            and not exists (select 1 from public.atendimento_evento e where e.atendimento_id = a.id)) as intocado
    from public.atendimento a
    where a.cliente_id in (p_fica, p_sai) and a.situacao <> 'cancelado'
  ), sobra as (
    select d.id from dia d
    where d.intocado
      and exists (select 1 from dia o where o.data = d.data and o.id <> d.id and o.cliente_id <> d.cliente_id
                  and (not o.intocado or d.cliente_id = p_sai))
  )
  delete from public.atendimento a using sobra s where a.id = s.id;
  get diagnostics v_dias = row_count;

  update public.atendimento set cliente_id = p_fica where cliente_id = p_sai;
  update public.pedido_encaixe set cliente_id = p_fica where cliente_id = p_sai;
  update public.movimento_caixa set cliente_id = p_fica where cliente_id = p_sai;
  -- 6. fatura no mesmo mês nos dois (Thábata 20/12): vira a de quem fica. Pagamentos e ajustes do repetido passam
  --    para ela, o aviso "reenviar" aberto do repetido sai (o de quem fica se refaz sozinho) e o total é recalculado
  --    com os atendimentos dos dois. Link, envio e situação continuam os da fatura de quem fica.
  perform pg_advisory_xact_lock(hashtextextended('faturas:' || v_emp::text, 0));
  for r in
    select f.id as fica, s.id as sai, f.mes from public.fatura f join public.fatura s on s.mes = f.mes
    where f.cliente_id = p_fica and s.cliente_id = p_sai
  loop
    update public.pagamento set fatura_id = r.fica where fatura_id = r.sai;
    update public.fatura_ajuste set fatura_id = r.fica where fatura_id = r.sai;
    delete from public.aviso where fatura_id = r.sai and tipo = 'fatura_reenviar' and resolvido_em is null;
    update public.aviso set fatura_id = r.fica where fatura_id = r.sai;
    delete from public.fatura where id = r.sai;
    v_meses := v_meses || r.mes;
    v_fats := v_fats + 1;
  end loop;
  update public.fatura set cliente_id = p_fica where cliente_id = p_sai;
  if v_fats > 0 then
    update public.fatura f set ajustes = priv.ajustes_fatura(f.empresa_id, f.cliente_id, f.mes)
    where f.cliente_id = p_fica and f.mes = any (v_meses);
    -- força o recálculo (recalcular_fatura só grava quando muda): total, sem preço e bloqueio pela regra de sempre
    update public.fatura set total = 0, sem_preco = 0, bloqueada = not bloqueada
    where cliente_id = p_fica and mes = any (v_meses);
    for r in select unnest(v_meses) as mes loop
      perform priv.recalcular_fatura(v_emp, p_fica, r.mes);
    end loop;
  end if;
  update public.extrato_regra set cliente_id = p_fica where cliente_id = p_sai;
  update public.extrato_cliente set cliente_id = p_fica where cliente_id = p_sai;

  delete from public.cliente where id = p_sai;
  perform set_config('app.projetando', '', true);
  perform priv.refazer_saldos(p_fica, '1900-01-01');
  update public.fatura f set situacao = priv.calcular_situacao(f)
  where f.cliente_id = p_fica and f.situacao is distinct from priv.calcular_situacao(f);
  return jsonb_build_object('pets_juntados', v_pets, 'dias_repetidos_tirados', v_dias, 'posicoes_encerradas', v_recs,
                            'faturas_juntadas', v_fats);
end $$;
notify pgrst, 'reload schema';
