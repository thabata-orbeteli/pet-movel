-- Apagar o vale no Pagamento semanal tira o vale também do caixa da van (Thábata 24/12). Antes o movimento ficava no
-- caixa e o saldo continuava descontando.
-- - O registro do vale continua guardado (quem, quando e por quê), agora sem o movimento, que sai do caixa.
-- - Caixa aberto: o saldo é calculado dos movimentos, então sobe sozinho.
-- - Caixa fechado: não precisa reabrir. O saldo calculado sobe o valor do vale; o saldo do fechamento sobe junto quando
--   era o calculado (bateu). Se a equipe contou outro valor, o contado é o dinheiro de verdade e não muda.
-- - Vale que chegou depois do fechamento nunca entrou no saldo: só sai da lista.
-- - Os caixas seguintes abertos se refazem (1002); se o seguinte já está fechado, fica o aviso de sempre.

-- vale do caixa sem movimento: só o apagado
do $$
declare v_nome text;
begin
  select conname into strict v_nome from pg_constraint
  where conrelid = 'public.vale'::regclass and contype = 'c'
    and pg_get_constraintdef(oid) like '%origem%' and pg_get_constraintdef(oid) like '%movimento_caixa_id%';
  execute format('alter table public.vale drop constraint %I', v_nome);
end $$;
alter table public.vale add constraint vale_movimento_do_caixa check (
  case when origem = 'caixa' then movimento_caixa_id is not null or apagado_em is not null
       else movimento_caixa_id is null end);

-- Igual à 0099, mais: o movimento sai quando nenhum vale aponta mais para ele (só apagar_vale solta a ligação).
create or replace function priv.movimento_vale_fixo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.tipo = 'vale' and exists (select 1 from public.vale v where v.movimento_caixa_id = old.id)
       and not priv.mt_excluindo(old.empresa_id) then
      raise exception 'Vale do caixa não se apaga aqui: apague o vale na semana de pagamento, com motivo' using errcode = '22023';
    end if;
    return old;
  end if;
  if (old.tipo = 'vale' or new.tipo = 'vale')
     and (new.tipo, new.valor, new.prestador_id, new.caixa_van_id) is distinct from (old.tipo, old.valor, old.prestador_id, old.caixa_van_id) then
    raise exception 'Vale do caixa não muda aqui: apague o vale na semana de pagamento e lance o certo' using errcode = '22023';
  end if;
  return new;
end $$;

create or replace function public.apagar_vale(p_vale uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_motivo  text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_mov     public.movimento_caixa;
  v_cx      public.caixa_van;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Diga o motivo' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'Motivo longo demais (até 300 letras)' using errcode = '22023';
  end if;
  select movimento_caixa_id into v_id from public.vale
  where id = p_vale and empresa_id = v_empresa and apagado_em is null
  for update;
  if not found then
    raise exception 'Vale não encontrado ou já apagado' using errcode = 'P0002';
  end if;
  update public.vale set apagado_em = now(), apagado_por = auth.uid(), motivo_apagado = v_motivo, movimento_caixa_id = null
  where id = p_vale;
  if v_id is null then
    return;   -- vale do Carlos: não passou pelo caixa
  end if;

  select c.* into v_cx from public.caixa_van c join public.movimento_caixa m on m.caixa_van_id = c.id
  where m.id = v_id for update of c;
  select * into v_mov from public.movimento_caixa where id = v_id;
  delete from public.movimento_caixa where id = v_id;
  if v_mov.apos_fechamento then
    return;
  end if;
  if v_cx.fechado_em is not null then
    update public.caixa_van set
      saldo_calculado = v_cx.saldo_calculado + v_mov.valor,
      saldo_conferido = case when v_cx.saldo_conferido = greatest(v_cx.saldo_calculado, 0)
                             then greatest(v_cx.saldo_calculado + v_mov.valor, 0) else v_cx.saldo_conferido end
    where id = v_cx.id;
  end if;
  perform priv.avisar_caixa_seguinte(v_empresa, v_cx.van_id, v_cx.data);
end $$;
