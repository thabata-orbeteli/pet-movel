-- Prestadores e dinheiro em caixa separados (Tata 30/12): a retirada do sócio diz quanto foi para prestadores sem NF e quanto
-- foi para o caixa (suprimento das vans). O que sobra dos prestadores vai para o caixa; o saldo final é o mesmo de antes.
alter table public.retirada_parte drop constraint retirada_parte_tipo_check;
alter table public.retirada_parte add constraint retirada_parte_tipo_check check (tipo in ('conta', 'reserva', 'caixa'));
comment on column public.retirada_parte.tipo is 'conta = conta da empresa; reserva = dinheiro para prestadores sem NF; caixa = dinheiro para o caixa (suprimento das vans)';
update public.retirada_parte set descricao = 'Prestadores sem NF' where tipo = 'reserva' and descricao <> 'Prestadores sem NF';

create or replace function priv.dinheiro_inicio(p_empresa uuid) returns date
language sql stable set search_path = '' as $$
  select min(p.data) from public.retirada_parte p where p.empresa_id = p_empresa and p.tipo in ('reserva', 'caixa')
$$;
create or replace function priv.dinheiro_prestadores(p_empresa uuid, p_ate date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce((select sum(case when p.tipo in ('reserva', 'caixa') then p.valor else -p.valor end) from public.retirada_parte p
                   where p.empresa_id = p_empresa and (p.tipo in ('reserva', 'caixa') or p.retirada_id is null) and p.data < p_ate), 0)
         - coalesce((select sum(m.valor) from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
                     where m.empresa_id = p_empresa and m.tipo = 'dinheiro_carlos' and c.data < least(p_ate, priv.hoje() + 1)
                       and c.data >= priv.dinheiro_inicio(p_empresa)), 0)
$$;

create or replace function public.dinheiro_prestadores(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_desde   date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim   := (v_ini + interval '1 month')::date;
  v_desde := priv.dinheiro_inicio(v_empresa);
  return jsonb_build_object(
    'mes', v_ini, 'desde', v_desde,
    -- com quem está: o sócio da última retirada com dinheiro para prestadores
    'socio_id', (select p.socio_id from public.retirada_parte p where p.empresa_id = v_empresa and p.tipo in ('reserva', 'caixa') and p.data < v_fim order by p.data desc, p.created_at desc limit 1),
    'saldo_anterior', priv.dinheiro_prestadores(v_empresa, v_ini),
    'retirado', (select coalesce(sum(p.valor), 0) from public.retirada_parte p
                 where p.empresa_id = v_empresa and p.tipo = 'reserva' and p.data >= v_ini and p.data < v_fim),
    'retirado_caixa', (select coalesce(sum(p.valor), 0) from public.retirada_parte p
                       where p.empresa_id = v_empresa and p.tipo = 'caixa' and p.data >= v_ini and p.data < v_fim),
    'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'data', p.data, 'descricao', p.descricao, 'valor', p.valor)
                                             order by p.descricao, p.data, p.created_at), '[]'::jsonb)
                   from public.retirada_parte p
                   where p.empresa_id = v_empresa and p.tipo = 'conta' and p.retirada_id is null and p.data >= v_ini and p.data < v_fim),
    'suprimentos', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'data', c.data, 'van', vn.nome, 'valor', m.valor)
                                              order by c.data, vn.nome, m.id), '[]'::jsonb)
                    from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id join public.van vn on vn.id = c.van_id
                    where m.empresa_id = v_empresa and m.tipo = 'dinheiro_carlos' and c.data >= greatest(v_ini, v_desde)
                      and c.data < least(v_fim, priv.hoje() + 1) and v_desde is not null),
    'sobra', priv.dinheiro_prestadores(v_empresa, v_fim),
    -- semana paga de quem não emite NF, ainda sem dizer que foi deste dinheiro
    'faltam', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome, 'semana', w.semana, 'livre', w.livre) order by w.nome, w.semana), '[]'::jsonb)
               from (select sp.id, pr.nome, sp.semana, priv.semana_livre(v_empresa, sp.id) as livre
                     from public.semana_pagamento sp join public.prestador pr on pr.id = sp.prestador_id
                     where sp.empresa_id = v_empresa and not pr.emite_nf and sp.pago_em is not null
                       and (sp.pago_em at time zone 'America/Sao_Paulo')::date >= date_trunc('month', coalesce(least(v_desde, v_ini), v_ini))::date
                       and (sp.pago_em at time zone 'America/Sao_Paulo')::date < v_fim) w
               where w.livre > 0));
end $$;

create or replace function public.dividir_retirada(p_id uuid, p_partes jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_r       public.retirada_lancamento;
  x         jsonb;
  c         record;
  v_desc    text;
  v_valor   numeric;
  v_soma    numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_r from public.retirada_lancamento where id = p_id and empresa_id = v_empresa;
  if v_r.id is null then
    raise exception 'Retirada não encontrada' using errcode = '22023';
  end if;
  perform 1 from public.socio where id = v_r.socio_id for update;
  if v_r.tipo = 'pro_labore' and jsonb_array_length(coalesce(p_partes, '[]'::jsonb)) > 0 then
    raise exception 'O pró-labore é só do sócio: marque as contas na distribuição de lucros' using errcode = '22023';
  end if;
  delete from public.retirada_parte where retirada_id = p_id;
  for x in select * from jsonb_array_elements(coalesce(p_partes, '[]'::jsonb)) loop
    if x ->> 'tipo' in ('reserva', 'caixa') then
      v_desc := case x ->> 'tipo' when 'caixa' then 'Dinheiro em caixa' else 'Prestadores sem NF' end;
      v_valor := round((x ->> 'valor')::numeric, 2);
    elsif x ->> 'lancamento_id' is not null or x ->> 'semana_id' is not null then
      select * into c from priv.conta_da_retirada(v_empresa, v_r.socio_id, (x ->> 'lancamento_id')::uuid, (x ->> 'semana_id')::uuid, (x ->> 'valor')::numeric);
      v_desc := c.descricao;
      v_valor := c.valor;
    else
      v_desc := nullif(btrim(x ->> 'descricao'), '');
      v_valor := round((x ->> 'valor')::numeric, 2);
    end if;
    if v_desc is null then
      raise exception 'Diga o que foi pago' using errcode = '22023';
    end if;
    if v_valor is null or v_valor <= 0 then
      raise exception 'Digite o valor de "%"', v_desc using errcode = '22023';
    end if;
    insert into public.retirada_parte (empresa_id, socio_id, retirada_id, tipo, data, lancamento_id, semana_pagamento_id, descricao, valor)
    values (v_empresa, v_r.socio_id, p_id, coalesce(x ->> 'tipo', 'conta'), v_r.data, (x ->> 'lancamento_id')::uuid, (x ->> 'semana_id')::uuid,
            left(v_desc, 200), v_valor);
  end loop;
  select coalesce(sum(valor), 0) into v_soma from public.retirada_parte where retirada_id = p_id;
  if v_soma > v_r.valor then
    raise exception 'As contas somam %, mais que a retirada de %', priv.mt_reais(v_soma), priv.mt_reais(v_r.valor) using errcode = '22023';
  end if;
  perform priv.sincronizar_retirada(v_empresa, v_r.data, v_r.socio_id);
end $$;
