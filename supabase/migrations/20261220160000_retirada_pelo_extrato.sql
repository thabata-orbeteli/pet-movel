-- Retiradas a partir do extrato (Tata 20/12): se o Carlos esquecer de lançar, a saída do extrato para o sócio aparece
-- nas Retiradas como "No extrato, falta lançar", com um toque para lançar (não lança sozinho: um Pix para o CPF dele
-- pode ser outra coisa, como um reembolso).
-- - Linhas do extrato do mês marcadas como pró-labore ou retirada de sócio, do sócio pelo CPF (ou do único sócio ativo,
--   quando o CPF não bate com ninguém).
-- - Some da lista quando já há retirada lançada por ela, ou uma lançada à mão do mesmo sócio, mesmo valor, até 3 dias
--   de diferença.
-- - lancar_retirada_extrato(linha, sócio, tipo): data e valor vêm da linha; a retirada guarda a linha (extrato_linha_id).

alter table public.retirada_lancamento add column extrato_linha_id uuid unique references public.extrato_linha(id) on delete set null;
select priv.fk_empresa('public.retirada_lancamento'::regclass, 'extrato_linha_id', 'public.extrato_linha'::regclass);

-- Sócio de uma linha do extrato: pelo CPF (um só que bata); sem CPF que bata, o único sócio ativo.
create function priv.socio_da_linha(p_empresa uuid, p_cpf text) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    (select (array_agg(s.id))[1] from public.socio s
     where s.empresa_id = p_empresa and s.ativo and priv.cpf_confere(p_cpf, s.cpf) having count(*) = 1),
    (select (array_agg(s.id))[1] from public.socio s
     where s.empresa_id = p_empresa and s.ativo having count(*) = 1))
$$;
revoke execute on function priv.socio_da_linha(uuid, text) from public, anon, authenticated;

create function public.lancar_retirada_extrato(p_linha uuid, p_socio uuid, p_tipo text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa;
  if v_l.id is null or v_l.valor >= 0 then
    raise exception 'Linha do extrato não encontrada' using errcode = '22023';
  end if;
  if exists (select 1 from public.retirada_lancamento where extrato_linha_id = p_linha) then
    raise exception 'Esta linha do extrato já foi lançada' using errcode = '22023';
  end if;
  v_id := public.lancar_retirada(p_socio, v_l.data_movimento, p_tipo, -v_l.valor, coalesce(v_l.o_que_foi, 'Do extrato'));
  update public.retirada_lancamento set extrato_linha_id = p_linha where id = v_id;
  return v_id;
end $$;
revoke execute on function public.lancar_retirada_extrato(uuid, uuid, text) from public, anon;
grant execute on function public.lancar_retirada_extrato(uuid, uuid, text) to authenticated;

create or replace function public.retirada_saldo(p_mes date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_terminou boolean;
  v_saldo   jsonb := '{}'::jsonb;
  v_m       date;
  v_r       numeric;
  s         record;
  v_lista   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_terminou := v_fim <= priv.hoje();

  -- meses anteriores: direito pelo resultado − retirado, a partir do primeiro mês com retirada de cada sócio
  select min(r.mes) into v_m from public.retirada_socio_mes r where r.empresa_id = v_empresa and r.mes < v_ini;
  while v_m is not null and v_m < v_ini loop
    v_r := (public.resultado_mes(v_m) -> 'total' ->> 'resultado')::numeric;
    for s in
      select x.socio_id, coalesce(x.sugerida, 0) as direito, coalesce(rs.valor, 0) as retirado
      from priv.retirada_socios(v_empresa, v_m, v_r) x
      left join public.retirada_socio_mes rs on rs.empresa_id = v_empresa and rs.socio_id = x.socio_id and rs.mes = v_m
      where v_m >= (select min(r2.mes) from public.retirada_socio_mes r2
                    where r2.empresa_id = v_empresa and r2.socio_id = x.socio_id)
    loop
      v_saldo := jsonb_set(v_saldo, array[s.socio_id::text],
                           to_jsonb(coalesce((v_saldo ->> s.socio_id::text)::numeric, 0) + s.direito - s.retirado));
    end loop;
    v_m := (v_m + interval '1 month')::date;
  end loop;

  v_r := (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric;
  select coalesce(jsonb_agg(jsonb_build_object(
           'socio_id', x.socio_id, 'nome', x.nome, 'ativo', x.ativo,
           'retirada_padrao', x.retirada_padrao, 'sugerida', x.sugerida,
           'saldo_anterior', coalesce((v_saldo ->> x.socio_id::text)::numeric, 0),
           'direito', d.direito,
           'retirado', coalesce(l.retirado, 0), 'pro_labore', coalesce(l.pro_labore, 0),
           'distribuicao', coalesce(l.retirado, 0) - coalesce(l.pro_labore, 0),
           'pode_retirar', case when d.direito is not null then
             coalesce((v_saldo ->> x.socio_id::text)::numeric, 0) + d.direito - coalesce(l.retirado, 0) end,
           'lancamentos', coalesce(l.lista, '[]'::jsonb),
           'no_extrato', coalesce(e.lista, '[]'::jsonb)) order by x.ordem), '[]'::jsonb)
  into v_lista
  from priv.retirada_socios(v_empresa, v_ini, v_r) x
  cross join lateral (select case when v_terminou then x.sugerida else x.retirada_padrao end as direito) d
  left join lateral (
    select sum(rl.valor) as retirado, sum(rl.valor) filter (where rl.tipo = 'pro_labore') as pro_labore,
           jsonb_agg(jsonb_build_object('id', rl.id, 'data', rl.data, 'tipo', rl.tipo, 'valor', rl.valor,
                                        'observacao', rl.observacao) order by rl.data, rl.created_at) as lista
    from public.retirada_lancamento rl
    where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.data >= v_ini and rl.data < v_fim
  ) l on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', el.id, 'data', el.data_movimento, 'valor', -el.valor, 'nome', el.nome,
                                        'tipo', case when el.tipo = 'pro_labore' then 'pro_labore' else 'distribuicao' end)
                     order by el.data_movimento, el.ordem) as lista
    from public.extrato_linha el
    where el.empresa_id = v_empresa and el.mes = v_ini and el.tipo in ('pro_labore', 'retirada_socio')
      and priv.socio_da_linha(v_empresa, el.cpf_cnpj) = x.socio_id
      and not exists (select 1 from public.retirada_lancamento rl where rl.extrato_linha_id = el.id)
      -- já lançada à mão: mesmo sócio, mesmo valor, até 3 dias de diferença, ainda sem linha do extrato
      and not exists (select 1 from public.retirada_lancamento rl
                      where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.extrato_linha_id is null
                        and rl.valor = -el.valor and abs(rl.data - el.data_movimento) <= 3)
  ) e on true
  where x.ativo or l.retirado is not null;

  return jsonb_build_object('mes', v_ini, 'mes_terminou', v_terminou, 'socios', v_lista);
end $$;
revoke execute on function public.retirada_saldo(date) from public, anon;
grant execute on function public.retirada_saldo(date) to authenticated;
