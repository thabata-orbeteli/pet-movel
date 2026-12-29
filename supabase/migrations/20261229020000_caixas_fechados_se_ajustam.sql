-- Mexeu num dia, os caixas seguintes se reajustam, inclusive os fechados (Thábata 28/12: "quando eu mexi no dia
-- anterior, tem que reajustar tudo o resto"). Antes (1002) a cadeia parava no primeiro caixa fechado.
-- - Fechado com o saldo calculado: saldo inicial, calculado e do fechamento mudam juntos; continua fechado.
-- - Fechado com o dinheiro contado (a equipe conferiu, ou o fechamento usou outro valor): o contado é o dinheiro de
--   verdade e não muda (mesma ideia da 24170000); muda só o calculado, e a tela mostra a diferença. Se a conta batia e
--   deixou de bater, o Carlos é avisado (tipo de sempre: caixa_seguinte_desatualizado).
-- - A reposição digitada não muda.
-- Nada é refeito agora: só quando alguém mexer num caixa.
create or replace function priv.recalcular_caixas_seguintes(p_caixa uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ant       public.caixa_van;
  v_cur       public.caixa_van;
  v_id        uuid;
  v_saldo     numeric;
  v_calculado numeric;
  v_batia     boolean;
begin
  select * into v_ant from public.caixa_van where id = p_caixa;
  if v_ant.id is null then
    return;
  end if;
  -- os updates daqui não disparam a cadeia de novo (caixa_refaz_seguintes)
  perform set_config('priv.refazendo_caixas', 'sim', true);
  for v_id in
    select id from public.caixa_van
    where empresa_id = v_ant.empresa_id and van_id = v_ant.van_id and data > v_ant.data
    order by data
    for update
  loop
    select * into v_cur from public.caixa_van where id = v_id;
    if v_ant.fechado_em is not null then
      v_saldo := coalesce(v_ant.saldo_conferido, 0) + coalesce(v_ant.reposicao, 0);
    else
      v_saldo := coalesce(public.saldo_caixa(v_ant.id), 0);
    end if;
    v_saldo := round(greatest(v_saldo, 0), 2);
    if v_cur.saldo_inicial is distinct from v_saldo then
      update public.caixa_van set saldo_inicial = v_saldo where id = v_id;
      if v_cur.fechado_em is not null then
        v_calculado := public.saldo_caixa(v_id);
        v_batia := v_cur.saldo_conferido is not distinct from greatest(v_cur.saldo_calculado, 0);
        update public.caixa_van set
          saldo_calculado = v_calculado,
          saldo_conferido = case when v_batia and v_cur.equipe_contado is distinct from v_cur.saldo_conferido
                                 then greatest(v_calculado, 0) else v_cur.saldo_conferido end
        where id = v_id;
        if v_batia and v_cur.equipe_contado is not distinct from v_cur.saldo_conferido
           and not exists (select 1 from public.aviso where empresa_id = v_cur.empresa_id and tipo = 'caixa_seguinte_desatualizado'
                             and van_id = v_cur.van_id and data = v_ant.data and resolvido_em is null) then
          insert into public.aviso (empresa_id, tipo, van_id, data, texto)
          values (v_cur.empresa_id, 'caixa_seguinte_desatualizado', v_cur.van_id, v_ant.data,
                  format('O caixa de %s da %s mudou depois que a equipe conferiu o de %s: ela contou R$ %s e agora o calculado é R$ %s. Confira.',
                         to_char(v_ant.data, 'DD/MM'), (select nome from public.van where id = v_cur.van_id), to_char(v_cur.data, 'DD/MM'),
                         replace(to_char(v_cur.saldo_conferido, 'FM999999990.00'), '.', ','),
                         replace(to_char(v_calculado, 'FM999999990.00'), '.', ',')));
        end if;
      end if;
      select * into v_cur from public.caixa_van where id = v_id;
    end if;
    v_ant := v_cur;
  end loop;
  perform set_config('priv.refazendo_caixas', '', true);
end $$;
revoke execute on function priv.recalcular_caixas_seguintes(uuid) from public, anon, authenticated;

-- O aviso agora sai da própria cadeia, só quando o dinheiro contado deixou de bater.
create or replace function priv.avisar_caixa_seguinte(p_empresa uuid, p_van uuid, p_dia date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cx uuid;
begin
  select id into v_cx from public.caixa_van where empresa_id = p_empresa and van_id = p_van and data = p_dia;
  if v_cx is not null then
    perform priv.recalcular_caixas_seguintes(v_cx);
  end if;
end $$;
revoke execute on function priv.avisar_caixa_seguinte(uuid, uuid, date) from public, anon, authenticated;

-- Igual à 200300, sem disparar de dentro da própria cadeia.
create or replace function priv.caixa_refaz_seguintes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ant uuid;
begin
  if coalesce(current_setting('priv.refazendo_caixas', true), '') = 'sim' then
    return null;
  end if;
  if old.fechado_em is not null and new.fechado_em is null then
    select id into v_ant from public.caixa_van
    where empresa_id = new.empresa_id and van_id = new.van_id and data < new.data
    order by data desc limit 1;
    perform priv.recalcular_caixas_seguintes(coalesce(v_ant, new.id));
  elsif new.fechado_em is distinct from old.fechado_em or new.saldo_conferido is distinct from old.saldo_conferido
     or new.reposicao is distinct from old.reposicao then
    perform priv.recalcular_caixas_seguintes(new.id);
  end if;
  return null;
end $$;
revoke execute on function priv.caixa_refaz_seguintes() from public, anon, authenticated;
