-- 1002 · Saldo do caixa se ajusta sozinho (Thábata 16/12, item 5). Quando entra, muda ou sai um movimento num dia
-- que já tem caixa depois (o Carlos lançando dezembro fora de ordem, ou a van sem sinal), o "sobrou do dia anterior"
-- dos caixas seguintes da mesma van é refeito em cadeia, com a mesma regra de quando o caixa abre (anterior fechado:
-- conferido + reposição; aberto: saldo calculado; negativo vira R$ 0). A cadeia para no primeiro caixa fechado: ele
-- não muda, e aí continua o aviso "caixa_seguinte_desatualizado" para o Carlos conferir.

create function priv.recalcular_caixas_seguintes(p_caixa uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ant   public.caixa_van;
  v_cur   public.caixa_van;
  v_saldo numeric;
begin
  select * into v_ant from public.caixa_van where id = p_caixa;
  if v_ant.id is null then
    return;
  end if;
  for v_cur in
    select * from public.caixa_van
    where empresa_id = v_ant.empresa_id and van_id = v_ant.van_id and data > v_ant.data
    order by data
    for update
  loop
    if v_cur.fechado_em is not null then
      exit;
    end if;
    if v_ant.fechado_em is not null then
      v_saldo := coalesce(v_ant.saldo_conferido, 0) + coalesce(v_ant.reposicao, 0);
    else
      v_saldo := coalesce(public.saldo_caixa(v_ant.id), 0);
    end if;
    v_saldo := round(greatest(v_saldo, 0), 2);
    if v_cur.saldo_inicial is distinct from v_saldo then
      update public.caixa_van set saldo_inicial = v_saldo where id = v_cur.id;
      v_cur.saldo_inicial := v_saldo;
    end if;
    v_ant := v_cur;
  end loop;
end $$;
revoke execute on function priv.recalcular_caixas_seguintes(uuid) from public, anon, authenticated;

-- O aviso fica só para quando o caixa seguinte já está fechado (os abertos se ajustam sozinhos).
create or replace function priv.avisar_caixa_seguinte(p_empresa uuid, p_van uuid, p_dia date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_seg public.caixa_van;
  v_cx  uuid;
begin
  select id into v_cx from public.caixa_van where empresa_id = p_empresa and van_id = p_van and data = p_dia;
  if v_cx is not null then
    perform priv.recalcular_caixas_seguintes(v_cx);
  end if;
  select * into v_seg from public.caixa_van where empresa_id = p_empresa and van_id = p_van and data > p_dia
  order by data limit 1;
  if v_seg.id is null or v_seg.fechado_em is null
     or exists (select 1 from public.aviso where empresa_id = p_empresa and tipo = 'caixa_seguinte_desatualizado'
                and van_id = p_van and data = p_dia and resolvido_em is null) then
    return;
  end if;
  insert into public.aviso (empresa_id, tipo, van_id, data, texto)
  values (p_empresa, 'caixa_seguinte_desatualizado', p_van, p_dia,
          format('A %s registrou movimento no caixa de %s depois que o caixa de %s já tinha sido fechado: o saldo inicial de %s não conta esse movimento. Confira.',
                 (select nome from public.van where id = p_van), to_char(p_dia, 'DD/MM'), to_char(v_seg.data, 'DD/MM'), to_char(v_seg.data, 'DD/MM')));
end $$;
revoke execute on function priv.avisar_caixa_seguinte(uuid, uuid, date) from public, anon, authenticated;

-- Movimento da van entra depois do aviso (caixa_do_toque avisa antes de gravar): o gatilho refaz depois de gravar.
create function priv.movimento_refaz_seguintes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.recalcular_caixas_seguintes(coalesce(new.caixa_van_id, old.caixa_van_id));
  return null;
end $$;
revoke execute on function priv.movimento_refaz_seguintes() from public, anon, authenticated;

create trigger movimento_refaz_seguintes after insert or delete or update of valor, tipo, caixa_van_id
  on public.movimento_caixa for each row execute function priv.movimento_refaz_seguintes();

-- Fechar ou reabrir um caixa também refaz os seguintes que ainda estão abertos.
create function priv.caixa_refaz_seguintes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fechado_em is distinct from old.fechado_em or new.saldo_conferido is distinct from old.saldo_conferido
     or new.reposicao is distinct from old.reposicao then
    perform priv.recalcular_caixas_seguintes(new.id);
  end if;
  return null;
end $$;
revoke execute on function priv.caixa_refaz_seguintes() from public, anon, authenticated;

-- (saldo_inicial fica de fora: a própria cadeia muda o saldo inicial e não pode disparar de novo)
create trigger caixa_refaz_seguintes after update of fechado_em, saldo_conferido, reposicao
  on public.caixa_van for each row execute function priv.caixa_refaz_seguintes();
