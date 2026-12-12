-- 0143 · Categorias em grupos (Thábata 10-12/12, D-162). Dois níveis: grupo › categoria; a mesma lista serve para
-- despesas, cartão, extrato e caixa da van. Relatórios somam por grupo e abrem por categoria. O nome não repete o
-- grupo ("Vans › Manutenção"); o mesmo nome pode existir em grupos diferentes. As categorias antigas são renomeadas
-- (mesmo id) ou juntadas na nova (as despesas, gastos do caixa, fornecedores e contas fixas passam para a nova e a
-- antiga fica desativada); nada é apagado. "Manutenção e equipamentos" e "Material de construção" (Leroy etc.) vão
-- para Outros › Diversos: cada compra se classifica pelo que foi.
-- Fornecedor que não emite NF: o texto que sai no lugar da NF passa a ser do cadastro (sem_nf_texto; vazio =
-- "Relatório"), ex.: o contador com "NF lançada pela contabilidade" (Thábata 12/12).

alter table public.categoria_gasto add column grupo text check (grupo is null or (btrim(grupo) <> '' and length(grupo) <= 60));
alter table public.categoria_gasto add column rotulo text
  generated always as (case when grupo is null then nome else grupo || ' › ' || nome end) stored;
alter table public.categoria_gasto drop constraint categoria_gasto_empresa_id_nome_key;
create unique index categoria_gasto_grupo_nome_idx on public.categoria_gasto (empresa_id, lower(coalesce(grupo, '')), lower(nome));

alter table public.fornecedor add column sem_nf_texto text check (sem_nf_texto is null or length(sem_nf_texto) <= 60);

-- Lista nova de uma empresa (rodar de novo não duplica). velhos = nomes antigos (sem grupo) que viram esta categoria.
create function priv.categorias_grupos(_e uuid) returns void
language plpgsql set search_path = '' as $$
declare
  r      record;
  v_alvo uuid;
  v_vel  record;
begin
  perform set_config('pet.fatura_cartao', 'sim', true);  -- compras do cartão também mudam de categoria
  for r in select * from (values
    ('Vans', 'Combustível', 10, 'ambos', array['Combustível', 'Gasolina']),
    ('Vans', 'Manutenção', 11, 'mes', array['Mecânica', 'Manutenção']),
    ('Vans', 'Peças e equipamentos', 12, 'mes', array[]::text[]),
    ('Vans', 'Lavagem', 13, 'ambos', array[]::text[]),
    ('Vans', 'Estacionamento', 14, 'ambos', array['Estacionamento']),
    ('Vans', 'Multas', 15, 'mes', array['Multas e licenciamento']),
    ('Vans', 'IPVA e licenciamento', 16, 'mes', array[]::text[]),
    ('Gerador', 'Manutenção', 20, 'mes', array[]::text[]),
    ('Gerador', 'Peças e equipamentos', 21, 'mes', array[]::text[]),
    ('Aquecedor', 'Gás', 30, 'ambos', array['GLP']),
    ('Aquecedor', 'Manutenção', 31, 'mes', array[]::text[]),
    ('Aquecedor', 'Peças e equipamentos', 32, 'mes', array[]::text[]),
    ('Equipamentos de banho e tosa', 'Compra', 40, 'mes', array[]::text[]),
    ('Equipamentos de banho e tosa', 'Manutenção de máquinas', 41, 'mes', array[]::text[]),
    ('Equipamentos de banho e tosa', 'Manutenção de secador', 42, 'mes', array[]::text[]),
    ('Equipamentos de banho e tosa', 'Manutenção de soprador', 43, 'mes', array[]::text[]),
    ('Equipamentos de banho e tosa', 'Afiação de tesouras', 44, 'mes', array[]::text[]),
    ('Insumos', 'Produtos', 50, 'ambos', array['Produtos']),
    ('Insumos', 'Laços, bandanas, gravatas e adesivos', 51, 'mes', array['Laços e bandanas']),
    ('Insumos', 'Toalhas', 52, 'mes', array['Toalhas', 'Laços, bandanas e toalhas']),
    ('Insumos', 'Água e limpeza', 53, 'ambos', array['Água e limpeza', 'Água', 'Material de limpeza']),
    ('Equipe', 'Alimentação', 60, 'ambos', array['Alimentação', 'Almoço Carlos']),
    ('Equipe', 'Uniformes', 61, 'mes', array[]::text[]),
    ('Equipe', 'Férias', 62, 'mes', array[]::text[]),
    ('Transporte', 'Pessoas', 70, 'ambos', array['Transporte']),
    ('Transporte', 'Envio de equipamentos', 71, 'ambos', array[]::text[]),
    ('Administrativo', 'Sistemas e telefone', 80, 'mes', array['Sistemas e telefone', 'Rastreador']),
    ('Administrativo', 'Contador', 81, 'mes', array['Contador']),
    ('Administrativo', 'Material de escritório', 82, 'mes', array[]::text[]),
    ('Impostos', 'Outros impostos', 91, 'mes', array['Impostos']),
    ('Financeiro', 'Tarifas', 100, 'mes', array['Tarifas e financiamento']),
    ('Financeiro', 'Financiamento e juros', 101, 'mes', array[]::text[]),
    ('Outros', 'Diversos', 110, 'ambos', array['Diversos', 'Manutenção e equipamentos', 'Material de construção'])
  ) v(grupo, nome, ordem, uso, velhos) loop
    select c.id into v_alvo from public.categoria_gasto c
    where c.empresa_id = _e and c.grupo = r.grupo and lower(c.nome) = lower(r.nome);
    if v_alvo is null then
      select c.id into v_alvo from public.categoria_gasto c
      where c.empresa_id = _e and c.grupo is null and c.codigo is null and c.nome = any(r.velhos)
      order by array_position(r.velhos, c.nome), c.ativa desc limit 1;
      if v_alvo is null then
        insert into public.categoria_gasto (empresa_id, grupo, nome, ordem, uso)
        values (_e, r.grupo, r.nome, r.ordem, r.uso) returning id into v_alvo;
      else
        update public.categoria_gasto set grupo = r.grupo, nome = r.nome, ordem = r.ordem, uso = r.uso, ativa = true
        where id = v_alvo;
      end if;
    end if;
    -- as outras antigas: o que estava nelas passa para a nova, e elas ficam desativadas
    for v_vel in select c.id from public.categoria_gasto c
                 where c.empresa_id = _e and c.grupo is null and c.codigo is null and c.nome = any(r.velhos) and c.id <> v_alvo loop
      update public.lancamento_financeiro set categoria_id = v_alvo where categoria_id = v_vel.id;
      update public.movimento_caixa set categoria_gasto_id = v_alvo where categoria_gasto_id = v_vel.id;
      update public.fornecedor set categoria_id = v_alvo where categoria_id = v_vel.id;
      update public.conta_fixa set categoria_id = v_alvo where categoria_id = v_vel.id;
      update public.categoria_gasto set ativa = false where id = v_vel.id;
    end loop;
  end loop;
  update public.categoria_gasto set grupo = 'Impostos', ordem = 90 where empresa_id = _e and codigo = 'das';
  perform set_config('pet.fatura_cartao', '', true);
end $$;
revoke all on function priv.categorias_grupos(uuid) from public, anon, authenticated;

select priv.categorias_grupos(e.id) from public.empresa e;

-- Uber e Zul (e todo fornecedor que já não emitia NF): "Relatório"
update public.fornecedor set sem_nf_texto = 'Relatório' where usa_recibo and sem_nf_texto is null;

-- Despesas do mês por categoria: a chave passa a ser "Grupo › Categoria" (o mesmo nome existe em grupos diferentes);
-- a tela agrupa pelo que vem antes do " › ". Prestadores e Reservas ficam sem grupo.
create or replace function priv.categorias_mes(p_empresa uuid, p_ini date, p_res jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with
  base as (
    select cg.rotulo as categoria, l.valor
    from public.lancamento_financeiro l join public.categoria_gasto cg on cg.id = l.categoria_id
    where l.empresa_id = p_empresa and l.apagado_em is null and l.tipo = 'despesa' and l.mes = p_ini
    union all
    select cg.rotulo, mv.valor
    from public.movimento_caixa mv
    join public.caixa_van c on c.id = mv.caixa_van_id
    join public.categoria_gasto cg on cg.id = mv.categoria_gasto_id
    where mv.empresa_id = p_empresa and mv.tipo = 'gasto'
      and c.data >= p_ini and c.data < (p_ini + interval '1 month')::date
    union all
    select 'Prestadores', (p_res -> 'total' ->> 'prestadores')::numeric
    union all
    select 'Reservas', (p_res -> 'total' ->> 'reservas')::numeric
  ),
  soma as (select b.categoria, sum(b.valor) as valor from base b group by b.categoria having sum(b.valor) <> 0)
  select coalesce(jsonb_agg(jsonb_build_object('categoria', s.categoria, 'valor', s.valor)
                            order by s.valor desc, s.categoria), '[]'::jsonb)
  from soma s
$$;

create or replace function public.pagamentos_contador(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
    select l.pago_em as data, case when l.fatura_cartao_id is null then 'despesa' else 'cartao' end as origem,
           fo.nome as fornecedor, fo.cnpj, l.descricao, cg.rotulo as categoria,
           case when l.fatura_cartao_id is null then l.forma_pagamento
                else 'cartão (fatura ' || to_char(fc.mes, 'MM/YYYY') || ')' end as forma,
           l.valor, coalesce(nullif(btrim(l.nf), ''), case when fo.usa_recibo then coalesce(nullif(btrim(fo.sem_nf_texto), ''), 'Relatório') end) as nf, null::numeric as valor_nf
    from public.lancamento_financeiro l
    left join public.fornecedor fo on fo.id = l.fornecedor_id
    left join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fatura_cartao fc on fc.id = l.fatura_cartao_id
    where l.empresa_id = v_empresa and l.apagado_em is null and l.tipo = 'despesa'
      and l.pago_em >= v_ini and l.pago_em < v_fim
  ),
  caixa as (
    select c.data, 'caixa', null::text, null::text,
           coalesce(nullif(btrim(m.descricao), ''), 'Gasto do caixa') || ' · ' || vn.nome, cg.rotulo, 'dinheiro',
           m.valor, null::text, null::numeric
    from public.movimento_caixa m
    join public.caixa_van c on c.id = m.caixa_van_id
    join public.van vn on vn.id = c.van_id
    left join public.categoria_gasto cg on cg.id = m.categoria_gasto_id
    where m.empresa_id = v_empresa and m.tipo = 'gasto' and c.data >= v_ini and c.data < v_fim
  ),
  sem as (
    select (s.pago_em at time zone 'America/Sao_Paulo')::date as data, s.prestador_id, p.nome, s.semana,
           round((s.congelado ->> 'total')::numeric, 2) as valor,
           row_number() over (partition by s.prestador_id order by s.pago_em, s.semana) as k
    from public.semana_pagamento s join public.prestador p on p.id = s.prestador_id
    where s.empresa_id = v_empresa and s.pago_em is not null
      and (s.pago_em at time zone 'America/Sao_Paulo')::date >= v_ini
      and (s.pago_em at time zone 'America/Sao_Paulo')::date < v_fim
  ),
  prest as (
    select s.data, 'prestador', s.nome, null::text, 'Semana de ' || to_char(s.semana, 'DD/MM/YYYY'), 'Prestadores',
           null::text, s.valor, null::text,
           case when s.k = 1 then (select (x ->> 'total')::numeric from jsonb_array_elements(coalesce(v_nf, '[]'::jsonb)) x
                                   where (x ->> 'prestador_id')::uuid = s.prestador_id) end
    from sem s
  ),
  vales as (
    select v.data, 'vale', p.nome, null::text, 'Vale (adiantamento)' || coalesce(' · ' || nullif(btrim(v.obs), ''), ''),
           'Prestadores', case v.origem when 'caixa' then 'dinheiro (caixa da van)' end, v.valor, null::text, null::numeric
    from public.vale v join public.prestador p on p.id = v.prestador_id
    where v.empresa_id = v_empresa and v.apagado_em is null and v.data >= v_ini and v.data < v_fim
  ),
  todas as (
    select * from desp union all select * from caixa union all select * from prest union all select * from vales
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'data', t.data, 'origem', t.origem, 'fornecedor', t.fornecedor, 'cnpj', t.cnpj, 'descricao', t.descricao,
           'categoria', t.categoria, 'forma', t.forma, 'valor', t.valor, 'nf', t.nf, 'valor_nf', t.valor_nf,
           'sem_nf', t.nf is null and t.origem in ('despesa', 'cartao', 'caixa'))
           order by t.data, t.origem, t.fornecedor nulls last, t.descricao), '[]'::jsonb)
  into v_linhas from todas t;

  return jsonb_build_object('mes', v_ini, 'linhas', v_linhas,
    'total', (select coalesce(sum((x ->> 'valor')::numeric), 0) from jsonb_array_elements(v_linhas) x));
end $$;

create or replace function priv.extrato_nf(p_linha uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce(
    (select nullif(btrim(l.nf), '') from public.extrato_linha l where l.id = p_linha),
    (select string_agg(distinct coalesce(nullif(btrim(lf.nf), ''), case when fo.usa_recibo then coalesce(nullif(btrim(fo.sem_nf_texto), ''), 'Relatório') end), ', ')
     from public.extrato_vinculo v
     join public.lancamento_financeiro lf on lf.id = v.lancamento_id
     left join public.fornecedor fo on fo.id = lf.fornecedor_id
     where v.linha_id = p_linha
       -- Pix do prestador com uma compra junto (a pilha): a NF é a do prestador, digitada
       and not exists (select 1 from public.extrato_vinculo p where p.linha_id = p_linha
                       and (p.semana_pagamento_id is not null or p.vale_id is not null))))
$$;

create or replace function public.previsao_proximo_mes(p_mes date default null, p_hoje date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_hoje    date := coalesce(p_hoje, priv.hoje());
  v_ini     date := coalesce(date_trunc('month', p_mes)::date, (date_trunc('month', v_hoje) + interval '1 month')::date);
  v_fim     date := (v_ini + interval '1 month')::date;
  v_ult     int  := extract(day from (v_fim - 1))::int;
  v_meta    jsonb;
  v_fat     jsonb;
  v_contas  jsonb;
  v_total   numeric;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;

  v_meta := public.meta_mes_acompanhamento(v_ini, v_hoje);

  with
  agenda as (
    select a.data, a.van_id, a.cliente_id, i.pet_id, i.servico_id
    from public.atendimento a
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    where a.empresa_id = v_empresa and a.data >= v_ini and a.data < v_fim and a.situacao <> 'cancelado'
  ),
  proj as (
    select r.id as rec, r.cliente_id, d::date as dia, r.van_id, r.posicao
    from public.recorrencia r
    join public.cliente c on c.id = r.cliente_id and c.ativo
    cross join generate_series(greatest(v_ini, v_hoje), v_fim - 1, interval '1 day') d
    where r.empresa_id = v_empresa and public.recorrencia_cai_em(r, d::date)
      and not exists (select 1 from public.atendimento a
                      where a.cliente_id = r.cliente_id
                        and (a.data_projetada = d::date or (a.data = d::date and a.situacao <> 'cancelado')))
  ),
  criador as (
    select distinct on (cliente_id, dia) cliente_id, dia, van_id from proj order by cliente_id, dia, posicao, rec
  ),
  projetado as (
    select distinct cr.dia as data, cr.van_id, cr.cliente_id, ri.pet_id, ri.servico_id
    from criador cr
    join proj p on p.cliente_id = cr.cliente_id and p.dia = cr.dia
    join public.recorrencia_item ri on ri.recorrencia_id = p.rec
  ),
  itens as (
    select t.*, public.preco_vigente(t.pet_id, t.servico_id, t.data) as preco
    from (select *, false as projecao from agenda union all select *, true from projetado) t
  ),
  vans as (
    select vn.id, vn.nome from public.van vn
    where vn.empresa_id = v_empresa and (vn.ativa or exists (select 1 from itens where itens.van_id = vn.id))
  )
  select jsonb_build_object(
    'total', coalesce((select sum(preco) from itens), 0),
    'atendimentos', (select count(distinct (cliente_id, data)) from itens),
    'atendimentos_projetados', (select count(distinct (cliente_id, data)) from itens where projecao),
    'itens', (select count(*) from itens),
    'sem_preco', (select count(*) from itens where preco is null),
    'vans', (select coalesce(jsonb_agg(jsonb_build_object(
               'van_id', vs.id, 'nome', vs.nome,
               'faturamento', coalesce((select sum(preco) from itens where itens.van_id = vs.id), 0),
               'atendimentos', (select count(distinct (cliente_id, data)) from itens where itens.van_id = vs.id))
             order by vs.nome, vs.id), '[]'::jsonb) from vans vs))
  into v_fat;

  with contas as (
    select 'despesa' as origem, l.vencimento, l.descricao, cg.rotulo as categoria, f.nome as fornecedor, l.valor,
           false as previsto
    from public.lancamento_financeiro l
    join public.categoria_gasto cg on cg.id = l.categoria_id
    left join public.fornecedor f on f.id = l.fornecedor_id
    where l.empresa_id = v_empresa and l.tipo = 'despesa' and l.apagado_em is null and l.pago_em is null
      and l.fatura_cartao_id is null and l.vencimento >= v_ini and l.vencimento < v_fim
    union all
    select 'fatura', fc.vencimento, 'Fatura do cartão ' || to_char(fc.mes, 'MM/YYYY'), 'Cartão', null, fc.total, false
    from public.fatura_cartao fc
    where fc.empresa_id = v_empresa and fc.apagado_em is null and fc.pago_em is null
      and fc.vencimento >= v_ini and fc.vencimento < v_fim
    union all
    select 'conta_fixa', v_ini + (least(cf.dia_vencimento, v_ult) - 1), cf.descricao, cg.rotulo, f.nome, cf.valor, true
    from public.conta_fixa cf
    join public.categoria_gasto cg on cg.id = cf.categoria_id
    left join public.fornecedor f on f.id = cf.fornecedor_id
    where cf.empresa_id = v_empresa and cf.ativa and cg.uso <> 'van' and cg.codigo is distinct from 'das'
      and not exists (select 1 from public.van vn where vn.id in (cf.van1_id, cf.van2_id) and not vn.ativa)
      and not exists (select 1 from public.lancamento_financeiro l where l.conta_fixa_id = cf.id and l.mes = v_ini)
      and (cf.created_at at time zone 'America/Sao_Paulo')::date <= v_ini + (least(cf.dia_vencimento, v_ult) - 1)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'origem', origem, 'vencimento', vencimento, 'descricao', descricao, 'categoria', categoria,
           'fornecedor', fornecedor, 'valor', valor, 'previsto', previsto) order by vencimento, descricao), '[]'::jsonb),
         coalesce(sum(valor), 0)
  into v_contas, v_total
  from contas;

  return jsonb_build_object(
    'mes', v_ini,
    'dias_uteis', v_meta -> 'dias_uteis',
    'meta', v_meta -> 'meta',
    'meta_digitada', v_meta -> 'meta_digitada',
    'faturamento', v_fat,
    'diferenca_meta', case when v_meta ->> 'meta' is not null
                           then (v_fat ->> 'total')::numeric - (v_meta ->> 'meta')::numeric end,
    'contas', v_contas,
    'contas_total', v_total,
    'saldo', (v_fat ->> 'total')::numeric - v_total);
end $$;

create or replace function public.importar_fornecedores(p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  r         jsonb;
  v_nome    text;
  v_cnpj    text;
  v_catn    text;
  v_cat     uuid;
  v_recibo  boolean;
  v_f       public.fornecedor;
  v_novos   int := 0;
  v_atual   int := 0;
  v_iguais  int := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha não tem fornecedores' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 2000 then
    raise exception 'No máximo 2000 fornecedores por vez' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_linhas) loop
    v_nome := nullif(btrim(regexp_replace(coalesce(r ->> 'nome', ''), '\s+', ' ', 'g')), '');
    if v_nome is null or length(v_nome) > 120 then
      raise exception 'Fornecedor sem nome (ou nome longo demais)' using errcode = '22023';
    end if;
    v_cnpj := nullif(regexp_replace(coalesce(r ->> 'cnpj', ''), '[^0-9]', '', 'g'), '');
    if v_cnpj is not null and v_cnpj !~ '^([0-9]{11}|[0-9]{14})$' then
      raise exception 'CNPJ ou CPF inválido: %', v_nome using errcode = '22023';
    end if;
    v_catn := nullif(btrim(r ->> 'categoria'), '');
    v_cat := null;
    if v_catn is not null then
      -- "Grupo › Categoria" (ou "Grupo > Categoria"); só o nome vale quando ele não se repete em outro grupo
      v_catn := regexp_replace(v_catn, '\s*(›|>)\s*', ' › ', 'g');
      select c.id into v_cat from public.categoria_gasto c
      where c.empresa_id = v_empresa and c.ativa and c.uso <> 'van' and c.codigo is distinct from 'das'
        and lower(c.rotulo) = lower(v_catn);
      if v_cat is null and (select count(*) from public.categoria_gasto c where c.empresa_id = v_empresa and c.ativa
          and c.uso <> 'van' and c.codigo is distinct from 'das' and lower(btrim(c.nome)) = lower(v_catn)) = 1 then
        select c.id into v_cat from public.categoria_gasto c
        where c.empresa_id = v_empresa and c.ativa and c.uso <> 'van' and c.codigo is distinct from 'das'
          and lower(btrim(c.nome)) = lower(v_catn);
      end if;
      if v_cat is null then
        raise exception 'Categoria não encontrada: % (%)', v_catn, v_nome using errcode = '22023';
      end if;
    end if;
    v_recibo := coalesce((r ->> 'recibo')::boolean, false);

    select * into v_f from public.fornecedor f where f.empresa_id = v_empresa and lower(btrim(f.nome)) = lower(v_nome);
    if v_f.id is null and v_cnpj is not null then
      select * into v_f from public.fornecedor f where f.empresa_id = v_empresa and f.cnpj = v_cnpj order by f.created_at limit 1;
    end if;
    if v_f.id is null then
      insert into public.fornecedor (empresa_id, nome, cnpj, categoria_id, usa_recibo)
      values (v_empresa, v_nome, v_cnpj, v_cat, v_recibo);
      v_novos := v_novos + 1;
    elsif (v_f.cnpj is null and v_cnpj is not null) or (v_f.categoria_id is null and v_cat is not null)
          or (v_recibo and not v_f.usa_recibo) then
      update public.fornecedor set cnpj = coalesce(cnpj, v_cnpj), categoria_id = coalesce(categoria_id, v_cat),
                                   usa_recibo = usa_recibo or v_recibo
      where id = v_f.id;
      v_atual := v_atual + 1;
    else
      v_iguais := v_iguais + 1;
    end if;
    v_f := null;
  end loop;
  return jsonb_build_object('novos', v_novos, 'atualizados', v_atual, 'iguais', v_iguais);
end $$;
