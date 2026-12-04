-- 0085 · Ajuste à mão na fatura (S09, D-115.4, Thábata 04/12)
-- "Saldo de quem fica devendo dezembro: ajuste à mão na fatura de janeiro de cada devedor (sem campo de saldo
-- inicial)." Até aqui só dava para ajustar o valor de um serviço.
-- - fatura_ajuste: lançamento do Carlos numa fatura (valor com sinal, diferente de zero; motivo obrigatório; quem e
--   quando). Só pelas funções; só o admin lê; a van e o visitante sem login não leem.
-- - fatura.ajustes = soma dos ajustes; fatura.total passa a ser serviços + ajustes. Com isso o em aberto, o saldo
--   anterior do mês seguinte, a situação, o "a cobrar" e o aviso de fatura alterada depois de enviada seguem sozinhos.
--   O faturamento das vans (resultado, relatórios) continua pelos serviços: o ajuste não é faturamento do mês.
-- - ajustar_fatura(cliente, mes, valor, motivo): cria a fatura do mês se ainda não existir; recusa mês futuro, mês
--   fechado e total negativo. Errou: lance outro ajuste com o valor contrário.
-- - fatura_publica devolve a lista de ajustes (motivo e valor).

create table public.fatura_ajuste (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  fatura_id   uuid not null references public.fatura(id),
  valor       numeric(12,2) not null check (valor <> 0),
  motivo      text not null check (length(btrim(motivo)) between 1 and 300),
  criado_por  uuid references public.usuario(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index fatura_ajuste_fatura_idx on public.fatura_ajuste (fatura_id);
select priv.preparar_tabela('public.fatura_ajuste'::regclass);
select priv.politica_admin('public.fatura_ajuste'::regclass);
select priv.fk_empresa('public.fatura_ajuste'::regclass, 'fatura_id', 'public.fatura'::regclass);
select priv.fk_empresa('public.fatura_ajuste'::regclass, 'criado_por', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.fatura_ajuste from authenticated, anon;

alter table public.fatura add column ajustes numeric(12,2) not null default 0;

create function priv.ajustes_fatura(p_empresa uuid, p_cliente uuid, p_mes date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(aj.valor), 0) from public.fatura_ajuste aj join public.fatura f on f.id = aj.fatura_id
  where f.empresa_id = p_empresa and f.cliente_id = p_cliente and f.mes = date_trunc('month', p_mes)::date
$$;
revoke execute on function priv.ajustes_fatura(uuid, uuid, date) from public, anon, authenticated;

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

create or replace function priv.recalcular_fatura(p_empresa uuid, p_cliente uuid, p_data date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ini date := date_trunc('month', p_data)::date;
  v_fim date := (date_trunc('month', p_data) + interval '1 month')::date;
begin
  if p_empresa is null or p_cliente is null or p_data is null
     or not exists (select 1 from public.fatura where empresa_id = p_empresa and cliente_id = p_cliente and mes = v_ini) then
    return;
  end if;
  -- trava de faturas da empresa; o UPDATE abaixo é outro comando e vê o que já foi confirmado
  perform pg_advisory_xact_lock(hashtextextended('faturas:' || p_empresa::text, 0));
  update public.fatura f set
    total = c.total, sem_preco = c.sem_preco, bloqueada = c.bloqueada
  from (select
      -- desconto maior que os serviços: a fatura fica em R$ 0 (S09)
      greatest(coalesce((select sum(v.valor) from public.atendimento a
                join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                where a.empresa_id = p_empresa and a.cliente_id = p_cliente and a.situacao = 'finalizado'
                  and a.data >= v_ini and a.data < v_fim), 0)
        + priv.ajustes_fatura(p_empresa, p_cliente, v_ini), 0) as total,
      (select count(*) from public.atendimento a
       join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
       left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
       where a.empresa_id = p_empresa and a.cliente_id = p_cliente and a.situacao = 'finalizado'
         and a.data >= v_ini and a.data < v_fim and v.valor is null)::int as sem_preco,
      exists (select 1 from public.atendimento a
              where a.empresa_id = p_empresa and a.cliente_id = p_cliente
                and a.data >= v_ini and a.data < v_fim and a.situacao in ('agendado', 'em_andamento')) as bloqueada) c
  where f.empresa_id = p_empresa and f.cliente_id = p_cliente and f.mes = v_ini
    and (f.total, f.sem_preco, f.bloqueada) is distinct from (c.total, c.sem_preco, c.bloqueada);
  if found then
    perform priv.refazer_saldos(p_cliente, v_fim);
  end if;
end $$;

create function public.ajustar_fatura(p_cliente uuid, p_mes date, p_valor numeric, p_motivo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_f       public.fatura;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_cliente is null or p_mes is null then
    raise exception 'Diga o cliente e o mês' using errcode = '22023';
  end if;
  if p_valor is null or round(p_valor, 2) = 0 then
    raise exception 'Diga o valor do ajuste' using errcode = '22023';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Diga o motivo do ajuste' using errcode = '22023';
  end if;
  if not exists (select 1 from public.cliente where id = p_cliente and empresa_id = v_empresa) then
    raise exception 'Cliente não encontrado' using errcode = '22023';
  end if;
  if v_ini > date_trunc('month', priv.hoje())::date then
    raise exception 'Não dá para ajustar a fatura de um mês que ainda não começou' using errcode = '22023';
  end if;
  -- trava compartilhada do mês (como as outras escritas), depois a das faturas: mesma ordem do fechamento
  perform pg_advisory_xact_lock_shared(priv.chave_mes(v_empresa, v_ini));
  if priv.mes_fechado(v_empresa, v_ini) then
    raise exception 'O mês de % está fechado: reabra o mês para ajustar a fatura', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('faturas:' || v_empresa::text, 0));

  select * into v_f from public.fatura where empresa_id = v_empresa and cliente_id = p_cliente and mes = v_ini for update;
  if v_f.id is null then
    insert into public.fatura (empresa_id, cliente_id, mes, total, saldo_anterior)
    values (v_empresa, p_cliente, v_ini, 0, priv.saldo_antes(p_cliente, v_ini))
    returning * into v_f;
  end if;
  -- total certo antes de comparar (fatura recém-criada já com os serviços do mês)
  perform priv.recalcular_fatura(v_empresa, p_cliente, v_ini);
  select * into v_f from public.fatura where id = v_f.id;
  if v_f.total + round(p_valor, 2) < 0 then
    raise exception 'O ajuste deixaria a fatura negativa (total de agora: R$ %)', replace(to_char(v_f.total, 'FM999999990.00'), '.', ',')
      using errcode = '22023';
  end if;

  insert into public.fatura_ajuste (empresa_id, fatura_id, valor, motivo, criado_por)
  values (v_empresa, v_f.id, round(p_valor, 2), btrim(p_motivo), auth.uid())
  returning id into v_id;
  update public.fatura set ajustes = ajustes + round(p_valor, 2) where id = v_f.id;
  perform priv.recalcular_fatura(v_empresa, p_cliente, v_ini);
  perform priv.refazer_saldos(p_cliente, (v_ini + interval '1 month')::date);
  return v_id;
end $$;
revoke execute on function public.ajustar_fatura(uuid, date, numeric, text) from public, anon;
grant execute on function public.ajustar_fatura(uuid, date, numeric, text) to authenticated;

create or replace function public.fatura_publica(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_f     public.fatura;
  v_e     public.empresa;
  v_nome  text;
  v_saldo numeric;
  v_seg   date;
  v_aberto numeric;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('encontrada', false);
  end if;
  select * into v_f from public.fatura where token = p_token;
  if v_f.id is null then
    return jsonb_build_object('encontrada', false);
  end if;
  select * into v_e from public.empresa where id = v_f.empresa_id;
  -- primeiro nome do pagador principal; sem ele, a primeira palavra do nome do cliente
  v_nome := (select left(substring(btrim(c.nome) from '^[^[:space:] ]+'), 30) from public.contato c
             where c.cliente_id = v_f.cliente_id and c.principal_paga limit 1);
  v_saldo := priv.saldo_fatura(v_f.id);
  -- dívida até o mês − pagamentos válidos em faturas posteriores (os anteriores já estão em saldo_fatura)
  v_aberto := greatest(v_saldo - coalesce((select sum(p.valor) from public.pagamento p join public.fatura x on x.id = p.fatura_id
                                           where x.cliente_id = v_f.cliente_id and x.mes > v_f.mes and p.estornado_em is null), 0), 0);
  select min(x.mes) into v_seg from public.fatura x
  where x.cliente_id = v_f.cliente_id and x.mes > v_f.mes and x.enviada_em is not null and not x.bloqueada;

  return jsonb_build_object(
    'encontrada', true,
    'nome', v_nome,
    'mes', v_f.mes,
    'atendimentos', coalesce((
      select jsonb_agg(jsonb_build_object('data', d.data, 'servicos', d.servicos) order by d.data)
      from (select a.data,
                   jsonb_agg(jsonb_build_object('pet', left(p.nome, 40), 'servico', s.nome, 'valor', v.valor)
                             order by a.ordem, p.nome, s.ordem) as servicos
            from public.atendimento a
            join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
            join public.pet p on p.id = i.pet_id
            join public.servico s on s.id = i.servico_id
            left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
            where a.cliente_id = v_f.cliente_id and a.situacao = 'finalizado'
              and a.data >= v_f.mes and a.data < (v_f.mes + interval '1 month')::date
            group by a.data) d), '[]'::jsonb),
    -- ajustes à mão do Carlos (ex.: saldo de dezembro, antes do sistema; S09)
    'ajustes', coalesce((select jsonb_agg(jsonb_build_object('motivo', left(aj.motivo, 120), 'valor', aj.valor) order by aj.created_at, aj.id)
                         from public.fatura_ajuste aj where aj.fatura_id = v_f.id), '[]'::jsonb),
    'saldo_anterior', v_f.saldo_anterior,
    'total', v_f.total,
    'pago', v_f.saldo_anterior + v_f.total - v_saldo,
    'em_aberto', v_aberto,
    'substituida', v_seg,
    'em_conferencia', v_f.bloqueada or v_f.sem_preco > 0,
    'a_conferir', exists (select 1 from public.pagamento p join public.fatura x on x.id = p.fatura_id
                          where x.cliente_id = v_f.cliente_id and p.estornado_em is null and p.conferido_em is null),
    'empresa', jsonb_build_object(
      'nome', v_e.nome, 'razao_social', v_e.razao_social, 'cnpj', v_e.cnpj, 'chave_pix', v_e.chave_pix,
      'pix_nome', v_e.pix_nome, 'pix_cidade', v_e.pix_cidade,
      'whatsapp', v_e.whatsapp, 'email', v_e.email, 'site', v_e.site)
  );
end $$;

-- resumo_fechamento: faturado sem os ajustes (o resto igual à 0078)
create or replace function public.resumo_fechamento(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'mes', v_ini,
    'fechado', priv.mes_fechado(v_empresa, v_ini),
    'fechado_em', (select m.fechado_em from public.mes_financeiro m where m.empresa_id = v_empresa and m.mes = v_ini),
    'a_cobrar', coalesce((select sum(greatest(priv.em_aberto_fatura(f.id), 0)) from public.fatura f
                          where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    -- faturado = serviços do mês; ajuste à mão (ex.: saldo de dezembro) não é faturamento (S09)
    'faturado', coalesce((select sum(f.total - f.ajustes) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    'faturas', (select count(*) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini),
    'por_situacao', coalesce((select jsonb_object_agg(situacao, n) from (
                               select f.situacao, count(*) as n from public.fatura f
                               where f.empresa_id = v_empresa and f.mes = v_ini group by f.situacao) s), '{}'::jsonb),
    -- pendências calculadas na hora (as faturas só mudam quando gerar_faturas roda)
    'bloqueadas', (select count(distinct a.cliente_id) from public.atendimento a
                   where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                     and a.situacao in ('agendado', 'em_andamento')),
    'sem_preco', (select count(*) from public.atendimento a
                  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                    and a.situacao = 'finalizado' and v.valor is null),
    'pendentes', coalesce((select jsonb_agg(jsonb_build_object(
                             'id', a.id, 'data', a.data, 'situacao', a.situacao, 'cliente', c.nome, 'van', v.nome,
                             'previsto', pv.total, 'previsto_sem_preco', pv.sem_preco)
                             order by a.data, v.nome, a.ordem)
                           from public.atendimento a
                           join public.cliente c on c.id = a.cliente_id
                           join public.van v on v.id = a.van_id
                           cross join lateral priv.previsto(a.id) pv
                           where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                             and a.situacao in ('agendado', 'em_andamento')), '[]'::jsonb),
    'previsto_pendentes', coalesce((select sum(pv.total) from public.atendimento a cross join lateral priv.previsto(a.id) pv
                                    where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                                      and a.situacao in ('agendado', 'em_andamento')), 0)
  );
end $$;
