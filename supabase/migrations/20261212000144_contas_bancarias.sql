-- 0144 · Contas bancárias da empresa (U32; requisitos Financeiro → Extrato do banco, D-160 aprovada em 10/12)
-- Pensando em vender o sistema para outras empresas: a conciliação é por conta bancária (banco, agência, conta).
-- - conta_bancaria: banco, agência, conta, nome curto, ativa. Só o admin. Cada empresa começa com uma conta
--   ("Conta da empresa", Caixa); o Carlos completa agência e número.
-- - extrato_linha ganha conta_id (as linhas já importadas vão para a conta inicial); "a mesma linha não duplica"
--   passa a ser por conta (a mesma chave em duas contas são duas linhas).
-- - importar_extrato, extrato_mes, extrato_meses e apagar_extrato_mes ganham p_conta. Sem ela: a única conta ativa
--   (importar e apagar recusam quando há mais de uma); na leitura, sem conta = todas as contas.
-- - cartao ganha conta_id (opcional): a conta que paga a fatura.

create table public.conta_bancaria (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null check (length(btrim(nome)) between 1 and 60),
  banco       text check (length(banco) <= 60),
  agencia     text check (length(agencia) <= 20),
  conta       text check (length(conta) <= 30),
  ativa       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index conta_bancaria_nome_idx on public.conta_bancaria (empresa_id, lower(btrim(nome)));
select priv.preparar_tabela('public.conta_bancaria'::regclass);
select priv.politica_admin('public.conta_bancaria'::regclass);
revoke insert, update, delete, truncate on public.conta_bancaria from authenticated, anon;

insert into public.conta_bancaria (empresa_id, nome, banco, created_at)
select e.id, 'Conta da empresa', 'Caixa', '2026-11-01' from public.empresa e;

-- ---------------------------------------------------------------- extrato por conta
alter table public.extrato_linha add column conta_id uuid references public.conta_bancaria(id);
update public.extrato_linha l set conta_id = (select c.id from public.conta_bancaria c where c.empresa_id = l.empresa_id
                                              order by c.created_at limit 1);
alter table public.extrato_linha alter column conta_id set not null;
select priv.fk_empresa('public.extrato_linha'::regclass, 'conta_id', 'public.conta_bancaria'::regclass);
alter table public.extrato_linha drop constraint extrato_linha_empresa_id_chave_key;
alter table public.extrato_linha add constraint extrato_linha_conta_chave_key unique (empresa_id, conta_id, chave);
create index extrato_linha_conta_mes_idx on public.extrato_linha (conta_id, mes);

-- ---------------------------------------------------------------- cartão → conta
alter table public.cartao add column conta_id uuid references public.conta_bancaria(id);
select priv.fk_empresa('public.cartao'::regclass, 'conta_id', 'public.conta_bancaria'::regclass);
update public.cartao k set conta_id = (select c.id from public.conta_bancaria c where c.empresa_id = k.empresa_id
                                       order by c.created_at limit 1);

-- ---------------------------------------------------------------- cadastro
create function public.salvar_conta_bancaria(p_id uuid, p_nome text, p_banco text, p_agencia text, p_conta text,
                                             p_ativa boolean default true)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if nullif(btrim(p_nome), '') is null or length(btrim(p_nome)) > 60 then
    raise exception 'Diga o nome curto da conta' using errcode = '22023';
  end if;
  if length(coalesce(p_banco, '')) > 60 or length(coalesce(p_agencia, '')) > 20 or length(coalesce(p_conta, '')) > 30 then
    raise exception 'Banco, agência ou conta longos demais' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_bancaria c where c.empresa_id = v_empresa
             and lower(btrim(c.nome)) = lower(btrim(p_nome)) and c.id is distinct from p_id) then
    raise exception 'Já existe uma conta com esse nome' using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.conta_bancaria (empresa_id, nome, banco, agencia, conta, ativa)
    values (v_empresa, btrim(p_nome), nullif(btrim(p_banco), ''), nullif(btrim(p_agencia), ''),
            nullif(btrim(p_conta), ''), coalesce(p_ativa, true))
    returning id into v_id;
  else
    update public.conta_bancaria set nome = btrim(p_nome), banco = nullif(btrim(p_banco), ''),
                                     agencia = nullif(btrim(p_agencia), ''), conta = nullif(btrim(p_conta), ''),
                                     ativa = coalesce(p_ativa, true)
    where id = p_id and empresa_id = v_empresa returning id into v_id;
    if v_id is null then
      raise exception 'Conta não encontrada' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end $$;
revoke execute on function public.salvar_conta_bancaria(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.salvar_conta_bancaria(uuid, text, text, text, text, boolean) to authenticated;

-- Conta do cartão (nula = sem conta)
create function public.conta_do_cartao(p_cartao uuid, p_conta uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_conta is not null and not exists (select 1 from public.conta_bancaria c
                                         where c.id = p_conta and c.empresa_id = priv.empresa_id()) then
    raise exception 'Conta não encontrada' using errcode = 'P0002';
  end if;
  update public.cartao set conta_id = p_conta where id = p_cartao and empresa_id = priv.empresa_id();
  if not found then
    raise exception 'Cartão não encontrado' using errcode = 'P0002';
  end if;
end $$;
revoke execute on function public.conta_do_cartao(uuid, uuid) from public, anon;
grant execute on function public.conta_do_cartao(uuid, uuid) to authenticated;

-- A conta escolhida; sem ela, a única conta ativa (com mais de uma, recusa).
create function priv.conta_escolhida(p_empresa uuid, p_conta uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_id  uuid;
  v_qtd integer;
begin
  if p_conta is not null then
    select c.id into v_id from public.conta_bancaria c where c.id = p_conta and c.empresa_id = p_empresa;
    if v_id is null then
      raise exception 'Conta não encontrada' using errcode = 'P0002';
    end if;
    return v_id;
  end if;
  select count(*), min(c.id::text)::uuid into v_qtd, v_id from public.conta_bancaria c
  where c.empresa_id = p_empresa and c.ativa;
  if v_qtd = 0 then
    raise exception 'Cadastre a conta bancária da empresa' using errcode = '22023';
  elsif v_qtd > 1 then
    raise exception 'Escolha a conta do extrato' using errcode = '22023';
  end if;
  return v_id;
end $$;
revoke execute on function priv.conta_escolhida(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- importar (por conta)
drop function public.importar_extrato(jsonb);
create function public.importar_extrato(p_linhas jsonb, p_conta uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_total   integer;
  v_novas   integer;
  v_mes     date;
  v_ligadas integer := 0;
  v_meses   jsonb;
  v_conta   uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'O arquivo não tem nenhum movimento' using errcode = '22023';
  end if;
  v_conta := priv.conta_escolhida(v_empresa, p_conta);

  drop table if exists _ext;
  create temporary table _ext on commit drop as
  select x.ordem::integer as ordem, (x.e ->> 'data_lancamento')::date as data_lancamento,
         (x.e ->> 'data_movimento')::date as data_movimento, btrim(x.e ->> 'historico') as historico,
         nullif(btrim(x.e ->> 'documento'), '') as documento, (x.e ->> 'valor')::numeric(12,2) as valor,
         (x.e ->> 'saldo')::numeric(12,2) as saldo, nullif(btrim(x.e ->> 'cpf_cnpj'), '') as cpf_cnpj,
         nullif(regexp_replace(btrim(x.e ->> 'nome'), '\s+', ' ', 'g'), '') as nome,
         left(nullif(btrim(x.e ->> 'nf'), ''), 200) as nf, nullif(btrim(x.e ->> 'tipo'), '') as tipo
  from jsonb_array_elements(p_linhas) with ordinality x(e, ordem);

  if exists (select 1 from _ext where data_movimento is null or data_lancamento is null or valor is null
                                   or coalesce(historico, '') = '') then
    raise exception 'Linha do extrato sem data, histórico ou valor' using errcode = '22023';
  end if;
  delete from _ext where valor = 0;
  -- tipo sugerido pelo arquivo (planilha antiga com a coluna NF: "Pró-Labore", "Retirada Sócio"…) só se servir
  update _ext set tipo = null
  where tipo is not null and (tipo not in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao',
      'outra_entrada', 'fornecedor', 'prestador', 'cartao', 'pro_labore', 'retirada_socio', 'imposto', 'banco', 'outra_saida')
    or (valor > 0) <> (tipo in ('cliente', 'socio_aporte', 'socio_estorno', 'deposito', 'devolucao', 'outra_entrada')));
  -- e ensina quem é quem (sem desfazer o que o Carlos já ensinou)
  insert into public.extrato_regra (empresa_id, pessoa, tipo)
  select distinct on (priv.extrato_pessoa(e.cpf_cnpj, e.nome)) v_empresa, priv.extrato_pessoa(e.cpf_cnpj, e.nome),
         case when e.tipo in ('socio_aporte', 'socio_estorno', 'pro_labore', 'retirada_socio') then 'socio' else e.tipo end
  from _ext e where e.tipo is not null and (e.cpf_cnpj is not null or e.nome is not null)
  order by priv.extrato_pessoa(e.cpf_cnpj, e.nome), e.ordem
  on conflict (empresa_id, pessoa) do nothing;
  select count(*) into v_total from _ext;

  with base as (
    select e.*, e.data_movimento::text || '|' || coalesce(e.documento, '') || '|' || e.valor::text || '|'
                || priv.extrato_pessoa(e.cpf_cnpj, e.nome) as b
    from _ext e
  ),
  numeradas as (
    select b.*, b.b || '#' || row_number() over (partition by b.b order by b.ordem) as chave from base b
  ),
  ins as (
    insert into public.extrato_linha (empresa_id, conta_id, mes, data_lancamento, data_movimento, historico, documento, valor,
                                      saldo, cpf_cnpj, nome, chave, ordem, tipo, nf, importado_por)
    select v_empresa, v_conta, date_trunc('month', n.data_movimento)::date, n.data_lancamento, n.data_movimento, n.historico,
           n.documento, n.valor, n.saldo, n.cpf_cnpj, n.nome, n.chave, n.ordem,
           coalesce(n.tipo, priv.extrato_tipo(v_empresa, n.valor, n.historico, n.cpf_cnpj, n.nome)), n.nf, auth.uid()
    from numeradas n
    on conflict (empresa_id, conta_id, chave) do nothing
    returning mes
  )
  select count(*), coalesce(jsonb_agg(distinct mes), '[]'::jsonb) into v_novas, v_meses from ins;

  for v_mes in select (m #>> '{}')::date from jsonb_array_elements(v_meses) m loop
    v_ligadas := v_ligadas + priv.extrato_ligar(v_empresa, v_mes);
  end loop;

  return jsonb_build_object('conta_id', v_conta, 'novas', v_novas, 'repetidas', v_total - v_novas, 'ligadas', v_ligadas,
                            'meses', v_meses);
end $$;

-- ---------------------------------------------------------------- leitura e apagar (por conta)
drop function public.extrato_mes(date);
drop function public.extrato_meses(integer);
drop function public.apagar_extrato_mes(date);

-- ---------------------------------------------------------------- o mês
create function public.extrato_mes(p_mes date, p_conta uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'data_lancamento', l.data_lancamento, 'data_movimento', l.data_movimento,
           'historico', l.historico, 'documento', l.documento, 'valor', l.valor, 'saldo', l.saldo,
           'cpf_cnpj', l.cpf_cnpj, 'nome', l.nome, 'tipo', l.tipo, 'nf', l.nf, 'nf_efetiva', l.nf_efetiva,
           'justificativa', l.justificativa, 'conta_id', l.conta_id, 'rotulo', priv.extrato_rotulo(l.tipo),
           'pendente', priv.extrato_pendente(l.tipo, l.nf_efetiva, l.justificativa),
           'vinculos', coalesce(vc.lista, '[]'::jsonb))
           order by l.data_movimento, l.ordem), '[]'::jsonb)
  into v_linhas
  from ls l left join vinc vc on vc.linha_id = l.id;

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
end $$;

-- Meses do ano com extrato e quantas linhas pendentes cada um tem.
create function public.extrato_meses(p_ano integer, p_conta uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('mes', x.mes, 'linhas', x.linhas, 'pendentes', x.pendentes)
                                    order by x.mes), '[]'::jsonb)
          from (select l.mes, count(*) as linhas,
                       count(*) filter (where priv.extrato_pendente(l.tipo, priv.extrato_nf(l.id), l.justificativa)) as pendentes
                from public.extrato_linha l
                where l.empresa_id = priv.empresa_id() and extract(year from l.mes) = p_ano
                  and (p_conta is null or l.conta_id = p_conta)
                group by l.mes) x);
end $$;


-- Apaga o extrato do mês (arquivo errado): as linhas e as ligações delas; as regras ficam.
create function public.apagar_extrato_mes(p_mes date, p_conta uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_n       integer;
  v_conta   uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  v_conta := priv.conta_escolhida(v_empresa, p_conta);
  delete from public.extrato_vinculo v using public.extrato_linha l
  where v.linha_id = l.id and l.empresa_id = v_empresa and l.conta_id = v_conta
    and l.mes = date_trunc('month', p_mes)::date;
  delete from public.extrato_linha where empresa_id = v_empresa and conta_id = v_conta
    and mes = date_trunc('month', p_mes)::date;
  get diagnostics v_n = row_count;
  return v_n;
end $$;


revoke execute on function public.importar_extrato(jsonb, uuid), public.extrato_mes(date, uuid),
  public.extrato_meses(integer, uuid), public.apagar_extrato_mes(date, uuid) from public, anon;
grant execute on function public.importar_extrato(jsonb, uuid), public.extrato_mes(date, uuid),
  public.extrato_meses(integer, uuid), public.apagar_extrato_mes(date, uuid) to authenticated;

-- ---------------------------------------------------------------- fase de testes (o teste 087 cobra)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('conta_bancaria', 'Conta bancária da empresa', 18, false, true,
 $d$t.nome || coalesce(' · ' || t.banco, '') || coalesce(' · ag. ' || t.agencia, '') || coalesce(' · ' || t.conta, '')$d$);
