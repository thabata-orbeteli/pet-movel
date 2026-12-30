-- Dinheiro para prestadores sem NF (Tata 30/12):
-- - prestador ganha "Emite NF?" (emite_nf). Quem não emite sai da Nota do mês e da lista do contador.
-- - A retirada do sócio leva só o total em dinheiro, sem nomes. Para quem foi se diz no giro (Retirada dos sócios e Capital Pet).
-- - O suprimento do caixa das vans sempre sai desse dinheiro. O que sobra fica com o sócio, passa de mês e entra no giro.
-- - Se faltar (suprimento + pagamentos > retirado), o saldo fica negativo à mostra, em vez de travar o lançamento.

alter table public.prestador add column emite_nf boolean not null default true;
comment on column public.prestador.emite_nf is 'false = não emite NF: fora da Nota do mês e do contador; é pago com o dinheiro que o sócio retira para isso';

-- o que já foi lançado com nomes dentro da retirada vira o total em dinheiro, e cada nome vira pagamento feito com ele
create temporary table _dinheiro as
select p.retirada_id, p.empresa_id, p.socio_id, min(p.data) as data, sum(p.valor) as valor
from public.retirada_parte p
where p.retirada_id is not null and (p.tipo = 'reserva' or p.semana_pagamento_id is not null)
group by p.retirada_id, p.empresa_id, p.socio_id;
delete from public.retirada_parte where tipo = 'reserva';
update public.retirada_parte set retirada_id = null where semana_pagamento_id is not null and retirada_id is not null;
insert into public.retirada_parte (empresa_id, socio_id, retirada_id, tipo, data, descricao, valor)
select empresa_id, socio_id, retirada_id, 'reserva', data, 'Dinheiro para prestadores sem NF', valor from _dinheiro;
drop table _dinheiro;

-- quando começou e quanto há antes de um dia: retirado − pagamentos − suprimentos das vans
create function priv.dinheiro_inicio(p_empresa uuid) returns date
language sql stable set search_path = '' as $$
  select min(p.data) from public.retirada_parte p where p.empresa_id = p_empresa and p.tipo = 'reserva'
$$;
create function priv.dinheiro_prestadores(p_empresa uuid, p_ate date) returns numeric
language sql stable set search_path = '' as $$
  select coalesce((select sum(case when p.tipo = 'reserva' then p.valor else -p.valor end) from public.retirada_parte p
                   where p.empresa_id = p_empresa and (p.tipo = 'reserva' or p.retirada_id is null) and p.data < p_ate), 0)
         - coalesce((select sum(m.valor) from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
                     where m.empresa_id = p_empresa and m.tipo = 'dinheiro_carlos' and c.data < least(p_ate, priv.hoje() + 1)
                       and c.data >= priv.dinheiro_inicio(p_empresa)), 0)
$$;
revoke execute on function priv.dinheiro_inicio(uuid) from public, anon, authenticated;
revoke execute on function priv.dinheiro_prestadores(uuid, date) from public, anon, authenticated;

create function public.dinheiro_prestadores(p_mes date) returns jsonb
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
    'socio_id', (select p.socio_id from public.retirada_parte p where p.empresa_id = v_empresa and p.tipo = 'reserva' and p.data < v_fim order by p.data desc, p.created_at desc limit 1),
    'saldo_anterior', priv.dinheiro_prestadores(v_empresa, v_ini),
    'retirado', (select coalesce(sum(p.valor), 0) from public.retirada_parte p
                 where p.empresa_id = v_empresa and p.tipo = 'reserva' and p.data >= v_ini and p.data < v_fim),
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
revoke execute on function public.dinheiro_prestadores(date) from public, anon;
grant execute on function public.dinheiro_prestadores(date) to authenticated;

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
    if x ->> 'tipo' = 'reserva' then
      v_desc := coalesce(nullif(btrim(x ->> 'descricao'), ''), 'Dinheiro para prestadores sem NF');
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

create or replace function public.apagar_retirada(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.retirada_lancamento;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform 1 from public.socio s where s.id = (select r.socio_id from public.retirada_lancamento r where r.id = p_id and r.empresa_id = v_empresa) for update;
  if exists (select 1 from public.retirada_lancamento where id = p_id and empresa_id = v_empresa and mes_parceiro is not null) then
    raise exception 'Este valor vem do relatório do parceiro: para tirar, mude em Equipe › Parceiros' using errcode = '22023';
  end if;
  delete from public.retirada_lancamento where id = p_id and empresa_id = v_empresa returning * into v_l;
  if v_l.id is null then
    raise exception 'Retirada não encontrada' using errcode = '22023';
  end if;
  perform priv.sincronizar_retirada(v_empresa, v_l.data, v_l.socio_id);
end $$;

create or replace function public.usar_reserva(p_socio uuid, p_data date, p_lancamento uuid default null, p_semana uuid default null,
                                    p_valor numeric default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  c         record;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Diga a data do pagamento' using errcode = '22023';
  end if;
  if (p_lancamento is null) = (p_semana is null) then
    raise exception 'Escolha a conta paga com a reserva' using errcode = '22023';
  end if;
  perform 1 from public.socio where id = p_socio and empresa_id = v_empresa for update;
  if not found then
    raise exception 'Sócio não encontrado' using errcode = '22023';
  end if;
  select * into c from priv.conta_da_retirada(v_empresa, p_socio, p_lancamento, p_semana, p_valor);
  insert into public.retirada_parte (empresa_id, socio_id, tipo, data, lancamento_id, semana_pagamento_id, descricao, valor)
  values (v_empresa, p_socio, 'conta', p_data, p_lancamento, p_semana, c.descricao, c.valor) returning id into v_id;
  return v_id;
end $$;

create or replace function public.nf_do_mes(p_mes date) returns jsonb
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

  return (
    with pagas as (
      select sp.prestador_id, sp.semana, sp.congelado c
      from public.semana_pagamento sp
      where sp.empresa_id = v_empresa and sp.pago_em is not null
        and priv.mes_da_semana_paga(v_empresa, sp.semana, sp.pago_em) = v_ini
    ),
    valores as (
      select g.prestador_id, g.semana,
             coalesce((c ->> 'valor_diarias')::numeric, 0) + coalesce((c ->> 'valor_horas')::numeric, 0) as semana_valor,
             coalesce((c ->> 'comissoes')::numeric, 0) + coalesce((c ->> 'comissoes_g')::numeric, 0) as comissoes,
             coalesce((c ->> 'extra')::numeric, 0) as extra,
             -- correções de semanas pagas: só a parte de ganho (D-121)
             coalesce((select sum((e ->> 'ganho')::numeric)
                       from jsonb_array_elements(coalesce(c -> 'ajuste_semanas', '[]'::jsonb)) e where e ? 'ganho'), 0) as correcoes,
             coalesce((c ->> 'ajuste')::numeric, 0) as ajuste
      from pagas g
    ),
    ferias as (   -- reserva usada: mês do sábado da semana (domingo a sábado) em que foi paga, como no extrato da semana
      select r.prestador_id, sum(m.valor) as valor
      from public.reserva_movimento m join public.reserva r on r.id = m.reserva_id and r.empresa_id = v_empresa
      where m.empresa_id = v_empresa and m.tipo = 'usado'
        and m.data + (6 - extract(dow from m.data)::int) >= v_ini and m.data + (6 - extract(dow from m.data)::int) < v_fim
      group by r.prestador_id
    ),
    trabalho as (
      select v.prestador_id, sum(v.semana_valor) as semana, sum(v.comissoes) as comissoes, sum(v.extra) as extra,
             sum(v.correcoes) as correcoes, sum(v.ajuste) as ajuste, array_agg(v.semana order by v.semana) as semanas
      from valores v group by v.prestador_id
    ),
    pessoas as (
      select p.id as prestador_id, p.nome, p.funcao, p.forma_pagamento,
             coalesce(t.semana, 0) as semana, coalesce(t.comissoes, 0) as comissoes, coalesce(t.extra, 0) as extra,
             coalesce(t.correcoes, 0) as correcoes, coalesce(t.ajuste, 0) as ajuste, coalesce(f.valor, 0) as ferias,
             coalesce(t.semanas, '{}'::date[]) as semanas
      from trabalho t full join ferias f on f.prestador_id = t.prestador_id
      join public.prestador p on p.id = coalesce(t.prestador_id, f.prestador_id) and p.empresa_id = v_empresa and p.emite_nf
    ),
    semanas as (   -- segundas-feiras cujo sábado cai no mês
      select s::date as semana,
             (select count(*) from public.semana_pagamento sp   -- paga em qualquer mês: não é semana em aberto
              where sp.empresa_id = v_empresa and sp.semana = s::date and sp.pago_em is not null) as pagas
      from generate_series(v_ini - 5, v_fim - 6, interval '1 day') s
      where extract(isodow from s) = 1
    )
    select jsonb_build_object(
      'mes', v_ini,
      'semanas', coalesce((select jsonb_agg(jsonb_build_object('semana', s.semana, 'pagas', s.pagas) order by s.semana) from semanas s), '[]'::jsonb),
      'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
          'prestador_id', x.prestador_id, 'nome', x.nome, 'funcao', x.funcao, 'forma_pagamento', x.forma_pagamento,
          'semana', x.semana, 'comissoes', x.comissoes, 'extra', x.extra, 'correcoes', x.correcoes, 'ajuste', x.ajuste,
          'ferias', x.ferias,
          'total', x.semana + x.comissoes + x.extra + x.correcoes + x.ajuste + x.ferias, 'semanas_pagas', to_jsonb(x.semanas))
        order by x.nome, x.prestador_id) from pessoas x), '[]'::jsonb)
    )
  );
end $$;

CREATE OR REPLACE FUNCTION public.pagamentos_contador(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_nf      jsonb;
  v_linhas  jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_nf  := public.nf_do_mes(v_ini) -> 'pessoas';

  with
  desp as (
    select l.id, l.pago_em as data, case when l.fatura_cartao_id is null then 'despesa' else 'cartao' end as origem,
           fo.nome as fornecedor, coalesce(l.cnpjs, fo.cnpj) as cnpj, l.descricao, cg.rotulo as categoria,
           case when l.fatura_cartao_id is null then l.forma_pagamento
                else 'cartão (fatura ' || to_char(fc.mes, 'MM/YYYY') || ')' end as forma,
           l.valor,
           coalesce(nullif(btrim(l.nf), ''),
                    case when coalesce(fo.usa_recibo, fc2.usa_recibo)
                         then coalesce(nullif(btrim(coalesce(fo.sem_nf_texto, fc2.sem_nf_texto)), ''), 'Relatório') end) as nf,
           null::numeric as valor_nf,
           coalesce(fo.usa_recibo, fc2.usa_recibo, false) as fornecedor_sem_nf,
           case when l.acerto = 'socio_paga' then coalesce(so.nome, 'Sócio')
             || case when rp.id is null then '' when rp.retirada_id is null then ' · com a reserva'
                     else ' · dentro da retirada de ' || to_char(rp.data, 'DD/MM') end end as pago_por_socio,
           case when l.acerto = 'socio_paga' then l.valor else 0 end as valor_socio
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.socio so on so.id = l.acerto_socio_id
    left join public.retirada_parte rp on rp.lancamento_id = l.id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    -- sem fornecedor escolhido: o fornecedor que tem o CNPJ da compra (só quando é um CNPJ só)
    left join lateral (
      select f2.usa_recibo, f2.sem_nf_texto from public.fornecedor f2
      where l.fornecedor_id is null and f2.empresa_id = l.empresa_id and f2.cnpj is not null
        and f2.cnpj = regexp_replace(coalesce(l.cnpjs, ''), '\D', '', 'g')
      order by f2.ativo desc limit 1
    ) fc2 on true
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      -- conta da empresa que o sócio paga: só vai para o contador a que tem NF
      and (l.acerto is distinct from 'socio_paga' or nullif(btrim(l.nf), '') is not null)
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select m.id, c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.rotulo, 'dinheiro',
           m.valor, coalesce(m.nf, 'Cupom (foto)'), null::numeric, false, null::text, 0::numeric
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    join public.van vn on vn.id = c.van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
      -- só com comprovante (foto do cupom ou nota digitada); sem comprovante fica só no controle interno
      and (m.foto is not null or m.nf is not null)
  ),
  sem as (
    select s.id, (s.pago_em at time zone 'America/Sao_Paulo')::date as data, s.prestador_id, p.nome, s.semana,
           round((s.congelado ->> 'total')::numeric, 2) as valor,
           row_number() over (partition by s.prestador_id order by s.pago_em, s.semana) as k
    from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id and p.emite_nf
    where s.empresa_id = v_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
  ),
  prest as (
    select null::uuid, s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor - coalesce(ps.valor, 0), null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end,
           false,
           null::text, 0::numeric
    from sem s
    left join lateral (
      select sum(rp.valor) as valor from public.retirada_parte rp where rp.semana_pagamento_id = s.id
    ) ps on true
    where ps.valor is null or ps.valor < s.valor
  ),
  vales as (
    select null::uuid, v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric, false, null::text, 0::numeric
    from public.vale v join public.prestador p on p.id = v.prestador_id and p.emite_nf
    where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
  ),
  todas as (
    select * from desp union all select * from caixa union all select * from prest union all select * from vales
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id, 'data', t.data, 'origem', t.origem, 'fornecedor', t.fornecedor, 'cnpj', t.cnpj, 'descricao', t.descricao,
           'categoria', t.categoria, 'forma', t.forma, 'valor', t.valor, 'nf', t.nf, 'valor_nf', t.valor_nf,
           'sem_nf', t.nf is null and t.origem in ('despesa', 'cartao', 'caixa'),
           'fornecedor_sem_nf', t.fornecedor_sem_nf, 'pago_por_socio', t.pago_por_socio, 'valor_socio', t.valor_socio)
           order by t.data, t.origem, t.fornecedor nulls last, t.descricao), '[]'::jsonb)
  into v_linhas from todas t;

  return jsonb_build_object('mes', v_ini, 'linhas', v_linhas,
    'total', (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(v_linhas) x),
    'total_socio', (select coalesce(sum((x ->> 'valor_socio')::numeric), 0) from jsonb_array_elements(v_linhas) x));
end $function$;

create or replace function priv.giro_foto(p_empresa uuid, p_mes date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_saldo   numeric;
  v_rec     numeric;
  v_cred    numeric;
  v_dev     int;
  v_sem_fat int;
  v_contas  numeric;
  v_cartao  numeric;
  v_prest   numeric;
  v_multas  numeric;
  v_pagar   numeric;
  v_caixa   numeric;
  v_reserva numeric;
  v_ext     jsonb;
  v_dinh    numeric := priv.dinheiro_prestadores(p_empresa, (date_trunc('month', p_mes) + interval '1 month')::date);
begin
  select s.saldo into v_saldo from public.saldo_conta s where s.empresa_id = p_empresa and s.mes = v_ini;
  -- extrato do banco importado até o último dia: o saldo vem dele (U31)
  v_ext := priv.saldo_extrato(p_empresa, v_fim - 1);
  if v_ext is not null then
    v_saldo := (v_ext ->> 'saldo')::numeric;
  end if;

  with c as (
    select f.cliente_id,
           sum(f.total) - coalesce((select sum(p.valor) from public.pagamento p join public.fatura x on x.id = p.fatura_id
                                    where x.cliente_id = f.cliente_id and p.data < v_fim
                                      and (p.estornado_em is null or (p.estornado_em at time zone 'America/Sao_Paulo')::date >= v_fim)), 0) as aberto
    from public.fatura f
    where f.empresa_id = p_empresa and f.mes <= v_ini
    group by f.cliente_id
  )
  select coalesce(sum(aberto) filter (where aberto > 0), 0), coalesce(-sum(aberto) filter (where aberto < 0), 0),
         count(*) filter (where aberto > 0)
  into v_rec, v_cred, v_dev from c;

  select count(*) into v_sem_fat from public.atendimento a
  where a.empresa_id = p_empresa and a.data < v_fim and a.situacao = 'finalizado'
    and not exists (select 1 from public.fatura f where f.empresa_id = p_empresa and f.cliente_id = a.cliente_id
                    and f.mes = date_trunc('month', a.data)::date);

  select coalesce(sum(l.valor), 0) into v_contas from public.lancamento_financeiro l
  where l.empresa_id = p_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.fatura_cartao_id is null
    and l.data < v_fim and (l.pago_em is null or l.pago_em >= v_fim);

  select coalesce(sum(fc.total), 0) into v_cartao from public.fatura_cartao fc
  where fc.empresa_id = p_empresa and fc.apagado_em is null and fc.mes <= v_ini
    and (fc.pago_em is null or fc.pago_em >= v_fim);

  v_prest := priv.giro_prestadores(p_empresa, v_fim);

  select coalesce(sum(m.valor), 0) into v_multas from public.multa_van m
  where m.empresa_id = p_empresa and (m.data_hora at time zone 'America/Sao_Paulo')::date < v_fim
    and (m.pago_em is null or m.pago_em >= v_fim);

  -- dinheiro nas vans: o último caixa de cada van até o último dia (fechado: o que o Carlos contou; aberto: o calculado)
  select coalesce(sum(case when c.fechado_em is not null then coalesce(c.saldo_conferido, c.saldo_calculado, 0)
                           else greatest(coalesce(public.saldo_caixa(c.id), 0), 0) end), 0)
  into v_caixa
  from (select distinct on (cv.van_id) cv.* from public.caixa_van cv
        where cv.empresa_id = p_empresa and cv.data < v_fim order by cv.van_id, cv.data desc) c;

  -- reservas dos prestadores (dinheiro guardado que é deles): saldo no último dia
  select coalesce(sum(r.saldo_inicial
           + coalesce((select sum(case m.tipo when 'guardado' then m.valor else -m.valor end) from public.reserva_movimento m
                       where m.reserva_id = r.id and case m.tipo when 'guardado' then m.mes <= v_ini else m.data < v_fim end), 0)), 0)
  into v_reserva
  from public.reserva r where r.empresa_id = p_empresa and r.mes_inicio <= v_ini;

  v_pagar := v_contas + v_cartao + v_prest + v_multas + v_cred + v_reserva;

  return jsonb_build_object(
    'mes', v_ini,
    'saldo_conta', v_saldo,
    'saldo_extrato', v_ext,
    'caixa_vans', v_caixa,
    'dinheiro_socio', v_dinh,
    'a_receber', v_rec,
    'clientes_devendo', v_dev,
    'atendimentos_sem_fatura', v_sem_fat,
    'a_pagar', jsonb_build_object('contas', v_contas, 'cartao', v_cartao, 'prestadores', v_prest,
                                  'multas', v_multas, 'credito_clientes', v_cred, 'reservas', v_reserva,
                                  'total', v_pagar),
    'giro', case when v_saldo is not null then v_saldo + v_caixa + v_dinh + v_rec - v_pagar end);
end $$;
