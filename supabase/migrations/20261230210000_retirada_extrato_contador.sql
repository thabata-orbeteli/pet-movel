-- Retirada do sócio, etapa 2 (Tata 30/12): conferência com o extrato, lista do contador e parceiro que deposita para o sócio.
-- - Pix do sócio no extrato mostra o que é dele e o que é conta da empresa (o que foi separado em Retirada dos sócios);
--   conta paga com a retirada não aparece como "no sistema e não no banco", porque não sai da conta com esse valor.
-- - ligar_extrato não aceita mais Pix do sócio nem grava regra para o sócio (estragava as próximas importações).
-- - Pagamentos do mês (contador): a conta paga pela conta pessoal do sócio sai marcada, com o total à parte.
-- - Parceiro que cobra os clientes dele (tipo 'clientes', ex.: Adriano) e deposita na conta pessoal do sócio: a retirada
--   ganha parceiro_id. Conta como recebida pelo sócio, mas não saiu da conta da empresa (fora do extrato e do recibo).
-- - Nota fiscal do mês: os clientes desse parceiro ficam fora do valor, em linha própria.

alter table public.retirada_lancamento add column parceiro_id uuid references public.parceiro(id),
  add constraint retirada_parceiro_check check (parceiro_id is null or (tipo = 'distribuicao' and extrato_linha_id is null));
select priv.fk_empresa('public.retirada_lancamento'::regclass, 'parceiro_id', 'public.parceiro'::regclass);
create index retirada_lancamento_parceiro_idx on public.retirada_lancamento (parceiro_id) where parceiro_id is not null;
comment on column public.retirada_lancamento.parceiro_id is 'Recebido direto do parceiro na conta pessoal do sócio: não saiu da conta da empresa';

-- a retirada de uma linha do extrato: a lançada por ela; a digitada com o mesmo valor, até 3 dias de diferença; ou, num
-- Pix só, as do mesmo dia que somam o valor dele (pró-labore + distribuição lançados separados)
create function priv.extrato_retirada(p_linha uuid) returns jsonb
language sql stable set search_path = '' as $$
  with l as (
    select el.*, priv.socio_da_linha(el.empresa_id, el.cpf_cnpj) as socio from public.extrato_linha el
    where el.id = p_linha and el.tipo in ('pro_labore', 'retirada_socio')
  ),
  livres as (
    select r.*, abs(r.data - l.data_movimento) as dias from l join public.retirada_lancamento r
      on r.empresa_id = l.empresa_id and r.socio_id = l.socio and r.parceiro_id is null and r.extrato_linha_id is null
     and abs(r.data - l.data_movimento) <= 3
  ),
  cand as (
    select 0 as ordem, 0 as dias, array[r.id] as ids, r.data, r.valor from l join public.retirada_lancamento r on r.extrato_linha_id = l.id
    union all
    select 1, v.dias, array[v.id], v.data, v.valor from l join livres v on v.valor = -l.valor
    union all
    select 2, g.dias, g.ids, g.data, g.valor
    from l join (select v.dias, v.data, array_agg(v.id) as ids, sum(v.valor) as valor from livres v group by v.dias, v.data having count(*) > 1) g
      on g.valor = -l.valor
  ),
  c as (select * from cand order by ordem, dias, data, ids limit 1)
  select jsonb_build_object('id', c.ids[1], 'data', c.data, 'valor', c.valor, 'dele', c.valor - coalesce(p.soma, 0), 'partes', coalesce(p.lista, '[]'::jsonb))
  from c
  left join lateral (
    select sum(x.valor) as soma, jsonb_agg(jsonb_build_object('tipo', x.tipo, 'descricao', x.descricao, 'valor', x.valor)
                                           order by x.tipo, x.valor desc, x.id) as lista
    from public.retirada_parte x where x.retirada_id = any (c.ids)
  ) p on true
$$;
revoke execute on function priv.extrato_retirada(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION priv.extrato_itens(p_empresa uuid, p_ini date, p_fim date)
 RETURNS TABLE(tipo text, id uuid, data date, pago boolean, valor numeric, descricao text, pessoa text, nf text, prestador_id uuid, fornecedor_id uuid, cnpj text, recibo boolean, linha_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select 'lancamento', l.id, coalesce(l.pago_em, l.vencimento, l.data), l.pago_em is not null, l.valor,
         coalesce(nullif(btrim(l.descricao), ''), cg.nome), fo.nome, nullif(btrim(l.nf), ''), null::uuid, l.fornecedor_id,
         fo.cnpj, coalesce(fo.usa_recibo, false), v.linha_id
  from public.lancamento_financeiro l
  left join public.fornecedor fo on fo.id = l.fornecedor_id
  left join public.categoria_gasto cg on cg.id = l.categoria_id
  left join public.extrato_vinculo v on v.lancamento_id = l.id
  where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.fatura_cartao_id is null
    and coalesce(l.forma_pagamento, '') not in ('cartao', 'dinheiro')
    and coalesce(l.pago_em, l.vencimento) >= p_ini and coalesce(l.pago_em, l.vencimento) < p_fim
    -- paga pela conta pessoal do sócio: não sai da conta da empresa com este valor
    and (v.linha_id is not null or l.acerto is distinct from 'socio_paga')
  union all
  select 'semana', s.id, (s.pago_em at time zone 'America/Sao_Paulo')::date, true,
         round((s.congelado ->> 'total')::numeric, 2) - ps.valor, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), p.nome, null,
         s.prestador_id, null, null, false, v.linha_id
  from public.semana_pagamento s
  join public.prestador p on p.id = s.prestador_id
  left join public.extrato_vinculo v on v.semana_pagamento_id = s.id
  -- a parte paga com a retirada do sócio não sai da conta da empresa para o prestador
  left join lateral (select coalesce(sum(rp.valor), 0) as valor from public.retirada_parte rp
                     where rp.semana_pagamento_id = s.id) ps on true
  where s.empresa_id = p_empresa and s.pago_em is not null and (v.linha_id is not null or round((s.congelado ->> 'total')::numeric, 2) - ps.valor > 0)
    and (s.congelado ->> 'total')::numeric > 0
    and (s.pago_em at time zone 'America/Sao_Paulo')::date >= p_ini
    and (s.pago_em at time zone 'America/Sao_Paulo')::date < p_fim
  union all
  select 'vale', va.id, va.data, true, va.valor, 'Vale (adiantamento)', p.nome, null, va.prestador_id, null, null, false,
         v.linha_id
  from public.vale va
  join public.prestador p on p.id = va.prestador_id
  left join public.extrato_vinculo v on v.vale_id = va.id
  where va.empresa_id = p_empresa and va.apagado_em is null and va.origem = 'carlos'
    and va.data >= p_ini and va.data < p_fim
  union all
  select 'fatura', f.id, coalesce(f.pago_em, f.vencimento), f.pago_em is not null, f.total,
         'Fatura do cartão ' || to_char(f.mes, 'MM/YYYY') || coalesce(' · ' || c.nome, ''), 'Cartão', null, null, null,
         null, false, v.linha_id
  from public.fatura_cartao f
  left join public.cartao c on c.id = f.cartao_id
  left join public.extrato_vinculo v on v.fatura_cartao_id = f.id
  where f.empresa_id = p_empresa and f.apagado_em is null
    and coalesce(f.pago_em, f.vencimento) >= p_ini and coalesce(f.pago_em, f.vencimento) < p_fim
$function$;

CREATE OR REPLACE FUNCTION public.extrato_mes(p_mes date, p_conta uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date;
  v_linhas  jsonb;
  v_itens   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;

  with ls as (
    select l.*, priv.extrato_nf(l.id) as nf_efetiva from public.extrato_linha l
    where l.empresa_id = v_empresa and l.mes = v_ini and (p_conta is null or l.conta_id = p_conta)
  ),
  it as materialized (
    select i.* from priv.extrato_itens(v_empresa, '2000-01-01', '2100-01-01') i
    where i.linha_id in (select ls.id from ls)
  ),
  vinc as (
    select v.linha_id, jsonb_agg(jsonb_build_object(
             'tipo', it.tipo, 'id', it.id, 'data', it.data, 'valor', v.valor, 'descricao', it.descricao,
             'pessoa', it.pessoa, 'nf', it.nf, 'automatico', v.automatico) order by it.data) as lista
    from public.extrato_vinculo v
    join it on it.id = coalesce(v.lancamento_id, v.semana_pagamento_id, v.vale_id, v.fatura_cartao_id)
    group by v.linha_id
  ),
  -- para onde foi o dinheiro (Thábata 12/12): categoria e "o que foi" de cada lançamento ligado; a fatura do cartão
  -- abre nas compras dela, somadas por categoria e "o que foi"
  destino as (
    select x.linha_id, jsonb_agg(jsonb_build_object('categoria', x.categoria, 'o_que_foi', x.o_que_foi, 'valor', x.valor)
                                 order by x.valor desc) as lista
    from (
      select v.linha_id, cg.rotulo as categoria,
             coalesce(nullif(btrim(lf.o_que_foi), ''), nullif(btrim(lf.descricao), '')) as o_que_foi, sum(v.valor) as valor
      from public.extrato_vinculo v
      join public.lancamento_financeiro lf on lf.id = v.lancamento_id
      left join public.categoria_gasto cg on cg.id = lf.categoria_id
      where v.linha_id in (select ls.id from ls)
      group by 1, 2, 3
      union all
      select v.linha_id, cg.rotulo, nullif(btrim(lf.o_que_foi), ''), sum(lf.valor)
      from public.extrato_vinculo v
      join public.lancamento_financeiro lf on lf.fatura_cartao_id = v.fatura_cartao_id and lf.apagado_em is null
      left join public.categoria_gasto cg on cg.id = lf.categoria_id
      where v.linha_id in (select ls.id from ls)
      group by 1, 2, 3
    ) x
    where x.valor <> 0
    group by x.linha_id
  ),
  -- destinos do saque (U37): caixa de uma van, compra ou outro; pagamento é a ligação de sempre (vinculos)
  saque as (
    select d.linha_id, jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'van_id', d.van_id, 'van', vn.nome,
             'texto', d.texto, 'valor', d.valor) order by d.created_at, d.id) as lista
    from public.extrato_saque_destino d
    left join public.van vn on vn.id = d.van_id
    where d.linha_id in (select ls.id from ls)
    group by d.linha_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'data_lancamento', l.data_lancamento, 'data_movimento', l.data_movimento,
           'historico', l.historico, 'documento', l.documento, 'valor', l.valor, 'saldo', l.saldo,
           'cpf_cnpj', l.cpf_cnpj, 'nome', l.nome, 'tipo', l.tipo, 'nf', l.nf, 'nf_efetiva', l.nf_efetiva,
           'justificativa', l.justificativa, 'conta_id', l.conta_id, 'rotulo', priv.extrato_rotulo(l.tipo),
           'pendente', priv.extrato_pendente(l.tipo, l.nf_efetiva, l.justificativa),
           'vinculos', coalesce(vc.lista, '[]'::jsonb),
           'o_que_foi', l.o_que_foi, 'para_onde', coalesce(de.lista, '[]'::jsonb),
           'saque', priv.extrato_eh_saque(l.historico, l.valor), 'destinos', coalesce(sq.lista, '[]'::jsonb),
           'retirada', priv.extrato_retirada(l.id))
           order by l.data_movimento, l.ordem), '[]'::jsonb)
  into v_linhas
  from ls l left join vinc vc on vc.linha_id = l.id left join destino de on de.linha_id = l.id
    left join saque sq on sq.linha_id = l.id;

  -- o que está no sistema e ainda não ligou a nenhuma linha (para ligar à mão e para a conferência)
  select coalesce(jsonb_agg(jsonb_build_object(
           'tipo', i.tipo, 'id', i.id, 'data', i.data, 'pago', i.pago, 'valor', i.valor, 'descricao', i.descricao,
           'pessoa', i.pessoa, 'nf', i.nf, 'no_mes', i.pago and i.data >= v_ini and i.data < v_fim)
           order by i.data, i.pessoa), '[]'::jsonb)
  into v_itens
  from priv.extrato_itens(v_empresa, v_ini - 31, v_fim + 31) i
  where i.linha_id is null;

  return jsonb_build_object(
    'mes', v_ini,
    'conta_id', p_conta,
    'linhas', v_linhas,
    'sem_ligacao', v_itens,
    'resumo', (select jsonb_build_object(
      'entradas', coalesce(sum(l.valor) filter (where l.valor > 0), 0),
      'saidas', coalesce(-sum(l.valor) filter (where l.valor < 0), 0),
      'clientes', coalesce(sum(l.valor) filter (where l.tipo = 'cliente'), 0),
      'pendentes', count(*) filter (where priv.extrato_pendente(l.tipo, priv.extrato_nf(l.id), l.justificativa)),
      'dinheiro_vans', (select coalesce(sum(p.valor), 0) from public.pagamento p
                        where p.empresa_id = v_empresa and p.origem = 'van' and p.estornado_em is null
                          and p.data >= v_ini and p.data < v_fim))
      from public.extrato_linha l where l.empresa_id = v_empresa and l.mes = v_ini
        and (p_conta is null or l.conta_id = p_conta)));
end $function$;

CREATE OR REPLACE FUNCTION public.ligar_extrato(p_linha uuid, p_itens jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  v_it      record;
  v_achado  record;
  v_prest   uuid;
  v_forn    uuid;
  v_tipo    text;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa;
  if v_l.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  if v_l.valor > 0 and jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) > 0 then
    raise exception 'Só as saídas se ligam a lançamentos' using errcode = '22023';
  end if;

  if v_l.tipo in ('pro_labore', 'retirada_socio') and jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) > 0 then
    raise exception 'Pix do sócio: separe as contas da empresa em Financeiro › Retirada dos sócios' using errcode = '22023';
  end if;

  delete from public.extrato_vinculo where linha_id = p_linha;
  for v_it in select x ->> 'tipo' as tipo, (x ->> 'id')::uuid as id, (x ->> 'valor')::numeric(12,2) as valor
              from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) x loop
    select i.* into v_achado from priv.extrato_itens(v_empresa, '2000-01-01', '2100-01-01') i
    where i.tipo = v_it.tipo and i.id = v_it.id;
    if v_achado.id is null then
      raise exception 'Lançamento não encontrado' using errcode = 'P0002';
    end if;
    if v_achado.linha_id is not null then
      raise exception '"%" já está ligado a outra linha do extrato', v_achado.descricao using errcode = '23505';
    end if;
    insert into public.extrato_vinculo (empresa_id, linha_id, lancamento_id, semana_pagamento_id, vale_id,
                                        fatura_cartao_id, valor)
    values (v_empresa, p_linha,
            case when v_it.tipo = 'lancamento' then v_it.id end, case when v_it.tipo = 'semana' then v_it.id end,
            case when v_it.tipo = 'vale' then v_it.id end, case when v_it.tipo = 'fatura' then v_it.id end,
            coalesce(v_it.valor, v_achado.valor));
    v_prest := coalesce(v_prest, v_achado.prestador_id);
    v_forn  := coalesce(v_forn, v_achado.fornecedor_id);
    v_tipo  := coalesce(v_tipo, case v_it.tipo when 'fatura' then 'cartao' when 'lancamento' then 'fornecedor' else 'prestador' end);
    -- prestador manda na linha (Pix do prestador com a pilha junto: a NF é a dele)
    if v_it.tipo in ('semana', 'vale') then v_tipo := 'prestador'; end if;
  end loop;

  if v_tipo is not null and v_l.tipo not in ('imposto', 'banco', 'pro_labore', 'retirada_socio') then
    update public.extrato_linha set tipo = v_tipo where id = p_linha;
  end if;
  if (v_prest is not null or v_forn is not null) and (v_l.cpf_cnpj is not null or v_l.nome is not null)
     -- a pessoa é sócio: não aprende como fornecedor nem prestador
     and not exists (select 1 from public.socio s where s.empresa_id = v_empresa and s.ativo and priv.cpf_confere(v_l.cpf_cnpj, s.cpf)) then
    insert into public.extrato_regra (empresa_id, pessoa, tipo, prestador_id, fornecedor_id)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome),
            case when v_prest is not null then 'prestador' else 'fornecedor' end,
            v_prest, case when v_prest is null then v_forn end)
    on conflict (empresa_id, pessoa) do update set tipo = excluded.tipo, prestador_id = excluded.prestador_id,
      fornecedor_id = excluded.fornecedor_id;
  end if;
end $function$;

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
    from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id
    where s.empresa_id = v_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
  ),
  prest as (
    select null::uuid, s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor, null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end,
           false,
           case when ps.valor > 0 then ps.socio || case when ps.valor < s.valor then ' · ' || priv.mt_reais(ps.valor) else '' end end,
           coalesce(ps.valor, 0)
    from sem s
    left join lateral (
      select sum(rp.valor) as valor, string_agg(distinct so.nome, ', ') as socio
      from public.retirada_parte rp join public.socio so on so.id = rp.socio_id where rp.semana_pagamento_id = s.id
    ) ps on true
  ),
  vales as (
    select null::uuid, v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric, false, null::text, 0::numeric
    from public.vale v join public.prestador p on p.id = v.prestador_id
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

CREATE OR REPLACE FUNCTION public.notas_fiscais_mes(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_total   numeric;
  v_notas   jsonb;
  v_fora    jsonb;
  v_v_fora  numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  select coalesce(sum(valor), 0) into v_total from priv.faturamento_van(v_empresa, v_ini);

  -- clientes do parceiro que cobra e recebe por fora (ex.: Adriano): fora do valor da nota (Tata 30/12)
  select coalesce(jsonb_agg(jsonb_build_object('parceiro', x.nome, 'clientes', x.clientes, 'valor', x.valor) order by x.nome), '[]'::jsonb),
         coalesce(sum(x.valor), 0)
    into v_fora, v_v_fora
  from (
    select pa.nome, count(distinct a.cliente_id) as clientes, sum(v.valor) as valor
    from public.cliente_parceiro cp
    join public.parceiro pa on pa.id = cp.parceiro_id and pa.tipo = 'clientes'
    join public.atendimento a on a.cliente_id = cp.cliente_id and a.empresa_id = v_empresa and a.situacao = 'finalizado'
                             and a.data >= v_ini and a.data < v_fim
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where cp.empresa_id = v_empresa
    group by pa.id, pa.nome
    having sum(v.valor) <> 0
  ) x;
  v_total := v_total - v_v_fora;

  -- mesma conta de priv.faturamento_van, por cliente marcado
  select coalesce(jsonb_agg(jsonb_build_object(
           'cliente_id', x.cliente_id, 'nome', x.nome, 'documento', x.documento,
           'tipo', case length(x.documento) when 11 then 'PF' when 14 then 'PJ' end,
           'sem_cpf', x.documento is null, 'valor', x.valor) order by x.nome, x.cliente_id), '[]'::jsonb)
    into v_notas
  from (
    select c.id as cliente_id, coalesce(nullif(btrim(n.nf_nome), ''), c.nome) as nome, n.nf_documento as documento,
           sum(v.valor) as valor
    from public.cliente_nf n
    join public.cliente c on c.id = n.cliente_id
    join public.atendimento a on a.cliente_id = c.id and a.empresa_id = v_empresa and a.situacao = 'finalizado'
                             and a.data >= v_ini and a.data < v_fim
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where n.empresa_id = v_empresa and n.emite_nf
      and not exists (select 1 from public.cliente_parceiro cp join public.parceiro pa on pa.id = cp.parceiro_id
                      where cp.cliente_id = c.id and pa.tipo = 'clientes')
    group by c.id, c.nome, n.nf_nome, n.nf_documento
  ) x;

  return jsonb_build_object('mes', v_ini, 'total', v_total, 'notas', v_notas, 'fora', v_fora,
    'sem_tomador', v_total - (select coalesce(sum((e ->> 'valor')::numeric), 0) from jsonb_array_elements(v_notas) e));
end $function$;

CREATE OR REPLACE FUNCTION priv.sincronizar_retirada(p_empresa uuid, p_mes date, p_socio uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ini  date := date_trunc('month', p_mes)::date;
  v_fim  date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_n    int;
  v_soma numeric;
  v_pl   numeric;
  v_parc numeric;
  v_part numeric;
  v_contas numeric;
  v_sug  numeric;
begin
  select count(*), coalesce(sum(l.valor), 0), coalesce(sum(l.valor) filter (where l.tipo = 'pro_labore'), 0),
         coalesce(sum(l.valor) filter (where l.parceiro_id is not null), 0)
  into v_n, v_soma, v_pl, v_parc
  from public.retirada_lancamento l
  where l.empresa_id = p_empresa and l.socio_id = p_socio and l.data >= v_ini and l.data < v_fim;

  v_contas := priv.contas_do_socio(p_empresa, p_socio, v_ini);
  if v_n = 0 and v_contas = 0 then
    delete from public.retirada_socio_mes where empresa_id = p_empresa and mes = v_ini and socio_id = p_socio;
  else
    select coalesce(sum(p.valor), 0) into v_part
    from public.retirada_parte p join public.retirada_lancamento l on l.id = p.retirada_id
    where l.empresa_id = p_empresa and l.socio_id = p_socio and l.data >= v_ini and l.data < v_fim;
    -- sem administrador (conta fixa gerada pela rotina), a sugestão fica como estava
    if priv.is_admin() then
      select s.sugerida into v_sug
      from priv.retirada_socios(p_empresa, v_ini, (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric) s
      where s.socio_id = p_socio;
    else
      select r.sugerida into v_sug from public.retirada_socio_mes r
      where r.empresa_id = p_empresa and r.mes = v_ini and r.socio_id = p_socio;
    end if;
    insert into public.retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore, transferido, sugerida, confirmado_por, confirmado_em)
    values (p_empresa, v_ini, p_socio, v_soma - v_part + v_contas, v_pl, v_soma - v_parc, v_sug, auth.uid(), now())
    on conflict (empresa_id, mes, socio_id) do update set
      valor = excluded.valor, pro_labore = excluded.pro_labore, transferido = excluded.transferido, sugerida = excluded.sugerida,
      confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  end if;

  if not exists (select 1 from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.mes = v_ini) then
    delete from public.retirada_mes where empresa_id = p_empresa and mes = v_ini;
  else
    insert into public.retirada_mes (empresa_id, mes, valor, pro_labore, transferido, sugerida, confirmado_por, confirmado_em)
    select p_empresa, v_ini, sum(r.valor), sum(r.pro_labore), sum(coalesce(r.transferido, r.valor)), sum(r.sugerida), auth.uid(), now()
    from public.retirada_socio_mes r where r.empresa_id = p_empresa and r.mes = v_ini
    on conflict (empresa_id, mes) do update set
      valor = excluded.valor, pro_labore = excluded.pro_labore, transferido = excluded.transferido, sugerida = excluded.sugerida,
      confirmado_por = excluded.confirmado_por, confirmado_em = excluded.confirmado_em;
  end if;
end $function$;

drop function public.lancar_retirada(uuid, date, text, numeric, text, jsonb);

CREATE FUNCTION public.lancar_retirada(p_socio uuid, p_data date, p_tipo text, p_valor numeric, p_observacao text DEFAULT NULL::text, p_partes jsonb DEFAULT NULL::jsonb, p_parceiro uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_data is null then
    raise exception 'Diga a data da retirada' using errcode = '22023';
  end if;
  if p_tipo is null or p_tipo not in ('pro_labore', 'distribuicao') then
    raise exception 'Diga se é pró-labore ou distribuição de lucros' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 then
    raise exception 'Digite o valor da retirada' using errcode = '22023';
  end if;
  if not exists (select 1 from public.socio s where s.id = p_socio and s.empresa_id = v_empresa and s.ativo) then
    raise exception 'Sócio não encontrado ou inativo' using errcode = '22023';
  end if;
  if p_parceiro is not null then
    if p_tipo <> 'distribuicao' then
      raise exception 'O que o parceiro deposita não é pró-labore' using errcode = '22023';
    end if;
    if not exists (select 1 from public.parceiro pa where pa.id = p_parceiro and pa.empresa_id = v_empresa and pa.tipo = 'clientes') then
      raise exception 'Parceiro não encontrado' using errcode = '22023';
    end if;
  end if;
  insert into public.retirada_lancamento (empresa_id, socio_id, data, tipo, valor, observacao, parceiro_id)
  values (v_empresa, p_socio, p_data, p_tipo, round(p_valor, 2), nullif(btrim(coalesce(p_observacao, '')), ''), p_parceiro)
  returning id into v_id;
  if jsonb_array_length(coalesce(p_partes, '[]'::jsonb)) > 0 then
    perform public.dividir_retirada(v_id, p_partes);   -- já soma o mês
  else
    perform priv.sincronizar_retirada(v_empresa, p_data, p_socio);
  end if;
  return v_id;
end $function$;
revoke execute on function public.lancar_retirada(uuid, date, text, numeric, text, jsonb, uuid) from public, anon;
grant execute on function public.lancar_retirada(uuid, date, text, numeric, text, jsonb, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.retirada_saldo(p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa  uuid := priv.empresa_id();
  v_ini      date := date_trunc('month', p_mes)::date;
  v_fim      date;
  v_terminou boolean;
  v_saldo    jsonb := '{}'::jsonb;
  v_m        date;
  v_r        numeric;
  s          record;
  v_lista    jsonb;
  v_semanas  jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  v_fim := (v_ini + interval '1 month')::date;
  v_terminou := v_fim <= priv.hoje();

  select coalesce(jsonb_object_agg(so.id::text, so.saldo_inicial), '{}'::jsonb) into v_saldo
  from public.socio so where so.empresa_id = v_empresa and so.saldo_desde <= v_ini;

  -- meses anteriores: desde saldo_desde ou, sem ele, do primeiro mês com retirada do sócio
  select min(coalesce(so.saldo_desde, (select min(r.mes) from public.retirada_socio_mes r where r.socio_id = so.id)))
  into v_m from public.socio so where so.empresa_id = v_empresa;
  while v_m is not null and v_m < v_ini loop
    v_r := (public.resultado_mes(v_m) -> 'total' ->> 'resultado')::numeric;
    for s in
      select x.socio_id, coalesce(x.sugerida, 0) as direito, coalesce(ex.valor, 0) as extra,
             priv.contas_do_socio(v_empresa, x.socio_id, v_m) as contas,
             coalesce((select sum(rl.valor) - coalesce(sum((select sum(p.valor) from public.retirada_parte p where p.retirada_id = rl.id)), 0)
                       from public.retirada_lancamento rl
                       where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.data >= v_m
                         and rl.data < (v_m + interval '1 month')::date),
                      -- mês confirmado do jeito antigo, sem lançamento
                      (select r.valor from public.retirada_socio_mes r where r.empresa_id = v_empresa and r.socio_id = x.socio_id and r.mes = v_m and r.transferido is null),
                      0) as dele
      from priv.retirada_socios(v_empresa, v_m, v_r) x
      join public.socio so on so.id = x.socio_id
      left join public.retirada_extra ex on ex.empresa_id = v_empresa and ex.socio_id = x.socio_id and ex.mes = v_m
      where v_m >= coalesce(so.saldo_desde, (select min(r2.mes) from public.retirada_socio_mes r2
                                             where r2.empresa_id = v_empresa and r2.socio_id = x.socio_id))
    loop
      v_saldo := jsonb_set(v_saldo, array[s.socio_id::text],
        to_jsonb(coalesce((v_saldo ->> s.socio_id::text)::numeric, 0) + s.direito + s.extra - s.contas - s.dele));
    end loop;
    v_m := (v_m + interval '1 month')::date;
  end loop;

  v_r := (public.resultado_mes(v_ini) -> 'total' ->> 'resultado')::numeric;
  select coalesce(jsonb_agg(jsonb_build_object(
           'socio_id', x.socio_id, 'nome', x.nome, 'ativo', x.ativo,
           'retirada_padrao', x.retirada_padrao, 'sugerida', x.sugerida,
           'saldo_desde', so.saldo_desde, 'saldo_inicial', so.saldo_inicial,
           'saldo_anterior', c.anterior,
           'direito', d.direito,
           'retirado', c.retirado, 'pro_labore', coalesce(l.pro_labore, 0),
           'distribuicao', c.retirado - coalesce(l.pro_labore, 0),
           'de_parceiro', coalesce(l.de_parceiro, 0),
           'da_empresa', c.partes, 'dele', c.retirado - c.partes,
           'contas_dele', c.contas, 'extra', c.extra,
           'a_receber', c.anterior - (c.retirado - c.partes),
           'pode_retirar', case when d.direito is not null then
             c.anterior + d.direito + c.extra - c.contas - (c.retirado - c.partes) end,
           'reserva', priv.reserva_do_socio(v_empresa, x.socio_id, v_fim),
           'reserva_usos', coalesce(ru.lista, '[]'::jsonb),
           'contas_empresa', coalesce(ce.lista, '[]'::jsonb),
           'contas_dele_lista', coalesce(cd.lista, '[]'::jsonb),
           'lancamentos', coalesce(l.lista, '[]'::jsonb),
           'no_extrato', coalesce(e.lista, '[]'::jsonb)) order by x.ordem), '[]'::jsonb)
  into v_lista
  from priv.retirada_socios(v_empresa, v_ini, v_r) x
  join public.socio so on so.id = x.socio_id
  cross join lateral (select case when v_terminou then x.sugerida else x.retirada_padrao end as direito) d
  left join lateral (
    select sum(rl.valor) as retirado, sum(rl.valor) filter (where rl.tipo = 'pro_labore') as pro_labore,
           sum(rl.valor) filter (where rl.parceiro_id is not null) as de_parceiro,
           sum((select sum(p.valor) from public.retirada_parte p where p.retirada_id = rl.id)) as partes,
           jsonb_agg(jsonb_build_object('id', rl.id, 'data', rl.data, 'tipo', rl.tipo, 'valor', rl.valor, 'observacao', rl.observacao,
                       'parceiro', (select pa.nome from public.parceiro pa where pa.id = rl.parceiro_id),
                       'partes', coalesce((select jsonb_agg(jsonb_build_object('tipo', p.tipo, 'descricao', p.descricao, 'valor', p.valor,
                                             'lancamento_id', p.lancamento_id, 'semana_id', p.semana_pagamento_id) order by p.tipo, p.valor desc, p.id)
                                           from public.retirada_parte p where p.retirada_id = rl.id), '[]'::jsonb))
                     order by rl.data, rl.created_at) as lista
    from public.retirada_lancamento rl
    where rl.empresa_id = v_empresa and rl.socio_id = x.socio_id and rl.data >= v_ini and rl.data < v_fim
  ) l on true
  cross join lateral (
    select coalesce((v_saldo ->> x.socio_id::text)::numeric, 0) as anterior, coalesce(l.retirado, 0) as retirado,
           coalesce(l.partes, 0) as partes, priv.contas_do_socio(v_empresa, x.socio_id, v_ini) as contas,
           coalesce((select ex.valor from public.retirada_extra ex
                     where ex.empresa_id = v_empresa and ex.socio_id = x.socio_id and ex.mes = v_ini), 0) as extra
  ) c
  -- pagamentos feitos com a reserva no mês
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', p.id, 'data', p.data, 'descricao', p.descricao, 'valor', p.valor) order by p.data, p.created_at) as lista
    from public.retirada_parte p
    where p.empresa_id = v_empresa and p.socio_id = x.socio_id and p.retirada_id is null and p.data >= v_ini and p.data < v_fim
  ) ru on true
  -- contas da empresa que o sócio paga: as do mês e as de antes que ele ainda não pegou
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', lf.id, 'descricao', coalesce(nullif(btrim(lf.descricao), ''), fo.nome, cg.rotulo),
             'valor', lf.valor, 'vencimento', coalesce(lf.vencimento, lf.data), 'parcela', case when lf.parcela_total is not null
               then lf.parcela_numero || '/' || lf.parcela_total end,
             'situacao', case when p.id is null then 'falta' when p.retirada_id is null then 'reserva' else 'pegou' end, 'pego_em', p.data)
             order by (p.id is not null), coalesce(lf.vencimento, lf.data), lf.created_at) as lista
    from public.lancamento_financeiro lf
    left join public.fornecedor fo on fo.id = lf.fornecedor_id
    left join public.categoria_gasto cg on cg.id = lf.categoria_id
    left join public.retirada_parte p on p.lancamento_id = lf.id
    where lf.empresa_id = v_empresa and lf.acerto_socio_id = x.socio_id and lf.acerto = 'socio_paga' and lf.apagado_em is null
      and (lf.mes = v_ini or (lf.mes < v_ini and p.id is null) or (p.data >= v_ini and p.data < v_fim))
  ) ce on true
  -- contas do sócio que a empresa paga (convênio), no mês
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', lf.id, 'descricao', coalesce(nullif(btrim(lf.descricao), ''), fo.nome, cg.rotulo), 'valor', lf.valor)
                     order by coalesce(lf.vencimento, lf.data), lf.created_at) as lista
    from public.lancamento_financeiro lf
    left join public.fornecedor fo on fo.id = lf.fornecedor_id
    left join public.categoria_gasto cg on cg.id = lf.categoria_id
    where lf.empresa_id = v_empresa and lf.acerto_socio_id = x.socio_id and lf.acerto = 'do_socio' and lf.apagado_em is null and lf.mes = v_ini
  ) cd on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('id', el.id, 'data', el.data_movimento, 'valor', -el.valor, 'nome', el.nome,
                                        'tipo', case when el.tipo = 'pro_labore' then 'pro_labore' else 'distribuicao' end)
                     order by el.data_movimento, el.ordem) as lista
    from public.extrato_linha el
    where el.empresa_id = v_empresa and el.mes = v_ini and el.tipo in ('pro_labore', 'retirada_socio')
      and priv.socio_da_linha(v_empresa, el.cpf_cnpj) = x.socio_id
      -- já lançada: por ela, à mão com o mesmo valor, ou em partes no mesmo dia (um Pix só)
      and priv.extrato_retirada(el.id) is null
  ) e on true
  where x.ativo or l.retirado is not null;

  -- semanas pagas de prestadores que podem ter saído pela conta do sócio
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'nome', w.nome, 'semana', w.semana, 'livre', w.livre) order by w.semana desc, w.nome), '[]'::jsonb)
  into v_semanas
  from (select sp.id, pr.nome, sp.semana, priv.semana_livre(v_empresa, sp.id) as livre
        from public.semana_pagamento sp join public.prestador pr on pr.id = sp.prestador_id
        where sp.empresa_id = v_empresa and sp.pago_em is not null and sp.semana >= v_ini - 35 and sp.semana < v_fim) w
  where w.livre > 0;

  return jsonb_build_object('mes', v_ini, 'mes_terminou', v_terminou, 'socios', v_lista, 'semanas', v_semanas);
end $function$;

CREATE OR REPLACE FUNCTION public.apagar_parceiro(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_empresa uuid := priv.empresa_id();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if not exists (select 1 from public.parceiro where id = p_id and empresa_id = v_empresa) then
    raise exception 'Parceiro não encontrado' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.lancamento_financeiro where parceiro_id = p_id)
     or exists (select 1 from public.cliente_parceiro where parceiro_id = p_id)
     or exists (select 1 from public.retirada_lancamento where parceiro_id = p_id) then
    raise exception 'Este parceiro já tem lançamentos ou clientes: desative em vez de apagar' using errcode = '22023';
  end if;
  delete from public.parceiro where id = p_id;
end $function$;
