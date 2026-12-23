-- Todo aviso some (ou se atualiza) sozinho quando o motivo dele acaba (Thábata 23/12: arrumou um cadastro repetido e a
-- notificação continuou; "sempre que uma coisa que ele notifica for resolvida, tem que atualizar e tirar").
--
-- 1. "Parece erro" (cadastro repetido, cliente 2x no dia, dia sem finalizar, valor estranho, cadastro incompleto de
--    amanhã, cobrança parada): antes só nasciam. As regras não mudam, só saíram do insert para uma consulta: o mesmo
--    cálculo cria o que falta, corrige o texto (ex.: "3 atendimentos" vira "1") e apaga o que já não vale. Apagar, e não
--    marcar como visto, deixa o aviso voltar se o problema voltar. O "Está certo" do Carlos fica guardado e não volta.
-- 2. Os outros que não fechavam sozinhos: caixa que não bateu, movimento em caixa fechado, caixa seguinte, zona azul,
--    ponto fora de ordem, ponto fora da escala, licenciamento, rotina não feita, semana negativa, e zona azul e
--    sem preço de atendimento cancelado ou excluído. Fecham com resolvido_em sem resolvido_por (= o sistema fechou, 20261223120000).
-- Já fechavam: sem preço, escala diferente, contas, cartão, multas, reenviar fatura, caixa anterior, pedido da equipe,
-- rotina sem resposta. Ficam para o Carlos marcar, porque só ele sabe se resolveu: observação da van, anotação do pet,
-- problema, conflito, recebimento a conferir, comissão a conferir e porte de filhote.

-- ---------------------------------------------------------------- 1. parece erro
create function priv.clientes_repetidos(p_empresa uuid)
returns table (a uuid, b uuid, nome_a text, nome_b text, motivo text)
language sql stable set search_path = '' as $$
  -- mesmo endereço (condomínio + torre + apto, ou rua + número) com o mesmo nome ou primeiro nome; ou mesmo WhatsApp
  with c as (
    select c.id, c.nome, c.condominio_id, priv.sem_acento_minusculo(c.nome) as nome_n,
           lower(regexp_replace(coalesce(c.torre, ''), '\s', '', 'g')) as torre,
           lower(regexp_replace(coalesce(c.apto, ''), '\s', '', 'g')) as apto,
           priv.sem_acento_minusculo(coalesce(c.rua, '')) as rua, lower(btrim(coalesce(c.numero, ''))) as numero
    from public.cliente c where c.empresa_id = p_empresa and c.ativo
  ), pares as (
    select a.id as a, b.id as b, a.nome as nome_a, b.nome as nome_b, 'mesmo endereço' as motivo
    from c a join c b on a.id < b.id and a.apto = b.apto
     and ((a.condominio_id is not null and a.condominio_id = b.condominio_id and a.torre = b.torre and a.apto <> '')
       or (a.condominio_id is null and b.condominio_id is null and a.rua <> '' and a.numero <> ''
           and a.rua = b.rua and a.numero = b.numero))
     and (a.nome_n = b.nome_n or split_part(a.nome_n, ' ', 1) = split_part(b.nome_n, ' ', 1))
    union
    select a.id, b.id, a.nome, b.nome, 'mesmo WhatsApp'
    from c a join public.contato ka on ka.cliente_id = a.id
    join public.contato kb on kb.whatsapp = ka.whatsapp and kb.cliente_id <> a.id
    join c b on b.id = kb.cliente_id and a.id < b.id
  ), um as (
    select distinct on (a, b) * from pares order by a, b, motivo
  )
  select um.a, um.b, um.nome_a, um.nome_b, um.motivo from um
$$;
revoke execute on function priv.clientes_repetidos(uuid) from public, anon, authenticated;

create function priv.avisos_parece_erro(p_empresa uuid, p_desde date)
returns table (tipo text, data date, texto text, chave text, link text, atendimento_id uuid, fatura_id uuid)
language sql stable set search_path = '' as $$
  -- 1. cliente possivelmente repetido (regra em priv.clientes_repetidos)
  select x.tipo, null::date, x.texto, x.chave, x.link, null::uuid, null::uuid
  from (
    select 'parece_cliente_repetido',
           format('Cliente repetido? %s e %s (%s). Se for a mesma pessoa, junte na ficha em "Cadastro repetido?".',
                  um.nome_a, um.nome_b, um.motivo),
           um.a || '|' || um.b, '/admin/clientes/' || um.a
    from priv.clientes_repetidos(p_empresa) um
  ) x (tipo, texto, chave, link)
  union all
  select x.tipo, x.data, x.texto, x.chave, x.link, null::uuid, null::uuid
  from (
    -- 2. agendamento possivelmente duplicado: o mesmo cliente mais de uma vez no mesmo dia (não cancelados)
    select 'parece_agendamento_duplo', a.data,
           format('%s está %s vezes na agenda de %s. Confira se é isso mesmo ou cancele um.',
                  c.nome, count(*), to_char(a.data, 'DD/MM')),
           a.cliente_id || '|' || a.data, '/admin?dia=' || a.data
    from public.atendimento a join public.cliente c on c.id = a.cliente_id
    where a.empresa_id = p_empresa and a.situacao <> 'cancelado' and a.data between p_desde and priv.hoje() + 14
    group by a.cliente_id, c.nome, a.data
    having count(*) > 1
  ) x (tipo, data, texto, chave, link)
  union all
  select x.tipo, x.data, x.texto, x.chave, x.link, null::uuid, null::uuid
  from (
    -- 3. dia que já passou com atendimento sem finalizar: um aviso por dia
    select 'parece_nao_finalizado', a.data,
           case when count(*) = 1 then format('1 atendimento de %s ainda não foi finalizado nem cancelado.', to_char(a.data, 'DD/MM'))
                else format('%s atendimentos de %s ainda não foram finalizados nem cancelados.', count(*), to_char(a.data, 'DD/MM')) end,
           a.data::text, '/admin?dia=' || a.data
    from public.atendimento a
    where a.empresa_id = p_empresa and a.situacao in ('agendado', 'em_andamento') and a.data >= p_desde and a.data < priv.hoje()
    group by a.data
  ) x (tipo, data, texto, chave, link)
  union all
  select x.tipo, x.data, x.texto, x.chave, x.link, x.atendimento_id, null::uuid
  from (
    -- 4. valor fora do comum: o do dia passou do dobro ou ficou abaixo da metade do preço que o app trouxe
    select 'parece_valor_estranho', a.data,
           format('Valor diferente em %s (%s): %s · %s ficou R$ %s; o preço era R$ %s. Confira se foi digitado certo.',
                  c.nome, to_char(a.data, 'DD/MM'), p.nome, s.nome,
                  replace(to_char(v.valor, 'FM999999990.00'), '.', ','), replace(to_char(v.valor_original, 'FM999999990.00'), '.', ',')),
           v.id::text, '/admin?dia=' || a.data, a.id
    from public.atendimento_item_valor v
    join public.atendimento_item i on i.id = v.atendimento_item_id
    join public.atendimento a on a.id = i.atendimento_id
    join public.cliente c on c.id = a.cliente_id
    join public.pet p on p.id = i.pet_id
    join public.servico s on s.id = i.servico_id
    where v.empresa_id = p_empresa and a.data >= p_desde and a.situacao = 'finalizado'
      and v.valor_original > 0 and (v.valor > v.valor_original * 2 or v.valor < v.valor_original / 2)
  ) x (tipo, data, texto, chave, link, atendimento_id)
  union all
  select x.tipo, x.data, x.texto, x.chave, x.link, null::uuid, null::uuid
  from (
    -- 5. cadastro incompleto (sem WhatsApp, sem endereço ou com pet sem nome, "Pet 1") de quem é atendido amanhã:
    --    um aviso só por dia, com os nomes, para não encher o sino
    select 'parece_cadastro_incompleto', priv.hoje() + 1,
           format('Amanhã (%s), %s com cadastro incompleto: %s.', to_char(priv.hoje() + 1, 'DD/MM'),
                  case when count(*) = 1 then '1 cliente' else count(*) || ' clientes' end,
                  string_agg(x.nome || ' (falta ' || array_to_string(x.falta, ', ') || ')', '; ' order by x.nome)),
           (priv.hoje() + 1)::text, '/admin?dia=' || (priv.hoje() + 1)
    from (
      select c.id, c.nome, array_remove(array[
               case when not exists (select 1 from public.contato k where k.cliente_id = c.id and btrim(k.whatsapp) <> '')
                    then 'WhatsApp' end,
               case when c.completar_endereco or (c.condominio_id is null and (nullif(btrim(c.rua), '') is null
                                                                               or nullif(btrim(c.numero), '') is null))
                    then 'endereço' end,
               case when exists (select 1 from public.pet p where p.cliente_id = c.id and p.ativo and p.nome ~* '^\s*pet\s*[0-9]*\s*$')
                    then 'nome do pet' end], null) as falta
      from public.cliente c
      where c.empresa_id = p_empresa
        and exists (select 1 from public.atendimento a where a.cliente_id = c.id and a.data = priv.hoje() + 1
                    and a.situacao <> 'cancelado')
    ) x
    where cardinality(x.falta) > 0
    having count(*) > 0
  ) x (tipo, data, texto, chave, link)
  union all
  select x.tipo, null::date, x.texto, x.chave, x.link, null::uuid, x.fatura_id
  from (
    -- 6. cobrança pronta e não enviada há mais de 3 dias, contando só depois que o mês dela acabou
    --    (Thábata 19/12: no mês em andamento não é erro). Cobrança antecipada conta desde que foi criada.
    select 'parece_fatura_parada',
           format('A cobrança de %s (%s) está pronta há %s dias e não foi enviada.', x.nome, to_char(x.mes, 'MM/YYYY'),
                  priv.hoje() - x.desde),
           x.id::text, '/admin/faturas/' || x.id, x.id
    from (
      select f.id, f.mes, c.nome,
             case when f.antecipada_ate is not null then (f.created_at at time zone 'America/Sao_Paulo')::date
                  else greatest((f.created_at at time zone 'America/Sao_Paulo')::date,
                                (f.mes + interval '1 month')::date) end as desde
      from public.fatura f join public.cliente c on c.id = f.cliente_id
      where f.empresa_id = p_empresa and f.situacao = 'pronta' and f.enviada_em is null and not f.bloqueada and f.total > 0
    ) x
    where x.desde < priv.hoje() - 3
  ) x (tipo, texto, chave, link, fatura_id)
$$;
revoke execute on function priv.avisos_parece_erro(uuid, date) from public, anon, authenticated;

-- Confere os avisos abertos desses tipos: apaga os que já não valem e corrige o texto dos que mudaram.
create function priv.refazer_avisos_parece(p_empresa uuid, p_tipos text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje  date := priv.hoje();
  v_desde date;
  v_n     integer;
  v_k     integer;
begin
  if not exists (select 1 from public.aviso where empresa_id = p_empresa and tipo = any (p_tipos) and resolvido_em is null) then
    return 0;
  end if;
  select greatest(coalesce(e.dados_reais_desde, v_hoje - 60), v_hoje - 60) into v_desde
  from public.empresa e where e.id = p_empresa;
  -- fora do período conferido (antes de v_desde, ou cadastro incompleto de um dia que já não é amanhã) não dá para
  -- saber por aqui: ficam como estão
  delete from public.aviso v
  where v.empresa_id = p_empresa and v.tipo = any (p_tipos) and v.resolvido_em is null and v.chave is not null
    and (v.data is null or v.data >= v_desde)
    and (v.tipo <> 'parece_cadastro_incompleto' or v.data = v_hoje + 1)
    and not exists (select 1 from priv.avisos_parece_erro(p_empresa, v_desde) n
                    where n.tipo = any (p_tipos) and n.tipo = v.tipo and n.chave = v.chave);
  get diagnostics v_n = row_count;
  update public.aviso v set texto = n.texto
  from priv.avisos_parece_erro(p_empresa, v_desde) n
  where v.empresa_id = p_empresa and v.tipo = any (p_tipos) and v.resolvido_em is null
    and n.tipo = any (p_tipos) and n.tipo = v.tipo and n.chave = v.chave and v.texto is distinct from n.texto;
  get diagnostics v_k = row_count;
  return v_n + v_k;
end $$;
revoke execute on function priv.refazer_avisos_parece(uuid, text[]) from public, anon, authenticated;

create or replace function priv.gerar_avisos_parece_erro(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_desde date;
  v_n     integer;
  v_k     integer;
begin
  select greatest(coalesce(e.dados_reais_desde, priv.hoje() - 60), priv.hoje() - 60) into v_desde
  from public.empresa e where e.id = p_empresa;
  if v_desde is null then
    return 0;
  end if;
  v_n := priv.refazer_avisos_parece(p_empresa, array['parece_cliente_repetido', 'parece_agendamento_duplo',
    'parece_nao_finalizado', 'parece_valor_estranho', 'parece_cadastro_incompleto', 'parece_fatura_parada']);
  insert into public.aviso (empresa_id, tipo, data, texto, chave, link, atendimento_id, fatura_id)
  select p_empresa, n.tipo, n.data, n.texto, n.chave, n.link, n.atendimento_id, n.fatura_id
  from priv.avisos_parece_erro(p_empresa, v_desde) n
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count;
  return v_n + v_k;   -- criados + tirados + corrigidos: a tela recarrega quando algo mudou
end $$;

-- Na hora em que se arruma, sem esperar alguém abrir a Agenda.
create function priv.ficha_mudou_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid;
begin
  for v_emp in select distinct v.empresa_id from public.aviso v
               where v.tipo in ('parece_cliente_repetido', 'parece_cadastro_incompleto') and v.resolvido_em is null loop
    perform priv.refazer_avisos_parece(v_emp, array['parece_cliente_repetido', 'parece_cadastro_incompleto']);
  end loop;
  return null;
end $$;
create trigger trg_ficha_mudou_avisos after update or delete on public.cliente
  for each statement execute function priv.ficha_mudou_avisos();
create trigger trg_ficha_mudou_avisos after insert or update or delete on public.contato
  for each statement execute function priv.ficha_mudou_avisos();
create trigger trg_ficha_mudou_avisos after update or delete on public.pet
  for each statement execute function priv.ficha_mudou_avisos();

create function priv.atendimento_mudou_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- só refaz a conta se existe aviso aberto justamente do cliente ou do dia que mudou
  if exists (select 1 from public.aviso v where v.empresa_id = old.empresa_id and v.resolvido_em is null
             and ((v.tipo = 'parece_agendamento_duplo' and v.chave = old.cliente_id || '|' || old.data)
               or (v.tipo in ('parece_nao_finalizado', 'parece_cadastro_incompleto') and v.chave = old.data::text)
               or (v.tipo = 'parece_valor_estranho' and v.atendimento_id = old.id))) then
    perform priv.refazer_avisos_parece(old.empresa_id, array['parece_agendamento_duplo', 'parece_nao_finalizado',
                                                             'parece_cadastro_incompleto', 'parece_valor_estranho']);
  end if;
  if tg_op = 'UPDATE' then
    -- zona azul: o pet voltou ou o atendimento caiu, a van já não precisa dela. Sem preço: cancelado não se cobra.
    update public.aviso v set resolvido_em = now()
    where v.atendimento_id = new.id and v.resolvido_em is null
      and ((v.tipo = 'zona_azul' and (new.hora_entregue is not null or new.situacao = 'cancelado'))
        or (v.tipo = 'sem_preco' and new.situacao = 'cancelado'));
  end if;
  return null;
end $$;
create trigger trg_atendimento_mudou_avisos after update of situacao, data, cliente_id, hora_entregue on public.atendimento
  for each row when (old.situacao is distinct from new.situacao or old.data is distinct from new.data
                  or old.cliente_id is distinct from new.cliente_id or old.hora_entregue is distinct from new.hora_entregue)
  execute function priv.atendimento_mudou_avisos();
create trigger trg_atendimento_excluido_avisos after delete on public.atendimento
  for each row execute function priv.atendimento_mudou_avisos();

-- Excluído: sem preço, zona azul e valor estranho não têm mais o que pedir. Os outros (conflito, recado, recebimento)
-- continuam no sino, como sempre foi (teste 023): o Carlos precisa saber.
create function priv.atendimento_excluido_tira_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.aviso where atendimento_id = old.id and resolvido_em is null
    and tipo in ('sem_preco', 'zona_azul', 'parece_valor_estranho');
  return old;
end $$;
create trigger trg_atendimento_excluido_tira_avisos before delete on public.atendimento
  for each row execute function priv.atendimento_excluido_tira_avisos();

create function priv.valor_mudou_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.aviso v where v.empresa_id = old.empresa_id and v.tipo = 'parece_valor_estranho'
             and v.chave = old.id::text and v.resolvido_em is null) then
    perform priv.refazer_avisos_parece(old.empresa_id, array['parece_valor_estranho']);
  end if;
  return null;
end $$;
create trigger trg_valor_mudou_avisos after update or delete on public.atendimento_item_valor
  for each row execute function priv.valor_mudou_avisos();

create function priv.fatura_mudou_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.aviso v where v.fatura_id = new.id and v.tipo = 'parece_fatura_parada'
             and v.resolvido_em is null) then
    perform priv.refazer_avisos_parece(new.empresa_id, array['parece_fatura_parada']);
  end if;
  return null;
end $$;
create trigger trg_fatura_mudou_avisos after update on public.fatura
  for each row execute function priv.fatura_mudou_avisos();

-- ---------------------------------------------------------------- 2. os outros
create function priv.caixa_mudou_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fechado_em is not null then
    -- "não bateu, ficou aberto para você revisar e fechar": fechou
    update public.aviso set resolvido_em = now()
    where tipo = 'caixa_diferenca' and van_id = new.van_id and data = new.data and resolvido_em is null;
  else
    -- reaberto: o movimento de depois do fechamento entra no saldo, e o saldo inicial se refaz
    update public.aviso v set resolvido_em = now()
    where v.van_id = new.van_id and v.resolvido_em is null
      and ((v.tipo = 'caixa_fechado' and v.data = new.data)
        or (v.tipo = 'caixa_seguinte_desatualizado' and v.data < new.data
            and not exists (select 1 from public.caixa_van c
                            where c.van_id = new.van_id and c.data > v.data and c.data < new.data)));
  end if;
  return null;
end $$;
create trigger trg_caixa_mudou_avisos after update of fechado_em on public.caixa_van
  for each row when ((old.fechado_em is null) <> (new.fechado_em is null))
  execute function priv.caixa_mudou_avisos();

create function priv.ponto_corrigido_fecha_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso v set resolvido_em = now()
  where v.empresa_id = new.empresa_id and v.tipo = 'ponto_conferir' and v.data = new.data and v.resolvido_em is null
    and strpos(v.texto, 'Ponto de ' || (select p.nome from public.prestador p where p.id = new.prestador_id) || ' em ') = 1;
  return null;
end $$;
create trigger trg_ponto_corrigido_fecha_aviso after update of corrigido_em on public.ponto
  for each row when (new.corrigido_em is distinct from old.corrigido_em) execute function priv.ponto_corrigido_fecha_aviso();

create function priv.escala_nova_fecha_aviso_ponto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso v set resolvido_em = now()
  where v.empresa_id = new.empresa_id and v.tipo = 'ponto_fora_escala' and v.van_id = new.van_id and v.data = new.data
    and v.resolvido_em is null
    and strpos(v.texto, ' marcou o ponto de ' || (select p.nome from public.prestador p where p.id = new.prestador_id) || ' em ') > 0;
  return null;
end $$;
create trigger trg_escala_nova_fecha_aviso_ponto after insert or update of prestador_id, van_id, data on public.escala
  for each row execute function priv.escala_nova_fecha_aviso_ponto();

create function priv.licenciamento_fecha_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso v set resolvido_em = now()
  where v.van_id = new.id and v.tipo in ('licenciamento_mes', 'licenciamento_semana') and v.resolvido_em is null
    and (not new.ativa or v.data is distinct from new.vencimento_licenciamento);
  return null;
end $$;
create trigger trg_licenciamento_fecha_aviso after update of vencimento_licenciamento, ativa on public.van
  for each row execute function priv.licenciamento_fecha_aviso();

-- "Não fiz" e depois "Fiz" na mesma tarefa e dia (o aviso do "não fiz" tem o mesmo id da resposta)
create function priv.rotina_feita_fecha_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso v set resolvido_em = now()
  where v.tipo = 'rotina_nao_fiz' and v.resolvido_em is null
    and v.id in (select r.id from public.rotina_registro r
                 where r.tarefa_id = new.tarefa_id and r.van_id = new.van_id and r.data = new.data and not r.feito);
  return null;
end $$;
create trigger trg_rotina_feita_fecha_aviso after insert on public.rotina_registro
  for each row when (new.feito) execute function priv.rotina_feita_fecha_aviso();

create function priv.semana_desmarcada_fecha_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso v set resolvido_em = now()
  where v.empresa_id = new.empresa_id and v.tipo = 'semana_negativa' and v.data = new.semana + 5 and v.resolvido_em is null
    and strpos(v.texto, ' de ' || (select p.nome from public.prestador p where p.id = new.prestador_id) || ' fechou negativa') > 0;
  return null;
end $$;
create trigger trg_semana_desmarcada_fecha_aviso after update of pago_em on public.semana_pagamento
  for each row when (old.pago_em is not null and new.pago_em is null) execute function priv.semana_desmarcada_fecha_aviso();

revoke execute on function priv.ficha_mudou_avisos(), priv.atendimento_mudou_avisos(), priv.atendimento_excluido_tira_avisos(),
  priv.valor_mudou_avisos(), priv.fatura_mudou_avisos(), priv.caixa_mudou_avisos(), priv.ponto_corrigido_fecha_aviso(),
  priv.escala_nova_fecha_aviso_ponto(), priv.licenciamento_fecha_aviso(), priv.rotina_feita_fecha_aviso(),
  priv.semana_desmarcada_fecha_aviso() from public, anon, authenticated;

-- ---------------------------------------------------------------- 3. limpa agora os que ficaram para trás
do $$
declare v_emp uuid;
begin
  for v_emp in select id from public.empresa loop
    perform priv.gerar_avisos_parece_erro(v_emp);
  end loop;
end $$;
update public.aviso v set resolvido_em = now()
where v.resolvido_em is null and (
  (v.tipo = 'caixa_diferenca' and exists (select 1 from public.caixa_van c where c.van_id = v.van_id and c.data = v.data
                                          and c.fechado_em > v.created_at))
  or (v.tipo = 'caixa_fechado' and exists (select 1 from public.caixa_van c where c.van_id = v.van_id and c.data = v.data
                                           and c.reaberto_em > v.created_at))
  or (v.tipo in ('zona_azul', 'sem_preco') and exists (select 1 from public.atendimento a where a.id = v.atendimento_id
        and (a.situacao = 'cancelado' or (v.tipo = 'zona_azul' and a.hora_entregue is not null))))
  or (v.tipo = 'ponto_conferir' and exists (select 1 from public.ponto po join public.prestador p on p.id = po.prestador_id
        where po.empresa_id = v.empresa_id and po.data = v.data and po.corrigido_em > v.created_at
          and strpos(v.texto, 'Ponto de ' || p.nome || ' em ') = 1))
  or (v.tipo = 'ponto_fora_escala' and exists (select 1 from public.escala e join public.prestador p on p.id = e.prestador_id
        where e.van_id = v.van_id and e.data = v.data and strpos(v.texto, ' marcou o ponto de ' || p.nome || ' em ') > 0))
  or (v.tipo in ('licenciamento_mes', 'licenciamento_semana') and exists (select 1 from public.van x where x.id = v.van_id
        and (not x.ativa or v.data is distinct from x.vencimento_licenciamento)))
  or (v.tipo = 'rotina_nao_fiz' and exists (select 1 from public.rotina_registro n join public.rotina_registro f
        on f.tarefa_id = n.tarefa_id and f.van_id = n.van_id and f.data = n.data and f.feito where n.id = v.id and not n.feito)));

notify pgrst, 'reload schema';
