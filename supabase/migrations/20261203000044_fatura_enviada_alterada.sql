-- 0044 · Fatura enviada alterada (T48)
-- - A fatura que já existe acompanha os atendimentos: mudou valor gravado, serviço feito, situação, dia ou
--   cliente de um atendimento (ajuste, "Corrigir serviços", atendimento novo, cancelamento), a fatura daquele
--   cliente e mês é recalculada (total, sem preço, bloqueio) e o saldo anterior dos meses seguintes
--   acompanha. Fatura que ainda não existe continua nascendo só por gerar_faturas (ou pela van, 0043).
-- - O recálculo roda no fim da transação (gatilhos adiados), com a trava de faturas da empresa pega num
--   comando separado (lê tudo já confirmado: dois ajustes simultâneos do mesmo cliente, ou um ajuste e um
--   gerar_faturas, não perdem um ao outro). Ordem das travas em todo lugar: mês → faturas → linhas; por
--   isso fechar_mes e reabrir_mes passam a pegar a do mês primeiro.
-- - fatura.reenviar (calculado, nunca digitado): enviada e com total + saldo anterior diferente do que foi
--   enviado. Aviso 'fatura_reenviar' ligado à fatura (aviso.fatura_id), no máximo um aberto por fatura, com
--   os valores do fim da transação; resolvido sozinho quando a fatura volta a bater ou é reenviada.
-- - marcar_enviada(fatura, total, saldo_anterior): só admin; grava o que a tela mostrou ("Enviei", T55);
--   se a fatura mudou no meio, já fica marcada para reenviar. Fatura bloqueada não se marca.
-- PROVISÓRIA (D-064): ver docs/decisoes-pendentes.md.

alter table public.fatura
  add column saldo_anterior_enviado numeric(12,2),
  add column reenviar boolean not null default false;
update public.fatura set saldo_anterior_enviado = saldo_anterior where enviada_em is not null;

-- ---------------------------------------------------------------- reenviar
create function priv.fatura_reenviar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.reenviar := new.enviada_em is not null
    and (new.total + new.saldo_anterior) is distinct from (coalesce(new.total_enviado, 0) + coalesce(new.saldo_anterior_enviado, 0));
  return new;
end $$;
create trigger fatura_reenviar before insert or update on public.fatura
for each row execute function priv.fatura_reenviar();

alter table public.aviso add column fatura_id uuid references public.fatura(id);
select priv.fk_empresa('public.aviso'::regclass, 'fatura_id', 'public.fatura'::regclass);
create unique index aviso_fatura_aberto_idx on public.aviso (fatura_id) where resolvido_em is null and tipo = 'fatura_reenviar';

-- No fim da transação, com a fatura como ficou: abre/atualiza o aviso, ou resolve se voltou a bater.
create function priv.fatura_avisar_reenviar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_f     public.fatura;
  v_texto text;
begin
  select * into v_f from public.fatura where id = new.id;
  if v_f.reenviar then
    v_texto := format('A fatura de %s de %s mudou depois de enviada: enviado R$ %s, agora R$ %s. Reenvie a cobrança.',
      (select nome from public.cliente where id = v_f.cliente_id), to_char(v_f.mes, 'MM/YYYY'),
      replace(to_char(coalesce(v_f.total_enviado, 0) + coalesce(v_f.saldo_anterior_enviado, 0), 'FM999999990.00'), '.', ','),
      replace(to_char(v_f.total + v_f.saldo_anterior, 'FM999999990.00'), '.', ','));
    update public.aviso set texto = v_texto
    where fatura_id = v_f.id and tipo = 'fatura_reenviar' and resolvido_em is null and texto is distinct from v_texto;
    if not exists (select 1 from public.aviso where fatura_id = v_f.id and tipo = 'fatura_reenviar' and resolvido_em is null) then
      insert into public.aviso (empresa_id, tipo, fatura_id, data, texto)
      values (v_f.empresa_id, 'fatura_reenviar', v_f.id, v_f.mes, v_texto);
    end if;
  elsif auth.uid() is not null then
    -- voltou a bater ou foi reenviada (sem usuário, como numa migração, fica para o Carlos ver)
    update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
    where fatura_id = v_f.id and tipo = 'fatura_reenviar' and resolvido_em is null;
  end if;
  return null;
end $$;
create constraint trigger fatura_avisar_reenviar after update on public.fatura
deferrable initially deferred
for each row when (old.reenviar or new.reenviar)
execute function priv.fatura_avisar_reenviar();

-- ---------------------------------------------------------------- recálculo da fatura existente
create function priv.recalcular_fatura(p_empresa uuid, p_cliente uuid, p_data date) returns void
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
      coalesce((select sum(v.valor) from public.atendimento a
                join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
                join public.atendimento_item_valor v on v.atendimento_item_id = i.id
                where a.empresa_id = p_empresa and a.cliente_id = p_cliente and a.situacao = 'finalizado'
                  and a.data >= v_ini and a.data < v_fim), 0) as total,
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

create function priv.recalcular_fatura_do_atendimento(p_atendimento uuid) returns void
language sql security definer set search_path = '' as $$
  select priv.recalcular_fatura(a.empresa_id, a.cliente_id, a.data) from public.atendimento a where a.id = p_atendimento
$$;

create function priv.atendimento_refaz_fatura() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform priv.recalcular_fatura(old.empresa_id, old.cliente_id, old.data);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform priv.recalcular_fatura(new.empresa_id, new.cliente_id, new.data);
  end if;
  return null;
end $$;
create constraint trigger atendimento_refaz_fatura after insert or delete on public.atendimento
deferrable initially deferred
for each row execute function priv.atendimento_refaz_fatura();
create constraint trigger atendimento_refaz_fatura_upd after update on public.atendimento
deferrable initially deferred
for each row when (old.situacao is distinct from new.situacao or old.data is distinct from new.data
                   or old.cliente_id is distinct from new.cliente_id)
execute function priv.atendimento_refaz_fatura();

create function priv.item_refaz_fatura() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform priv.recalcular_fatura_do_atendimento(old.atendimento_id);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.atendimento_id is distinct from old.atendimento_id) then
    perform priv.recalcular_fatura_do_atendimento(new.atendimento_id);
  end if;
  return null;
end $$;
create constraint trigger item_refaz_fatura after insert or delete on public.atendimento_item
deferrable initially deferred
for each row execute function priv.item_refaz_fatura();
create constraint trigger item_refaz_fatura_upd after update on public.atendimento_item
deferrable initially deferred
for each row when (old.feito is distinct from new.feito or old.atendimento_id is distinct from new.atendimento_id)
execute function priv.item_refaz_fatura();

create function priv.valor_refaz_fatura() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- item apagado junto (cascata): o gatilho do item já recalcula
  perform priv.recalcular_fatura_do_atendimento(i.atendimento_id)
  from public.atendimento_item i where i.id = coalesce(new.atendimento_item_id, old.atendimento_item_id);
  return null;
end $$;
create constraint trigger valor_refaz_fatura after insert or delete on public.atendimento_item_valor
deferrable initially deferred
for each row execute function priv.valor_refaz_fatura();
create constraint trigger valor_refaz_fatura_upd after update on public.atendimento_item_valor
deferrable initially deferred
for each row when (old.valor is distinct from new.valor or old.atendimento_item_id is distinct from new.atendimento_item_id)
execute function priv.valor_refaz_fatura();

revoke execute on function priv.fatura_reenviar(), priv.fatura_avisar_reenviar(),
  priv.recalcular_fatura(uuid, uuid, date), priv.recalcular_fatura_do_atendimento(uuid),
  priv.atendimento_refaz_fatura(), priv.item_refaz_fatura(), priv.valor_refaz_fatura()
  from public, anon, authenticated;

-- ---------------------------------------------------------------- "Enviei" (T55 usa)
-- Grava o total e o saldo anterior que a tela mostrou e foram enviados (se a fatura mudou no meio, ela
-- fica marcada para reenviar na hora).
create function public.marcar_enviada(p_fatura uuid, p_total numeric, p_saldo_anterior numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_f public.fatura;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_total is null or p_saldo_anterior is null or p_total < 0 then
    raise exception 'Diga o total e o saldo anterior enviados' using errcode = '22023';
  end if;
  perform priv.travar_faturas();
  select * into v_f from public.fatura where id = p_fatura and empresa_id = priv.empresa_id() for update;
  if v_f.id is null then
    raise exception 'Fatura não encontrada' using errcode = 'P0002';
  end if;
  if v_f.bloqueada then
    raise exception 'Fatura bloqueada: confira os atendimentos do mês antes de enviar' using errcode = '22023';
  end if;
  update public.fatura
  set enviada_em = now(), total_enviado = round(p_total, 2), saldo_anterior_enviado = round(p_saldo_anterior, 2)
  where id = v_f.id;
end $$;

revoke execute on function public.marcar_enviada(uuid, numeric, numeric) from public, anon;
grant execute on function public.marcar_enviada(uuid, numeric, numeric) to authenticated;

-- ---------------------------------------------------------------- ordem das travas no fechamento
create or replace function public.fechar_mes(p_mes date) returns void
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
  -- ordem das travas: mês, depois faturas (a mesma dos recálculos adiados da 0044)
  perform pg_advisory_xact_lock(priv.chave_mes(v_empresa, v_ini));
  perform priv.travar_faturas();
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

create or replace function public.reabrir_mes(p_mes date, p_motivo text) returns void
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
  -- ordem das travas: mês, depois faturas (a mesma dos recálculos adiados da 0044)
  perform pg_advisory_xact_lock(priv.chave_mes(v_empresa, v_ini));
  perform priv.travar_faturas();
  select * into v_m from public.mes_financeiro where empresa_id = v_empresa and mes = v_ini for update;
  if v_m.id is null or v_m.situacao <> 'fechado' then
    raise exception 'O mês % não está fechado', to_char(v_ini, 'MM/YYYY') using errcode = '22023';
  end if;
  insert into public.mes_reabertura (empresa_id, mes_financeiro_id, usuario_id, motivo, fechado_em_antes)
  values (v_empresa, v_m.id, auth.uid(), v_motivo, v_m.fechado_em);
  update public.mes_financeiro set situacao = 'aberto', fechado_em = null, fechado_por = null where id = v_m.id;
end $$;
