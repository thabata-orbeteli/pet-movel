-- 0040 · Fatura e pagamento (T43). Só o admin lê; a van e o visitante sem login não leem nem executam.
-- - fatura: uma por cliente e mês do calendário (mes = dia 1). total = soma dos valores gravados dos
--   serviços que contam (feito diferente de false) dos atendimentos FINALIZADOS com `data` no mês;
--   cancelado fica fora. saldo_anterior = saldo da fatura mais recente de um mês anterior do cliente.
--   bloqueada = o cliente ainda tem atendimento do mês agendado ou em andamento. sem_preco = serviços
--   finalizados sem valor (pendência). token aleatório (64 caracteres hexadecimais) para o link.
-- - pagamento: vários por fatura (as funções de baixa vêm na T44; o recebimento na van, na T46).
-- - gerar_faturas(mes): idempotente; rodar de novo atualiza total, saldo anterior, bloqueio e
--   pendências, sem duplicar e sem trocar o token.
-- saldo_anterior é mantido sempre igual a (totais − pagamentos válidos) das faturas anteriores do cliente:
-- gerar_faturas recalcula os meses seguintes e um gatilho em pagamento também (pagar novembro depois de
-- gerar dezembro não cobra duas vezes). Não se gera mês futuro nem mês M com atendimento de mês anterior
-- sem fatura (fora de ordem). Fatura e pagamento só mudam pelas funções (o admin não tem insert, update
-- nem delete direto: token, total e saldo não se alteram à mão).
-- PROVISÓRIA (D-059): o mês da fatura é o de atendimento.data (não o da hora do toque); todo cliente com
-- atendimento no mês (ou saldo em aberto) tem fatura, inclusive quem paga no dia (zera pela baixa do
-- recebimento da van, T46); a situação de pagamento fica 'pronta' até a T44 calculá-la.

create table public.fatura (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id      uuid not null references public.cliente(id),
  mes             date not null check (extract(day from mes) = 1),
  total           numeric(12,2) not null default 0 check (total >= 0),
  saldo_anterior  numeric(12,2) not null default 0,
  situacao        text not null default 'pronta'
                  check (situacao in ('pronta', 'enviada', 'paga_parcial', 'paga_conferir', 'paga')),
  bloqueada       boolean not null default false,
  sem_preco       integer not null default 0 check (sem_preco >= 0),
  token           text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
                  check (token ~ '^[0-9a-f]{64}$'),
  enviada_em      timestamptz,
  total_enviado   numeric(12,2),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (empresa_id, cliente_id, mes)
);
create index fatura_mes_idx on public.fatura (empresa_id, mes);

create table public.pagamento (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null default priv.empresa_id() references public.empresa(id),
  fatura_id           uuid not null references public.fatura(id),
  valor               numeric(12,2) not null check (valor > 0),
  data                date not null,
  origem              text not null check (origem in ('carlos', 'van')),
  movimento_caixa_id  uuid unique references public.movimento_caixa(id),
  obs                 text check (length(obs) <= 300),
  conferido_em        timestamptz,
  conferido_por       uuid references public.usuario(id),
  -- estorno (T44): o pagamento fica, mas deixa de contar no saldo
  estornado_em        timestamptz,
  estornado_por       uuid references public.usuario(id),
  estorno_motivo      text check (length(estorno_motivo) <= 300),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check ((origem = 'van') = (movimento_caixa_id is not null)),
  check ((conferido_em is null) = (conferido_por is null)),
  check ((estornado_em is null) = (estornado_por is null)),
  check (estornado_em is null or nullif(btrim(estorno_motivo), '') is not null)
);
create index pagamento_fatura_idx on public.pagamento (fatura_id);

do $$
declare t text;
begin
  foreach t in array array['fatura', 'pagamento'] loop
    perform priv.preparar_tabela(('public.' || t)::regclass);
    perform priv.politica_admin(('public.' || t)::regclass);
  end loop;
end $$;
select priv.fk_empresa('public.fatura'::regclass, 'cliente_id', 'public.cliente'::regclass);
select priv.fk_empresa('public.pagamento'::regclass, 'fatura_id', 'public.fatura'::regclass);
select priv.fk_empresa('public.pagamento'::regclass, 'movimento_caixa_id', 'public.movimento_caixa'::regclass);
select priv.fk_empresa('public.pagamento'::regclass, 'conferido_por', 'public.usuario'::regclass);
select priv.fk_empresa('public.pagamento'::regclass, 'estornado_por', 'public.usuario'::regclass);
-- só pelas funções (security definer): o admin lê, mas não escreve direto
revoke insert, update, delete, truncate on public.fatura, public.pagamento from authenticated, anon;

-- Saldo da fatura: saldo anterior + total − pagamentos não estornados.
create function priv.saldo_fatura(p_fatura uuid) returns numeric
language sql stable set search_path = '' as $$
  select f.saldo_anterior + f.total - coalesce((select sum(p.valor) from public.pagamento p
                                                where p.fatura_id = f.id and p.estornado_em is null), 0)
  from public.fatura f where f.id = p_fatura
$$;

-- Saldo que chega ao mês: totais − pagamentos válidos de todas as faturas anteriores do cliente
-- (não depende da ordem em que os meses foram gerados).
create function priv.saldo_antes(p_cliente uuid, p_mes date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(f.total), 0)
       - coalesce((select sum(p.valor) from public.pagamento p join public.fatura f2 on f2.id = p.fatura_id
                   where f2.cliente_id = p_cliente and f2.mes < p_mes and p.estornado_em is null), 0)
  from public.fatura f where f.cliente_id = p_cliente and f.mes < p_mes
$$;

-- Recalcula o saldo anterior das faturas do cliente a partir de um mês (inclusive)
create function priv.refazer_saldos(p_cliente uuid, p_desde date) returns void
language sql set search_path = '' as $$
  update public.fatura f set saldo_anterior = priv.saldo_antes(f.cliente_id, f.mes)
  where f.cliente_id = p_cliente and f.mes >= p_desde
    and f.saldo_anterior is distinct from priv.saldo_antes(f.cliente_id, f.mes)
$$;

create function priv.pagamento_refaz_saldos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select f.cliente_id, f.mes from public.fatura f
           where f.id in (coalesce(new.fatura_id, old.fatura_id), coalesce(old.fatura_id, new.fatura_id)) loop
    perform priv.refazer_saldos(r.cliente_id, (r.mes + interval '1 month')::date);
  end loop;
  return null;
end $$;
create trigger pagamento_refaz_saldos after insert or update or delete on public.pagamento
for each row execute function priv.pagamento_refaz_saldos();

revoke execute on function priv.saldo_fatura(uuid), priv.saldo_antes(uuid, date), priv.refazer_saldos(uuid, date),
  priv.pagamento_refaz_saldos() from public, anon, authenticated;

-- Gera (ou atualiza) as faturas do mês. Devolve quantas faturas o mês tem depois de rodar.
create function public.gerar_faturas(p_mes date) returns integer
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
                  and a.data >= v_ini and a.data < v_fim), 0) as total,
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
  insert into public.fatura (empresa_id, cliente_id, mes, total, saldo_anterior, bloqueada, sem_preco)
  select v_empresa, cliente_id, v_ini, total, saldo_anterior, bloqueada, sem_preco from contas
  on conflict (empresa_id, cliente_id, mes) do update
    set total = excluded.total, saldo_anterior = excluded.saldo_anterior,
        bloqueada = excluded.bloqueada, sem_preco = excluded.sem_preco
    where (public.fatura.total, public.fatura.saldo_anterior, public.fatura.bloqueada, public.fatura.sem_preco)
          is distinct from (excluded.total, excluded.saldo_anterior, excluded.bloqueada, excluded.sem_preco);

  -- meses seguintes já gerados: o saldo anterior acompanha (mês antigo regerado ou corrigido)
  perform priv.refazer_saldos(f.cliente_id, (v_ini + interval '1 month')::date)
  from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini;

  select count(*) into v_n from public.fatura where empresa_id = v_empresa and mes = v_ini;
  return v_n;
end $$;

revoke execute on function public.gerar_faturas(date) from public, anon;
grant execute on function public.gerar_faturas(date) to authenticated;
