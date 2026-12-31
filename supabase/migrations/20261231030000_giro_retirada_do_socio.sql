-- Giro da empresa: entra no a pagar o que falta o sócio receber (Tata 31/12: "o que falta pra ele receber ainda… o inteiro ou
-- o previsto… mas o dinheiro que ele já pegou já tem que sair").
-- Mesma conta do "Ainda pode retirar" de Sócios (public.retirada_saldo), mês a mês numa passada só, para o histórico não
-- refazer todos os meses anteriores a cada linha. A escolha (retirada padrão ou resultado todo) é a retirada_extra do mês,
-- a mesma da tela Sócios.

-- {'AAAA-MM-01': [{socio_id, nome, saldo_anterior, direito, extra, contas, pegou, falta, passa}]}, de p_de até p_ate.
-- falta: negativo = pegou a mais. passa: a parte do sócio no resultado acima da retirada, quanto vira extra no "resultado todo".
create function priv.socios_a_receber(p_empresa uuid, p_de date, p_ate date) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_de    date := date_trunc('month', p_de)::date;
  v_ate   date := date_trunc('month', p_ate)::date;
  v_m     date;
  v_r     numeric;
  v_fecha boolean;
  v_saldo jsonb := '{}'::jsonb;
  v_ant   numeric;
  v_dir   numeric;
  v_falta numeric;
  v_mes   jsonb;
  v_out   jsonb := '{}'::jsonb;
  s       record;
begin
  select least(min(coalesce(so.saldo_desde, (select min(r.mes) from public.retirada_socio_mes r where r.socio_id = so.id))), v_de)
  into v_m from public.socio so where so.empresa_id = p_empresa;
  while v_m is not null and v_m <= v_ate loop
    v_r := (public.resultado_mes(v_m) -> 'total' ->> 'resultado')::numeric;
    v_fecha := priv.mes_terminou(p_empresa, v_m);
    v_mes := '[]'::jsonb;
    for s in
      select x.socio_id, x.nome, x.ativo, x.sugerida, x.retirada_padrao, x.ordem, so.saldo_desde, so.saldo_inicial,
             coalesce(so.saldo_desde, (select min(r2.mes) from public.retirada_socio_mes r2 where r2.empresa_id = p_empresa and r2.socio_id = x.socio_id)) as comeca,
             sum(x.sugerida) over () as sugerida_total, coalesce(ex.valor, 0) as extra,
             priv.contas_do_socio(p_empresa, x.socio_id, v_m) as contas,
             coalesce((select sum(rl.valor) - coalesce(sum((select sum(p.valor) from public.retirada_parte p where p.retirada_id = rl.id)), 0)
                       from public.retirada_lancamento rl
                       where rl.empresa_id = p_empresa and rl.socio_id = x.socio_id and rl.data >= v_m
                         and rl.data < (v_m + interval '1 month')::date),
                      (select r.valor from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.socio_id = x.socio_id and r.mes = v_m and r.transferido is null),
                      0) as pegou
      from priv.retirada_socios(p_empresa, v_m, v_r) x
      join public.socio so on so.id = x.socio_id
      left join public.retirada_extra ex on ex.empresa_id = p_empresa and ex.socio_id = x.socio_id and ex.mes = v_m
      order by x.ordem
    loop
      continue when s.saldo_desde > v_m;
      v_ant := coalesce((v_saldo ->> s.socio_id::text)::numeric, case when s.saldo_desde is not null then s.saldo_inicial end, 0);
      v_dir := case when v_fecha then s.sugerida else s.retirada_padrao end;
      v_falta := v_ant + coalesce(v_dir, 0) + s.extra - s.contas - s.pegou;
      if s.ativo or s.pegou <> 0 then
        v_mes := v_mes || jsonb_build_object('socio_id', s.socio_id, 'nome', s.nome, 'saldo_anterior', v_ant, 'direito', coalesce(v_dir, 0),
          'extra', s.extra, 'contas', s.contas, 'pegou', s.pegou, 'falta', v_falta,
          'passa', case when s.sugerida_total > 0 then greatest(round((v_r - s.sugerida_total) * s.sugerida / s.sugerida_total, 2), 0) else 0 end);
      end if;
      -- o que passa para o mês seguinte; quem não tem começo (saldo inicial ou retirada) não acumula
      if s.comeca <= v_m then
        v_saldo := jsonb_set(v_saldo, array[s.socio_id::text], to_jsonb(v_ant + coalesce(s.sugerida, 0) + s.extra - s.contas - s.pegou));
      end if;
    end loop;
    if v_m >= v_de then
      v_out := v_out || jsonb_build_object(v_m::text, v_mes);
    end if;
    v_m := (v_m + interval '1 month')::date;
  end loop;
  return v_out;
end $$;
revoke execute on function priv.socios_a_receber(uuid, date, date) from public, anon, authenticated;

-- A receber dos clientes de parceiro que deposita direto para o sócio: entra no a receber e sai aqui, porque o "falta receber"
-- do sócio já desconta esse dinheiro (entrada e saída, como nos outros relatórios).
create function priv.giro_parceiro_socio(p_empresa uuid, p_mes date) returns numeric
language sql stable set search_path = '' as $$
  with d as (select (date_trunc('month', p_mes) + interval '1 month')::date as fim)
  select coalesce(sum(greatest(x.aberto, 0)), 0) from (
    select sum(f.total - coalesce((select sum(p.valor) from public.pagamento p
                                   where p.fatura_id = f.id and p.data < d.fim
                                     and (p.estornado_em is null or (p.estornado_em at time zone 'America/Sao_Paulo')::date >= d.fim)), 0)) as aberto
    from public.fatura f, d
    where f.empresa_id = p_empresa and f.mes < d.fim and priv.fatura_do_parceiro(f.id, true)
    group by f.cliente_id) x;
$$;
revoke execute on function priv.giro_parceiro_socio(uuid, date) from public, anon, authenticated;

-- A foto do giro com os sócios: soma as duas linhas no a pagar e tira do giro. Quem pegou a mais conta 0 (desconta dele no
-- mês seguinte).
create function priv.giro_com_socios(p_empresa uuid, p_mes date, p_socios jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_foto jsonb := priv.giro_foto(p_empresa, p_mes);
  v_parc numeric := priv.giro_parceiro_socio(p_empresa, p_mes);
  v_tira numeric;
begin
  select v_parc + coalesce(sum(greatest((x ->> 'falta')::numeric, 0)), 0) into v_tira from jsonb_array_elements(p_socios) x;
  return v_foto || jsonb_build_object('socios', coalesce(p_socios, '[]'::jsonb), 'parceiro_socio', v_parc,
    'a_pagar', jsonb_set(v_foto -> 'a_pagar', '{total}', to_jsonb((v_foto -> 'a_pagar' ->> 'total')::numeric + v_tira)),
    'giro', (v_foto ->> 'giro')::numeric - v_tira);
end $$;
revoke execute on function priv.giro_com_socios(uuid, date, jsonb) from public, anon, authenticated;

create or replace function public.giro_empresa(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_antes   date := (date_trunc('month', p_mes) - interval '1 month')::date;
  v_soc     jsonb;
  v_atual   jsonb;
  v_ant     jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_soc   := priv.socios_a_receber(v_empresa, v_antes, v_ini);
  v_atual := priv.giro_com_socios(v_empresa, v_ini, v_soc -> v_ini::text);
  v_ant   := priv.giro_com_socios(v_empresa, v_antes, v_soc -> v_antes::text);
  return jsonb_build_object(
    'mes', v_ini,
    'mes_terminou', priv.mes_terminou(v_empresa, v_ini),
    'atual', v_atual,
    'anterior', v_ant,
    'variacao', ((v_atual ->> 'giro')::numeric - (v_ant ->> 'giro')::numeric));
end $$;

create or replace function public.giro_historico(p_de date, p_ate date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_de      date := date_trunc('month', p_de)::date;
  v_ate     date := date_trunc('month', p_ate)::date;
  v_mes     date;
  v_soc     jsonb;
  v_foto    jsonb;
  v_ant     jsonb;
  v_lista   jsonb := '[]'::jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_de is null or v_ate is null or v_de > v_ate then
    raise exception 'Diga o período do histórico' using errcode = '22023';
  end if;
  if v_de < (v_ate - interval '59 months')::date then
    raise exception 'O histórico do giro vai até 60 meses' using errcode = '22023';
  end if;
  v_mes := (v_de - interval '1 month')::date;
  v_soc := priv.socios_a_receber(v_empresa, v_mes, v_ate);
  v_ant := priv.giro_com_socios(v_empresa, v_mes, v_soc -> v_mes::text);
  v_mes := v_de;
  while v_mes <= v_ate loop
    v_foto := priv.giro_com_socios(v_empresa, v_mes, v_soc -> v_mes::text);
    v_lista := v_lista || jsonb_build_array(v_foto || jsonb_build_object(
      'mes_terminou', priv.mes_terminou(v_empresa, v_mes),
      'variacao', ((v_foto ->> 'giro')::numeric - (v_ant ->> 'giro')::numeric)));
    v_ant := v_foto;
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  return v_lista;
end $$;
