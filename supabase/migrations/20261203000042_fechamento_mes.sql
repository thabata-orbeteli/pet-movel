-- 0042 · Fechamento do mês (T45). Mês do calendário (`mes_financeiro`, sempre dia 1). Só admin.
-- - resumo_fechamento(mes): a cobrar (saldo das faturas do mês), faturas por situação, pendências
--   (atendimentos agendados ou em andamento, serviços sem preço, faturas bloqueadas) e se está fechado.
-- - fechar_mes(mes): gera/atualiza as faturas e fecha; recusa em português se houver atendimento do mês
--   agendado ou em andamento.
-- - reabrir_mes(mes, motivo): só admin, motivo obrigatório; quem, quando e por quê em `mes_reabertura`.
-- - Gatilhos: em mês fechado não se cria, muda nem apaga atendimento, serviço do atendimento nem valor
--   gravado. Pagamento continua entrando (a fatura e o saldo seguem). As horas e avisos que a van ainda
--   manda (Entregue, Avisar o Carlos, recado) não são descartados: esses campos continuam aceitos.
-- PROVISÓRIA (D-061): ver docs/decisoes-pendentes.md.

create table public.mes_reabertura (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null default priv.empresa_id() references public.empresa(id),
  mes_financeiro_id  uuid not null references public.mes_financeiro(id),
  usuario_id         uuid references public.usuario(id),
  motivo             text not null check (nullif(btrim(motivo), '') is not null and length(motivo) <= 300),
  fechado_em_antes   timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
select priv.preparar_tabela('public.mes_reabertura'::regclass);
select priv.politica_admin('public.mes_reabertura'::regclass);
select priv.fk_empresa('public.mes_reabertura'::regclass, 'mes_financeiro_id', 'public.mes_financeiro'::regclass);
select priv.fk_empresa('public.mes_reabertura'::regclass, 'usuario_id', 'public.usuario'::regclass);
revoke insert, update, delete, truncate on public.mes_reabertura from authenticated, anon;
-- fechar e reabrir só pelas funções (com registro); o admin continua lendo
revoke insert, update, delete, truncate on public.mes_financeiro from authenticated, anon;

create function priv.mes_fechado(p_empresa uuid, p_data date) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.mes_financeiro m
                 where m.empresa_id = p_empresa and m.mes = date_trunc('month', p_data)::date and m.situacao = 'fechado')
$$;

-- trava do mês: quem escreve no mês pega a compartilhada; fechar e reabrir pegam a exclusiva (um
-- fechamento espera as gravações em curso, e elas veem o fechamento que acabou de ser confirmado)
create function priv.chave_mes(p_empresa uuid, p_data date) returns bigint
language sql immutable set search_path = '' as $$
  select hashtextextended('mes:' || p_empresa::text || ':' || date_trunc('month', p_data)::date::text, 0)
$$;

create function priv.recusar_mes_fechado(p_empresa uuid, p_data date) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if p_data is null then
    return;
  end if;
  perform pg_advisory_xact_lock_shared(priv.chave_mes(p_empresa, p_data));
  if priv.mes_fechado(p_empresa, p_data) then
    raise exception 'O mês % está fechado: reabra o mês para alterar', to_char(p_data, 'MM/YYYY') using errcode = '22023';
  end if;
end $$;

-- campos que a van ainda pode mandar depois do fechamento (registro do que aconteceu, sem valor)
create function priv.atendimento_mes_fechado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_livres text[] := array['hora_no_local', 'hora_iniciado', 'hora_entregue', 'hora_a_caminho', 'alerta_motivo',
                           'alerta_em', 'recado_equipe', 'conflito_conferir', 'updated_at',
                           -- comissão é paga por semana (não fecha com o mês): correção de escala atrasada refaz
                           'comissoes_gravadas_em'];
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if tg_op = 'UPDATE' and (to_jsonb(new) - v_livres) = (to_jsonb(old) - v_livres) then
      return new;
    end if;
    perform priv.recusar_mes_fechado(old.empresa_id, old.data);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform priv.recusar_mes_fechado(new.empresa_id, new.data);
    return new;
  end if;
  return old;
end $$;
create trigger atendimento_mes_fechado before insert or update or delete on public.atendimento
for each row execute function priv.atendimento_mes_fechado();

create function priv.item_mes_fechado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select a.empresa_id, a.data from public.atendimento a
           where a.id in (case when tg_op <> 'INSERT' then old.atendimento_id end,
                          case when tg_op <> 'DELETE' then new.atendimento_id end) loop
    perform priv.recusar_mes_fechado(r.empresa_id, r.data);
  end loop;
  return coalesce(new, old);
end $$;
create trigger item_mes_fechado before insert or update or delete on public.atendimento_item
for each row execute function priv.item_mes_fechado();

create function priv.valor_mes_fechado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select a.empresa_id, a.data from public.atendimento_item i join public.atendimento a on a.id = i.atendimento_id
           where i.id in (case when tg_op <> 'INSERT' then old.atendimento_item_id end,
                          case when tg_op <> 'DELETE' then new.atendimento_item_id end) loop
    perform priv.recusar_mes_fechado(r.empresa_id, r.data);
  end loop;
  return coalesce(new, old);
end $$;
create trigger valor_mes_fechado before insert or update or delete on public.atendimento_item_valor
for each row execute function priv.valor_mes_fechado();

revoke execute on function priv.mes_fechado(uuid, date), priv.recusar_mes_fechado(uuid, date), priv.chave_mes(uuid, date),
  priv.atendimento_mes_fechado(), priv.item_mes_fechado(), priv.valor_mes_fechado()
  from public, anon, authenticated;

-- ---------------------------------------------------------------- funções do Carlos
create function public.resumo_fechamento(p_mes date) returns jsonb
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
    'a_cobrar', coalesce((select sum(greatest(priv.saldo_fatura(f.id), 0)) from public.fatura f
                          where f.empresa_id = v_empresa and f.mes = v_ini), 0),
    'faturado', coalesce((select sum(f.total) from public.fatura f where f.empresa_id = v_empresa and f.mes = v_ini), 0),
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
                             'id', a.id, 'data', a.data, 'situacao', a.situacao, 'cliente', c.nome, 'van', v.nome)
                             order by a.data, v.nome, a.ordem)
                           from public.atendimento a
                           join public.cliente c on c.id = a.cliente_id
                           join public.van v on v.id = a.van_id
                           where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim
                             and a.situacao in ('agendado', 'em_andamento')), '[]'::jsonb)
  );
end $$;

create function public.fechar_mes(p_mes date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_n       int;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if v_fim > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'O mês % ainda não terminou', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  perform priv.travar_faturas();
  perform pg_advisory_xact_lock(priv.chave_mes(v_empresa, v_ini));
  if priv.mes_fechado(v_empresa, v_ini) then
    raise exception 'O mês % já está fechado', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  select count(*) into v_n from public.atendimento a
  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao in ('agendado', 'em_andamento');
  if v_n > 0 then
    raise exception 'Não dá para fechar %: %. Finalize, cancele ou marque não atendido',
      to_char(v_ini, 'MM/YYYY'),
      case when v_n = 1 then '1 atendimento agendado ou em andamento' else v_n || ' atendimentos agendados ou em andamento' end
      using errcode = '22023';
  end if;
  select count(*) into v_n from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao = 'finalizado' and v.valor is null;
  if v_n > 0 then
    raise exception 'Não dá para fechar %: % sem preço. Preencha o valor antes de fechar', to_char(v_ini, 'MM/YYYY'),
      case when v_n = 1 then '1 serviço' else v_n || ' serviços' end using errcode = '22023';
  end if;
  perform public.gerar_faturas(v_ini);
  insert into public.mes_financeiro (empresa_id, mes, situacao, fechado_em, fechado_por)
  values (v_empresa, v_ini, 'fechado', now(), auth.uid())
  on conflict (empresa_id, mes) do update set situacao = 'fechado', fechado_em = now(), fechado_por = auth.uid();
end $$;

create function public.reabrir_mes(p_mes date, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_m       public.mes_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo da reabertura' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  perform priv.travar_faturas();
  perform pg_advisory_xact_lock(priv.chave_mes(v_empresa, v_ini));
  select * into v_m from public.mes_financeiro where empresa_id = v_empresa and mes = v_ini for update;
  if v_m.id is null or v_m.situacao <> 'fechado' then
    raise exception 'O mês % não está fechado', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  insert into public.mes_reabertura (empresa_id, mes_financeiro_id, usuario_id, motivo, fechado_em_antes)
  values (v_empresa, v_m.id, auth.uid(), v_motivo, v_m.fechado_em);
  update public.mes_financeiro set situacao = 'aberto', fechado_em = null, fechado_por = null where id = v_m.id;
end $$;

revoke execute on function public.resumo_fechamento(date), public.fechar_mes(date), public.reabrir_mes(date, text)
  from public, anon;
grant execute on function public.resumo_fechamento(date), public.fechar_mes(date), public.reabrir_mes(date, text)
  to authenticated;
