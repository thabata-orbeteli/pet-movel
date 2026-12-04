-- 0104 · Caixa da van: "Dinheiro do Carlos" (U12; pedido da Thábata 04/12)
-- Entrada de dinheiro que o Carlos deixou na van (troco, emergência). É dinheiro da própria empresa mudando de
-- lugar: soma no saldo do caixa como entrada, mas não é faturamento nem recebimento de cliente. Fica fora do
-- resultado, das faturas e do fluxo de caixa (essas funções só olham 'gasto'/'recebimento'/'vale', e o
-- teste 090 cobra que não mudam).
-- - saldo_caixa: emergência + recebimentos + dinheiro do Carlos − gastos − vales (fechar_caixa e o caixa do dia
--   seguinte usam esta função, então o fechamento já sai com o saldo novo);
-- - registrar_dinheiro_carlos (van, pela fila offline): id do celular (reenvio não duplica), só o caixa da própria
--   van, mesmas regras de dia e de depois do fechamento do gasto; até R$ 1.000 somados no caixa do dia (só o que a
--   van registrou);
-- - lancar_dinheiro_carlos (Carlos, em Caixas do dia): qualquer van e dia até hoje, sem teto; caixa fechado recusa
--   (reabra antes); caixa não aberto abre com o que sobrou no anterior.
-- PROVISÓRIA (D-134): teto de R$ 1.000 por dia pela van; ver docs/decisoes-pendentes.md.

create or replace function public.saldo_caixa(p_caixa uuid) returns numeric
language sql stable security invoker set search_path = '' as $$
  select c.saldo_inicial
       + coalesce(sum(case when m.tipo in ('recebimento', 'dinheiro_carlos') then m.valor else -m.valor end)
                    filter (where not m.apos_fechamento), 0)
  from public.caixa_van c left join public.movimento_caixa m on m.caixa_van_id = c.id
  where c.id = p_caixa
  group by c.saldo_inicial
$$;

-- Van: "Carlos deixou". Devolve 'aplicado', 'repetido' ou 'apos_fechamento' (como o gasto).
create function public.registrar_dinheiro_carlos(p_id uuid, p_valor numeric, p_hora_celular timestamptz,
                                                 p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hora timestamptz := least(p_hora_celular, now());
  v_cx   public.caixa_van;
  v_apos boolean;
begin
  if p_id is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if priv.movimento_repetido(p_id) then
    return 'repetido';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  v_cx := priv.caixa_do_toque(v_hora);   -- só o caixa da própria van (trava o caixa)
  v_apos := v_cx.fechado_em is not null;
  if round(p_valor, 2) + (select coalesce(sum(m.valor), 0) from public.movimento_caixa m
                          where m.caixa_van_id = v_cx.id and m.tipo = 'dinheiro_carlos' and m.id <> p_id
                            -- só o que a van registrou (o lançado pelo Carlos não conta no teto da van)
                            and exists (select 1 from public.usuario u where u.id = m.usuario_id and u.van_id is not null)) > 1000 then
    raise exception 'A van registra até R$ 1.000 deixados pelo Carlos no dia; acima disso, o Carlos lança' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, descricao, hora_celular, usuario_id,
                                      apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'dinheiro_carlos', round(p_valor, 2),
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  if v_apos then
    perform priv.avisar_apos_fechamento(v_cx, 'dinheiro deixado pelo Carlos', p_valor, v_hora);
    return 'apos_fechamento';
  end if;
  return 'aplicado';
end $$;

-- Carlos: lança o dinheiro que deixou numa van, num dia (Caixas do dia). O id vem da tela (clique repetido não duplica).
create function public.lancar_dinheiro_carlos(p_id uuid, p_van uuid, p_data date, p_valor numeric,
                                              p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_mov     public.movimento_caixa;
  v_cx      public.caixa_van;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_van is null or p_data is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  select * into v_mov from public.movimento_caixa where id = p_id;
  if v_mov.id is not null then
    if v_mov.empresa_id = v_empresa and v_mov.tipo = 'dinheiro_carlos'
       and exists (select 1 from public.caixa_van c where c.id = v_mov.caixa_van_id and c.van_id = p_van and c.data = p_data) then
      return 'repetido';
    end if;
    raise exception 'Movimento não encontrado' using errcode = '22023';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 or p_valor > 100000 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.van where id = p_van and empresa_id = v_empresa) then
    raise exception 'Van não encontrada' using errcode = '22023';
  end if;
  if p_data > priv.hoje() then
    raise exception 'Não dá para lançar em dia que ainda não chegou' using errcode = '22023';
  end if;
  perform priv.abrir_caixa_dia(v_empresa, p_van, p_data, now());
  select * into v_cx from public.caixa_van where van_id = p_van and data = p_data and empresa_id = v_empresa for update;
  if v_cx.fechado_em is not null then
    raise exception 'O caixa deste dia já foi fechado; reabra o caixa antes de lançar' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, descricao, hora_celular, usuario_id)
  values (p_id, v_empresa, v_cx.id, 'dinheiro_carlos', round(p_valor, 2),
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), now(), auth.uid())
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  perform priv.avisar_caixa_seguinte(v_empresa, p_van, p_data);   -- dia que já tem caixa depois
  return 'aplicado';
end $$;

revoke execute on function
  public.registrar_dinheiro_carlos(uuid, numeric, timestamptz, text),
  public.lancar_dinheiro_carlos(uuid, uuid, date, numeric, text)
  from public, anon;
grant execute on function
  public.registrar_dinheiro_carlos(uuid, numeric, timestamptz, text),
  public.lancar_dinheiro_carlos(uuid, uuid, date, numeric, text)
  to authenticated;
