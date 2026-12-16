-- 0195 · Cobrança antecipada (Thábata 16/12): cliente mensal que quer pagar antes (viagem, pet faleceu, adiantar)
-- recebe a cobrança do mês em andamento com SÓ O QUE JÁ FOI FEITO. A fatura do mês é criada na hora para esse
-- cliente (fatura.antecipada_ate = hoje) e não fica bloqueada pelos agendamentos depois desse dia. Se ele ainda for
-- atendido no mês, o valor entra na mesma fatura e ela pede reenvio (regra de sempre da fatura enviada e alterada).

alter table public.fatura add column antecipada_ate date;
comment on column public.fatura.antecipada_ate is 'Cobrança antecipada: agendamentos depois deste dia não bloqueiam a fatura (Thábata 16/12).';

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
                and a.data >= v_ini and a.data < v_fim and a.situacao in ('agendado', 'em_andamento')
                -- cobrança antecipada (0195): só o que já devia estar feito até o dia da antecipação trava
                and a.data <= coalesce((select x.antecipada_ate from public.fatura x
                                        where x.empresa_id = p_empresa and x.cliente_id = p_cliente and x.mes = v_ini), 'infinity'::date)) as bloqueada) c
  where f.empresa_id = p_empresa and f.cliente_id = p_cliente and f.mes = v_ini
    and (f.total, f.sem_preco, f.bloqueada) is distinct from (c.total, c.sem_preco, c.bloqueada);
  if found then
    perform priv.refazer_saldos(p_cliente, v_fim);
  end if;
end $$;

create function public.antecipar_fatura(p_cliente uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_emp   uuid := priv.empresa_id();
  v_hoje  date := priv.hoje();
  v_ini   date := date_trunc('month', priv.hoje())::date;
  v_falta date;
  v_id    uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cliente where id = p_cliente and empresa_id = v_emp) then
    raise exception 'Cliente não encontrado' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('faturas:' || v_emp::text, 0));
  select min(date_trunc('month', a.data))::date into v_falta from public.atendimento a
  where a.cliente_id = p_cliente and a.data < v_ini and a.situacao <> 'cancelado'
    and not exists (select 1 from public.fatura f where f.cliente_id = p_cliente and f.mes = date_trunc('month', a.data)::date);
  if v_falta is not null then
    raise exception 'Gere antes as faturas de %', to_char(v_falta, 'MM/YYYY') using errcode = '22023';
  end if;
  if exists (select 1 from public.atendimento a where a.cliente_id = p_cliente and a.data >= v_ini and a.data <= v_hoje
             and a.situacao in ('agendado', 'em_andamento')) then
    raise exception 'Finalize ou cancele antes os atendimentos deste cliente até hoje' using errcode = '22023';
  end if;
  insert into public.fatura (empresa_id, cliente_id, mes, saldo_anterior, ajustes, bloqueada, antecipada_ate)
  values (v_emp, p_cliente, v_ini, priv.saldo_antes(p_cliente, v_ini), priv.ajustes_fatura(v_emp, p_cliente, v_ini), true, v_hoje)
  on conflict (empresa_id, cliente_id, mes) do update set antecipada_ate = excluded.antecipada_ate
  returning id into v_id;
  -- total, sem preço e bloqueio pela regra de sempre (bloqueada = true acima força o cálculo)
  perform priv.recalcular_fatura(v_emp, p_cliente, v_ini);
  return v_id;
end $$;
revoke execute on function public.antecipar_fatura(uuid) from public, anon;
grant execute on function public.antecipar_fatura(uuid) to authenticated;

notify pgrst, 'reload schema';
