-- Aviso "cobrança pronta e não enviada" (Thábata 19/12): só depois que o mês da cobrança acabou.
-- Antes, a cobrança do mês em andamento (ex.: criada pelo "Cliente pagou agora" na van) virava aviso
-- 3 dias depois de criada. Agora os 3 dias contam a partir do dia 1º do mês seguinte; a cobrança
-- antecipada (feita de propósito antes do fim do mês) segue contando desde que foi criada.

create or replace function priv.gerar_avisos_parece_erro(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje  date := priv.hoje();
  v_desde date;
  v_n     integer := 0;
  v_k     integer;
begin
  select greatest(coalesce(e.dados_reais_desde, v_hoje - 60), v_hoje - 60) into v_desde
  from public.empresa e where e.id = p_empresa;
  if v_desde is null then
    return 0;
  end if;

  -- 1. cliente possivelmente repetido: mesmo endereço (condomínio + torre + apto, ou rua + número) com o mesmo
  --    nome ou primeiro nome; ou mesmo WhatsApp (mesma regra de clientes_parecidos, 0192)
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
  insert into public.aviso (empresa_id, tipo, texto, chave, link)
  select p_empresa, 'parece_cliente_repetido',
         format('Cliente repetido? %s e %s (%s). Se for a mesma pessoa, junte na ficha em "Cadastro repetido?".',
                um.nome_a, um.nome_b, um.motivo),
         um.a || '|' || um.b, '/admin/clientes/' || um.a
  from um
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- 2. agendamento possivelmente duplicado: o mesmo cliente mais de uma vez no mesmo dia (não cancelados)
  insert into public.aviso (empresa_id, tipo, data, texto, chave, link)
  select p_empresa, 'parece_agendamento_duplo', a.data,
         format('%s está %s vezes na agenda de %s. Confira se é isso mesmo ou cancele um.',
                c.nome, count(*), to_char(a.data, 'DD/MM')),
         a.cliente_id || '|' || a.data, '/admin?dia=' || a.data
  from public.atendimento a join public.cliente c on c.id = a.cliente_id
  where a.empresa_id = p_empresa and a.situacao <> 'cancelado' and a.data between v_desde and v_hoje + 14
  group by a.cliente_id, c.nome, a.data
  having count(*) > 1
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- 3. dia que já passou com atendimento sem finalizar: um aviso por dia
  insert into public.aviso (empresa_id, tipo, data, texto, chave, link)
  select p_empresa, 'parece_nao_finalizado', a.data,
         case when count(*) = 1 then format('1 atendimento de %s ainda não foi finalizado nem cancelado.', to_char(a.data, 'DD/MM'))
              else format('%s atendimentos de %s ainda não foram finalizados nem cancelados.', count(*), to_char(a.data, 'DD/MM')) end,
         a.data::text, '/admin?dia=' || a.data
  from public.atendimento a
  where a.empresa_id = p_empresa and a.situacao in ('agendado', 'em_andamento') and a.data >= v_desde and a.data < v_hoje
  group by a.data
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- 4. valor fora do comum: o do dia passou do dobro ou ficou abaixo da metade do preço que o app trouxe
  insert into public.aviso (empresa_id, tipo, data, texto, chave, link, atendimento_id)
  select p_empresa, 'parece_valor_estranho', a.data,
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
  where v.empresa_id = p_empresa and a.data >= v_desde and a.situacao = 'finalizado'
    and v.valor_original > 0 and (v.valor > v.valor_original * 2 or v.valor < v.valor_original / 2)
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- 5. cadastro incompleto (sem WhatsApp, sem endereço ou com pet sem nome, "Pet 1") de quem é atendido amanhã:
  --    um aviso só por dia, com os nomes, para não encher o sino
  insert into public.aviso (empresa_id, tipo, data, texto, chave, link)
  select p_empresa, 'parece_cadastro_incompleto', v_hoje + 1,
         format('Amanhã (%s), %s com cadastro incompleto: %s.', to_char(v_hoje + 1, 'DD/MM'),
                case when count(*) = 1 then '1 cliente' else count(*) || ' clientes' end,
                string_agg(x.nome || ' (falta ' || array_to_string(x.falta, ', ') || ')', '; ' order by x.nome)),
         (v_hoje + 1)::text, '/admin?dia=' || (v_hoje + 1)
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
      and exists (select 1 from public.atendimento a where a.cliente_id = c.id and a.data = v_hoje + 1
                  and a.situacao <> 'cancelado')
  ) x
  where cardinality(x.falta) > 0
  having count(*) > 0
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  -- 6. cobrança pronta e não enviada há mais de 3 dias, contando só depois que o mês dela acabou
  --    (Thábata 19/12: no mês em andamento não é erro). Cobrança antecipada conta desde que foi criada.
  insert into public.aviso (empresa_id, tipo, texto, chave, link, fatura_id)
  select p_empresa, 'parece_fatura_parada',
         format('A cobrança de %s (%s) está pronta há %s dias e não foi enviada.', x.nome, to_char(x.mes, 'MM/YYYY'),
                v_hoje - x.desde),
         x.id::text, '/admin/faturas/' || x.id, x.id
  from (
    select f.id, f.mes, c.nome,
           case when f.antecipada_ate is not null then (f.created_at at time zone 'America/Sao_Paulo')::date
                else greatest((f.created_at at time zone 'America/Sao_Paulo')::date,
                              (f.mes + interval '1 month')::date) end as desde
    from public.fatura f join public.cliente c on c.id = f.cliente_id
    where f.empresa_id = p_empresa and f.situacao = 'pronta' and f.enviada_em is null and not f.bloqueada and f.total > 0
  ) x
  where x.desde < v_hoje - 3
  on conflict (empresa_id, tipo, chave) where chave is not null do nothing;
  get diagnostics v_k = row_count; v_n := v_n + v_k;

  return v_n;
end $$;

-- Tira os avisos que já foram criados pela regra antiga para cobranças de mês que ainda não acabou.
-- Se a cobrança continuar sem envio depois do fim do mês, o aviso volta pela regra nova.
delete from public.aviso a
using public.fatura f
where a.tipo = 'parece_fatura_parada' and a.resolvido_em is null and a.fatura_id = f.id
  and f.antecipada_ate is null
  and f.mes >= date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
