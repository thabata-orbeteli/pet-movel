-- 0186 · Dados reais já em dezembro (Thábata 15/12, U68)
-- O Carlos passa a usar o app de verdade desde 01/12/2026 e lança os dias que já passaram.
--
-- 1. lancar_no_caixa (Carlos, em Caixas do dia): gasto, recebimento ou vale em qualquer van e qualquer dia até
--    hoje, sem os limites da van (que só lança no próprio dia). Mesmas regras do suprimento
--    (lancar_dinheiro_carlos): caixa não aberto abre com o que sobrou no anterior; caixa fechado recusa (reabra
--    antes); dia com caixa depois avisa que o saldo inicial seguinte ficou desatualizado. O id vem da tela
--    (clique repetido não duplica).
--    - gasto: categoria ativa que não seja só do mês; sem foto (o cupom pode ser anexado depois, como hoje).
--    - recebimento: entra como o da van (pagamento na fatura mais recente do cliente; sem nenhuma, a do mês do
--      caixa), mas já conferido, porque quem lançou foi o Carlos.
--    - vale: vira vale do caixa (mesmo gatilho da van; desconta na semana de pagamento), sem teto e sem exigir
--      a escala.
-- 2. apagar_lancamento_caixa (Carlos): apaga gasto, recebimento ou suprimento de um caixa aberto, para corrigir
--    digitação. O recebimento leva junto o pagamento dele na fatura. Vale não sai aqui (apagar o vale na semana
--    de pagamento, como hoje). O histórico de alterações guarda a linha apagada.
-- 3. empresa.dados_reais_desde: com a data preenchida, "Apagar todos os lançamentos" da Fase de testes é recusado
--    (apagaria os dados reais junto). Excluir um registro por vez continua valendo.

-- ---------------------------------------------------------------- 1. lançar no caixa pelo Carlos
create function public.lancar_no_caixa(p_id uuid, p_van uuid, p_data date, p_tipo public.tipo_movimento,
                                       p_valor numeric, p_categoria uuid default null, p_cliente uuid default null,
                                       p_de public.recebimento_de default null, p_prestador uuid default null,
                                       p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mov     public.movimento_caixa;
  v_cx      public.caixa_van;
  v_desc    text := nullif(left(btrim(coalesce(p_descricao, '')), 300), '');
  v_fatura  uuid;
  v_van     text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_van is null or p_data is null or p_tipo is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if p_tipo not in ('gasto', 'recebimento', 'vale') then
    raise exception 'Tipo de lançamento inválido' using errcode = '22023';
  end if;
  select * into v_mov from public.movimento_caixa where id = p_id;
  if v_mov.id is not null then
    if v_mov.empresa_id = v_empresa and v_mov.tipo = p_tipo
       and exists (select 1 from public.caixa_van c where c.id = v_mov.caixa_van_id and c.van_id = p_van and c.data = p_data) then
      return 'repetido';
    end if;
    raise exception 'Movimento não encontrado' using errcode = '22023';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  select nome into v_van from public.van where id = p_van and empresa_id = v_empresa;
  if v_van is null then
    raise exception 'Van não encontrada' using errcode = '22023';
  end if;
  if p_data > priv.hoje() then
    raise exception 'Não dá para lançar em dia que ainda não chegou' using errcode = '22023';
  end if;
  if p_tipo = 'gasto' and not exists (select 1 from public.categoria_gasto where id = p_categoria and empresa_id = v_empresa
                                        and ativa and uso <> 'mes') then
    raise exception 'Escolha a categoria do gasto' using errcode = '22023';
  end if;
  if p_tipo = 'recebimento' then
    if p_de is null then
      raise exception 'Diga se é pagamento do dia ou da fatura' using errcode = '22023';
    end if;
    if not exists (select 1 from public.cliente where id = p_cliente and empresa_id = v_empresa) then
      raise exception 'Escolha o cliente' using errcode = '22023';
    end if;
    perform priv.travar_faturas();   -- os saldos das faturas encadeiam (mesma trava da baixa)
  end if;
  if p_tipo = 'vale' and not exists (select 1 from public.prestador where id = p_prestador and empresa_id = v_empresa) then
    raise exception 'Escolha a pessoa do vale' using errcode = '22023';
  end if;

  perform priv.abrir_caixa_dia(v_empresa, p_van, p_data, now());
  select * into v_cx from public.caixa_van where van_id = p_van and data = p_data and empresa_id = v_empresa for update;
  if v_cx.fechado_em is not null then
    raise exception 'O caixa deste dia já foi fechado; reabra o caixa antes de lançar' using errcode = '22023';
  end if;

  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, cliente_id,
                                      recebimento_de, prestador_id, descricao, hora_celular, usuario_id)
  values (p_id, v_empresa, v_cx.id, p_tipo, round(p_valor, 2),
          case when p_tipo = 'gasto' then p_categoria end,
          case when p_tipo = 'recebimento' then p_cliente end,
          case when p_tipo = 'recebimento' then p_de end,
          case when p_tipo = 'vale' then p_prestador end,
          v_desc, now(), auth.uid())
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;

  if p_tipo = 'recebimento' then
    select f.id into v_fatura from public.fatura f
    where f.cliente_id = p_cliente and f.empresa_id = v_empresa order by f.mes desc limit 1;
    v_fatura := coalesce(v_fatura, priv.garantir_fatura(v_empresa, p_cliente, p_data));
    insert into public.pagamento (empresa_id, fatura_id, valor, data, origem, movimento_caixa_id, obs,
                                  conferido_em, conferido_por)
    values (v_empresa, v_fatura, round(p_valor, 2), p_data, 'van', p_id,
            format('Recebido pela %s (%s), lançado pelo Carlos', v_van,
                   case p_de when 'fatura' then 'fatura' else 'no dia' end),
            now(), auth.uid());
  end if;

  perform priv.avisar_caixa_seguinte(v_empresa, p_van, p_data);   -- dia que já tem caixa depois
  return 'aplicado';
end $$;

-- ---------------------------------------------------------------- 2. apagar lançamento digitado errado
create function public.apagar_lancamento_caixa(p_movimento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mov     public.movimento_caixa;
  v_cx      public.caixa_van;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_mov from public.movimento_caixa where id = p_movimento and empresa_id = v_empresa;
  if v_mov.id is null then
    raise exception 'Lançamento não encontrado' using errcode = 'P0002';
  end if;
  if v_mov.tipo = 'vale' then
    raise exception 'Vale não se apaga aqui: apague o vale na semana de pagamento, com motivo' using errcode = '22023';
  end if;
  select * into v_cx from public.caixa_van where id = v_mov.caixa_van_id for update;
  if v_cx.fechado_em is not null then
    raise exception 'O caixa deste dia já foi fechado; reabra o caixa antes de apagar' using errcode = '22023';
  end if;
  if v_mov.tipo = 'recebimento' then
    perform priv.travar_faturas();
    delete from public.pagamento where movimento_caixa_id = v_mov.id;
  end if;
  delete from public.movimento_caixa where id = v_mov.id;
  perform priv.avisar_caixa_seguinte(v_empresa, v_cx.van_id, v_cx.data);
end $$;

revoke execute on function
  public.lancar_no_caixa(uuid, uuid, date, public.tipo_movimento, numeric, uuid, uuid, public.recebimento_de, uuid, text),
  public.apagar_lancamento_caixa(uuid)
  from public, anon;
grant execute on function
  public.lancar_no_caixa(uuid, uuid, date, public.tipo_movimento, numeric, uuid, uuid, public.recebimento_de, uuid, text),
  public.apagar_lancamento_caixa(uuid)
  to authenticated;

-- ---------------------------------------------------------------- 3. proteger os dados reais
alter table public.empresa add column dados_reais_desde date;
comment on column public.empresa.dados_reais_desde is
  'Desde quando o app tem dados reais (U68). Preenchida: "Apagar todos os lançamentos" da fase de testes é recusado.';

create or replace function public.apagar_lancamentos(p_confirmacao text, p_manter text[] default '{}')
returns table (tabela text, rotulo text, quantidade int, bucket text, fotos text[])
language plpgsql security definer set search_path = '' as $$
declare
  v_emp    uuid := priv.mt_guarda();
  v_manter text[] := coalesce(p_manter, '{}');
  v_ruim   text;
  v_reais  date;
  r        record;
begin
  select e.dados_reais_desde into v_reais from public.empresa e where e.id = v_emp;
  if v_reais is not null then
    raise exception 'O app tem dados reais desde %: "Apagar todos os lançamentos" apagaria os dados reais junto. Exclua os testes um por um.',
      to_char(v_reais, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if upper(btrim(coalesce(p_confirmacao, ''))) <> 'APAGAR' then
    raise exception 'Para apagar, digite APAGAR' using errcode = '22023';
  end if;
  select m into v_ruim from unnest(v_manter) m
  where not exists (select 1 from priv.modo_teste_tipo t where t.tabela = m and t.lancamento and t.no_menu) limit 1;
  if v_ruim is not null then
    raise exception 'Tipo de lançamento desconhecido: %', v_ruim using errcode = '22023';
  end if;
  -- partes internas que apontam para um tipo mantido ficam junto com ele
  v_manter := v_manter || array(
    select t.tabela from priv.modo_teste_tipo t
    join pg_catalog.pg_class ch on ch.relname = t.tabela and ch.relnamespace = 'public'::regnamespace
    join pg_catalog.pg_constraint k on k.conrelid = ch.oid and k.contype = 'f'
    join pg_catalog.pg_class p on p.oid = k.confrelid
    where t.lancamento and not t.no_menu and p.relname = any(v_manter));

  perform priv.mt_preparar();
  for r in select t.tabela from priv.modo_teste_tipo t where t.lancamento and not (t.tabela = any(v_manter)) loop
    execute format('insert into pg_temp.mt_alvo (tabela, id, nivel) select %L, t.id, 0 from public.%I t where t.empresa_id = $1
                    on conflict do nothing', r.tabela, r.tabela) using v_emp;
  end loop;
  perform priv.mt_expandir(v_emp);
  select t.rotulo into v_ruim from pg_temp.mt_alvo m join priv.modo_teste_tipo t on t.tabela = m.tabela
  where m.tabela = any(v_manter) order by t.ordem limit 1;
  if v_ruim is not null then
    raise exception 'Não dá para manter "%": há registros ligados a lançamentos que seriam apagados. Mantenha também o tipo de que eles dependem.', v_ruim
      using errcode = '22023';
  end if;
  perform priv.mt_coletar_fotos(v_emp);
  perform priv.mt_apagar(v_emp);
  return query select * from priv.mt_resumo();
end $$;
