-- 0077 · Brechas achadas na T81 (ataques da etapa 5) — R70 e R71
-- R70 (B1): registrar_gasto da van respondia "Foto do cupom inválida" para id de categoria só do mês (Contador, DAS) e
--   "Escolha a categoria do gasto" para id inexistente: a van confirmava que a categoria existia. Agora categoria só
--   do mês tem a mesma resposta que inexistente, antes da foto.
-- R71 (B2): salvar_lancamento (DAS) olhava se o p_id era parcelado sem filtrar a empresa: o admin de outra empresa
--   recebia "DAS não se parcela" para um lançamento parcelado da A. Agora só lançamentos da própria empresa.

create or replace function public.registrar_gasto(p_id uuid, p_valor numeric, p_categoria uuid, p_hora_celular timestamptz,
                                                  p_foto text default null, p_descricao text default null)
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
  v_cx := priv.caixa_do_toque(v_hora);
  v_apos := v_cx.fechado_em is not null;
  if not exists (select 1 from public.categoria_gasto where id = p_categoria and empresa_id = v_cx.empresa_id and ativa
                   and uso <> 'mes') then
    raise exception 'Escolha a categoria do gasto' using errcode = '22023';
  end if;
  -- a foto só pode estar na pasta da própria van
  if p_foto is not null and (length(p_foto) > 200 or p_foto !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]+$'
                             or p_foto not like v_cx.empresa_id::text || '/' || v_cx.van_id::text || '/%') then
    raise exception 'Foto do cupom inválida' using errcode = '22023';
  end if;
  insert into public.movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, descricao,
                                      hora_celular, usuario_id, apos_fechamento)
  values (p_id, v_cx.empresa_id, v_cx.id, 'gasto', round(p_valor, 2), p_categoria, p_foto,
          nullif(left(btrim(coalesce(p_descricao, '')), 300), ''), p_hora_celular, auth.uid(), v_apos)
  on conflict (id) do nothing;
  if not found then   -- reenvio simultâneo do mesmo id
    return case when priv.movimento_repetido(p_id) then 'repetido' end;
  end if;
  if v_apos then
    perform priv.avisar_apos_fechamento(v_cx, 'um gasto', p_valor, v_hora);
    return 'apos_fechamento';
  end if;
  return 'aplicado';
end $$;

create or replace function public.salvar_lancamento(
  p_id uuid, p_data date, p_mes date, p_categoria uuid, p_descricao text, p_valor numeric,
  p_divisao text, p_vans uuid[] default null, p_valores numeric[] default null, p_tipo text default 'despesa',
  p_parcelas int default 1
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_vans    uuid[];
  v_vals    numeric[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.categoria_gasto c where c.id = p_categoria and c.empresa_id = v_empresa and c.codigo = 'das') then
    return priv.salvar_lancamento_parcelas(p_id, p_data, p_mes, p_categoria, p_descricao, p_valor, p_divisao,
                                           p_vans, p_valores, p_tipo, p_parcelas);
  end if;
  -- DAS
  if coalesce(p_tipo, 'despesa') <> 'despesa' then
    raise exception 'DAS é despesa' using errcode = '22023';
  end if;
  if coalesce(p_parcelas, 1) <> 1 then
    raise exception 'DAS não se parcela' using errcode = '22023';
  end if;
  if p_mes is null or p_data is null then
    raise exception 'Diga a data e o mês de referência' using errcode = '22023';
  end if;
  if date_trunc('month', p_mes) <> date_trunc('month', p_data) then
    raise exception 'O DAS entra no mês em que foi pago: o mês de referência é o mês da data' using errcode = '22023';
  end if;
  if p_id is not null and exists (select 1 from public.lancamento_financeiro where id = p_id and empresa_id = v_empresa
                                     and parcela_grupo is not null) then
    raise exception 'DAS não se parcela' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor > 1000000 or p_valor <> round(p_valor, 2) then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  select array_agg(d.van_id order by vn.nome, vn.id), array_agg(d.valor order by vn.nome, vn.id) into v_vans, v_vals
  from priv.dividir_por_peso(p_valor, v_empresa, p_mes) d join public.van vn on vn.id = d.van_id;
  if v_vans is null then
    raise exception 'Digite o faturamento de referência de cada van' using errcode = '22023';
  end if;
  return priv.salvar_lancamento_parcelas(p_id, p_data, p_mes, p_categoria, p_descricao, p_valor, 'por_van',
                                         v_vans, v_vals, 'despesa', 1);
end $$;
