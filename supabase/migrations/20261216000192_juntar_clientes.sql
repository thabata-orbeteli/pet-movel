-- 0192 · Juntar clientes repetidos e avisar antes de cadastrar de novo (Thábata 16/12)
-- "Thais · Domo Home T4 101" apareceu duas vezes. juntar_clientes(fica, sai) leva tudo do repetido para o que fica
-- (pets, contatos, agenda fixa, agendamentos, atendimentos, preços, faturas, caixa, extrato) e apaga o repetido.
-- Pet com o mesmo nome nos dois vira um só. Dia com atendimento nos dois: fica o que alguém mexeu (o projetado
-- intocado sai). Agenda fixa igual nos dois (mesma frequência e dia): a do repetido é encerrada.
-- clientes_parecidos(): usada pelo cadastro para perguntar "já existe?" antes de criar outro.

create function public.juntar_clientes(p_fica uuid, p_sai uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_emp    uuid := priv.empresa_id();
  r        record;
  v_pets   int := 0;
  v_dias   int := 0;
  v_recs   int := 0;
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
  if exists (select 1 from public.fatura a join public.fatura b on b.mes = a.mes
             where a.cliente_id = p_fica and b.cliente_id = p_sai) then
    raise exception 'Os dois clientes têm fatura no mesmo mês: junte as faturas antes' using errcode = '22023';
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
  update public.fatura set cliente_id = p_fica where cliente_id = p_sai;
  update public.extrato_regra set cliente_id = p_fica where cliente_id = p_sai;
  update public.extrato_cliente set cliente_id = p_fica where cliente_id = p_sai;

  delete from public.cliente where id = p_sai;
  perform set_config('app.projetando', '', true);
  perform priv.refazer_saldos(p_fica, '1900-01-01');
  return jsonb_build_object('pets_juntados', v_pets, 'dias_repetidos_tirados', v_dias, 'posicoes_encerradas', v_recs);
end $$;
revoke execute on function public.juntar_clientes(uuid, uuid) from public, anon;
grant execute on function public.juntar_clientes(uuid, uuid) to authenticated;

-- Clientes que parecem o mesmo de um cadastro novo: mesmo nome no mesmo lugar (condomínio + torre + apto, ou
-- rua + número + apto) ou o mesmo WhatsApp de um contato.
create function public.clientes_parecidos(p_nome text, p_condominio uuid, p_torre text, p_apto text,
                                          p_rua text, p_numero text, p_whatsapps text[])
returns table (id uuid, nome text, motivo text)
language sql stable security definer set search_path = '' as $$
  with n as (select priv.sem_acento_minusculo(coalesce(p_nome, '')) as nome,
                    lower(regexp_replace(coalesce(p_torre, ''), '\s', '', 'g')) as torre,
                    lower(regexp_replace(coalesce(p_apto, ''), '\s', '', 'g')) as apto,
                    priv.sem_acento_minusculo(coalesce(p_rua, '')) as rua,
                    lower(btrim(coalesce(p_numero, ''))) as numero)
  select c.id, c.nome,
         case when priv.sem_acento_minusculo(c.nome) = n.nome then 'mesmo nome e mesmo endereço'
              else 'mesmo endereço' end
  from public.cliente c, n
  where priv.is_admin() and c.empresa_id = priv.empresa_id() and c.ativo and n.nome <> ''
    and lower(regexp_replace(coalesce(c.apto, ''), '\s', '', 'g')) = n.apto
    and ((p_condominio is not null and c.condominio_id = p_condominio
          and lower(regexp_replace(coalesce(c.torre, ''), '\s', '', 'g')) = n.torre and n.apto <> '')
      or (p_condominio is null and c.condominio_id is null and n.rua <> '' and n.numero <> ''
          and priv.sem_acento_minusculo(coalesce(c.rua, '')) = n.rua and lower(btrim(coalesce(c.numero, ''))) = n.numero))
    and (priv.sem_acento_minusculo(c.nome) = n.nome
         or split_part(priv.sem_acento_minusculo(c.nome), ' ', 1) = split_part(n.nome, ' ', 1))
  union
  select c.id, c.nome, 'mesmo WhatsApp'
  from public.cliente c join public.contato k on k.cliente_id = c.id
  where priv.is_admin() and c.empresa_id = priv.empresa_id() and c.ativo and k.whatsapp = any (coalesce(p_whatsapps, '{}'))
  limit 10
$$;
revoke execute on function public.clientes_parecidos(text, uuid, text, text, text, text, text[]) from public, anon;
grant execute on function public.clientes_parecidos(text, uuid, text, text, text, text, text[]) to authenticated;

notify pgrst, 'reload schema';
