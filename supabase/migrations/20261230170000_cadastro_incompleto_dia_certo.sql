-- Aviso de cadastro incompleto com o dia errado (Tata 30/12: no dia 30 ainda dizia "Amanhã (30/12)" e "Amanhã (29/12)").
-- O texto era gravado com "Amanhã" e, na virada do dia, o aviso não era refeito nem apagado.
-- Agora vale para hoje e amanhã, o texto guarda só a data (a tela escreve "Hoje" ou "Amanhã") e o de dia que passou sai
-- sozinho: se o cadastro seguir incompleto, o cliente volta a aparecer na véspera do próximo atendimento.
-- As outras regras de priv.avisos_parece_erro são as mesmas de 20261223170000.

create or replace function priv.avisos_parece_erro(p_empresa uuid, p_desde date)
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
    -- 5. cadastro incompleto (sem WhatsApp, sem endereço ou com pet sem nome, "Pet 1") de quem é atendido hoje ou
    --    amanhã: um aviso só por dia, com os nomes. O texto leva só a data; "Hoje" e "Amanhã" quem escreve é a tela.
    select 'parece_cadastro_incompleto', x.dia,
           format('%s, %s com cadastro incompleto: %s.', to_char(x.dia, 'DD/MM'),
                  case when count(*) = 1 then '1 cliente' else count(*) || ' clientes' end,
                  string_agg(x.nome || ' (falta ' || array_to_string(x.falta, ', ') || ')', '; ' order by x.nome)),
           x.dia::text, '/admin?dia=' || x.dia
    from (
      select d.dia, c.id, c.nome, array_remove(array[
               case when not exists (select 1 from public.contato k where k.cliente_id = c.id and btrim(k.whatsapp) <> '')
                    then 'WhatsApp' end,
               case when c.completar_endereco or (c.condominio_id is null and (nullif(btrim(c.rua), '') is null
                                                                               or nullif(btrim(c.numero), '') is null))
                    then 'endereço' end,
               case when exists (select 1 from public.pet p where p.cliente_id = c.id and p.ativo and p.nome ~* '^\s*pet\s*[0-9]*\s*$')
                    then 'nome do pet' end], null) as falta
      from (values (priv.hoje()), (priv.hoje() + 1)) d (dia)
      join public.cliente c on c.empresa_id = p_empresa
        and exists (select 1 from public.atendimento a where a.cliente_id = c.id and a.data = d.dia
                    and a.situacao <> 'cancelado')
    ) x
    where cardinality(x.falta) > 0
    group by x.dia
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

create or replace function priv.refazer_avisos_parece(p_empresa uuid, p_tipos text[]) returns integer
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
  -- antes de v_desde não dá para saber por aqui: ficam como estão. Cadastro incompleto de dia que passou não está na
  -- conta (só hoje e amanhã), então sai.
  delete from public.aviso v
  where v.empresa_id = p_empresa and v.tipo = any (p_tipos) and v.resolvido_em is null and v.chave is not null
    and (v.data is null or v.data >= v_desde or v.tipo = 'parece_cadastro_incompleto')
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

-- arruma agora os que ficaram para trás
do $$
declare v_emp uuid;
begin
  for v_emp in select id from public.empresa loop
    perform priv.gerar_avisos_parece_erro(v_emp);
  end loop;
end $$;
