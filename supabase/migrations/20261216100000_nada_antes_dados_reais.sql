-- 1000 · Nada antes do início dos dados reais (Thábata 16/12, item 6 da análise de simplificação).
-- Com empresa.dados_reais_desde preenchida (01/12/2026), o banco recusa atendimento, caixa da van e viagem de
-- cliente com data anterior. Um avulso de novembro lançado sem querer travava a geração das faturas de dezembro
-- ("Gere antes as faturas de 11/2026") e o fechamento de novembro. O que já existe antes dessa data não muda.
-- gerar_faturas passa a ignorar, na conferência de "fora de ordem", os meses antes dos dados reais.

create function priv.antes_dos_dados_reais(p_empresa uuid, p_data date) returns boolean
language sql stable set search_path = '' as $$
  select p_data < e.dados_reais_desde from public.empresa e where e.id = p_empresa and e.dados_reais_desde is not null
$$;
revoke execute on function priv.antes_dos_dados_reais(uuid, date) from public;

create function priv.recusar_antes_dados_reais() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_data  date;
  v_antes date;
begin
  if tg_table_name = 'viagem_cliente' then
    v_data := new.ida;
    if tg_op = 'UPDATE' then v_antes := old.ida; end if;
  else
    v_data := new.data;
    if tg_op = 'UPDATE' then v_antes := old.data; end if;
  end if;
  if tg_op = 'UPDATE' and v_data is not distinct from v_antes then
    return new;
  end if;
  if coalesce(priv.antes_dos_dados_reais(new.empresa_id, v_data), false) then
    raise exception 'O app tem dados reais desde %: não dá para lançar antes disso',
      to_char((select e.dados_reais_desde from public.empresa e where e.id = new.empresa_id), 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  return new;
end $$;

revoke execute on function priv.recusar_antes_dados_reais() from public;

create trigger atendimento_nada_antes_dados_reais before insert or update of data on public.atendimento
  for each row execute function priv.recusar_antes_dados_reais();
create trigger caixa_van_nada_antes_dados_reais before insert or update of data on public.caixa_van
  for each row execute function priv.recusar_antes_dados_reais();
create trigger viagem_nada_antes_dados_reais before insert or update of ida on public.viagem_cliente
  for each row execute function priv.recusar_antes_dados_reais();

create or replace function public.gerar_faturas(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_n       integer;
  v_falta   date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if v_ini > date_trunc('month', now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Não dá para gerar faturas de um mês que ainda não começou' using errcode = '22023';
  end if;
  -- uma geração por empresa de cada vez (os saldos encadeiam entre os meses)
  perform pg_advisory_xact_lock(hashtextextended('faturas:' || v_empresa::text, 0));
  -- fora de ordem: atendimento de mês anterior sem fatura daquele mês
  select min(date_trunc('month', a.data))::date into v_falta from public.atendimento a
  where a.empresa_id = v_empresa and a.data < v_ini and a.situacao <> 'cancelado'
    and not coalesce(priv.antes_dos_dados_reais(v_empresa, a.data), false)
    and not exists (select 1 from public.fatura f where f.empresa_id = v_empresa and f.cliente_id = a.cliente_id
                    and f.mes = date_trunc('month', a.data)::date);
  if v_falta is not null then
    raise exception 'Gere antes as faturas de %', to_char(v_falta, 'MM/YYYY') using errcode = '22023';
  end if;

  with clientes as (
    select a.cliente_id from public.atendimento a
    where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao <> 'cancelado'
    union
    -- saldo em aberto de meses anteriores também gera fatura (o saldo passa adiante)
    select distinct f.cliente_id from public.fatura f
    where f.empresa_id = v_empresa and f.mes < v_ini and priv.saldo_antes(f.cliente_id, v_ini) <> 0
    union
    -- quem já tem fatura no mês é sempre recalculado (tudo cancelado ou saldo pago: zera, não apaga)
    select f.cliente_id from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini
  ), contas as (
    select c.cliente_id,
      coalesce((select sum(v.valor) from public.atendimento a
                join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                where a.empresa_id = v_empresa and a.cliente_id = c.cliente_id and a.situacao = 'finalizado'
                  and a.data >= v_ini and a.data < v_fim), 0)
        + priv.ajustes_fatura(v_empresa, c.cliente_id, v_ini) as total_bruto,
      priv.ajustes_fatura(v_empresa, c.cliente_id, v_ini) as ajustes,
      (select count(*) from public.atendimento a
       join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
       left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
       where a.empresa_id = v_empresa and a.cliente_id = c.cliente_id and a.situacao = 'finalizado'
         and a.data >= v_ini and a.data < v_fim and v.valor is null)::int as sem_preco,
      exists (select 1 from public.atendimento a
              where a.empresa_id = v_empresa and a.cliente_id = c.cliente_id
                and a.data >= v_ini and a.data < v_fim and a.situacao in ('agendado', 'em_andamento')) as bloqueada,
      priv.saldo_antes(c.cliente_id, v_ini) as saldo_anterior
    from clientes c
  )
  insert into public.fatura (empresa_id, cliente_id, mes, total, ajustes, saldo_anterior, bloqueada, sem_preco)
  -- desconto maior que os serviços (serviço cancelado depois do ajuste): a fatura fica em R$ 0
  select v_empresa, cliente_id, v_ini, greatest(total_bruto, 0), ajustes, saldo_anterior, bloqueada, sem_preco from contas
  on conflict (empresa_id, cliente_id, mes) do update
    set total = excluded.total, ajustes = excluded.ajustes, saldo_anterior = excluded.saldo_anterior,
        bloqueada = excluded.bloqueada, sem_preco = excluded.sem_preco
    where (public.fatura.total, public.fatura.ajustes, public.fatura.saldo_anterior, public.fatura.bloqueada, public.fatura.sem_preco)
          is distinct from (excluded.total, excluded.ajustes, excluded.saldo_anterior, excluded.bloqueada, excluded.sem_preco);

  -- meses seguintes já gerados: o saldo anterior acompanha (mês antigo regerado ou corrigido)
  perform priv.refazer_saldos(f.cliente_id, (v_ini + interval '1 month')::date)
  from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini;

  select count(*) into v_n from public.fatura where empresa_id = v_empresa and mes = v_ini;
  return v_n;
end $$;
