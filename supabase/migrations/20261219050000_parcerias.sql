-- Parcerias (Thábata 18/12, PDF "Melhorias Claude": Receitas › Parcerias e Relatório "Clientes Adriano").
-- - parceiro: empresa ou pessoa com quem o Studio tem parceria (ex.: Petlove, que paga comissão; Adriano, que
--   manda clientes para tosa). Cadastro curto, criado na própria lista suspensa. Só o admin.
-- - lancamento_financeiro.parceiro_id: receita avulsa que veio de um parceiro (comissão). Só em receita.
--   O número da NF emitida para o parceiro vai na coluna nf que já existe (vazia = NF ainda não emitida).
--   definir_receita_parceria grava os dois depois do salvar_lancamento (como definir_pagamento_lancamento faz na
--   despesa), sem mexer na assinatura de salvar_lancamento.
-- - cliente_parceiro: cliente atendido pela parceria (relatório "Clientes Adriano": o Carlos marca os clientes e
--   todo mês tira a lista dos atendimentos deles para mandar ao parceiro). Um parceiro por cliente. Só o admin;
--   a van não lê (cliente_parceiro fica fora da política van_le).
-- O relatório "Clientes Adriano" é específico do Studio Pet Móvel: fora da produtização (docs/requisitos.md).

create table public.parceiro (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  nome        text not null check (length(btrim(nome)) between 1 and 80),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index parceiro_nome_idx on public.parceiro (empresa_id, lower(btrim(nome)));
comment on table public.parceiro is 'Parceiro do Studio (Petlove, Adriano…): receitas de parceria e clientes da parceria. Só o admin.';
select priv.preparar_tabela('public.parceiro'::regclass);
select priv.politica_admin('public.parceiro'::regclass);

alter table public.lancamento_financeiro
  add column parceiro_id uuid references public.parceiro(id) on delete set null,
  add constraint lancamento_parceiro_so_receita check (parceiro_id is null or tipo = 'receita');
select priv.fk_empresa('public.lancamento_financeiro'::regclass, 'parceiro_id', 'public.parceiro'::regclass);
create index lancamento_parceiro_idx on public.lancamento_financeiro (empresa_id, parceiro_id) where parceiro_id is not null;

create table public.cliente_parceiro (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id   uuid not null unique references public.cliente(id) on delete cascade,
  parceiro_id  uuid not null references public.parceiro(id) on delete cascade,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index cliente_parceiro_parceiro_idx on public.cliente_parceiro (parceiro_id);
comment on table public.cliente_parceiro is 'Cliente que vem de uma parceria (relatório "Clientes Adriano"). Só o admin.';
select priv.preparar_tabela('public.cliente_parceiro'::regclass);
select priv.politica_admin('public.cliente_parceiro'::regclass);
select priv.fk_empresa('public.cliente_parceiro'::regclass, 'cliente_id', 'public.cliente'::regclass);
select priv.fk_empresa('public.cliente_parceiro'::regclass, 'parceiro_id', 'public.parceiro'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('parceiro', 'Parceiro', 21, false, true, $d$t.nome$d$),
('cliente_parceiro', 'Cliente de parceiro', 22, false, false, $d$'Cliente de parceria'$d$);

-- Parceiro e NF de uma receita avulsa (formulário de Despesas, tipo "Receita avulsa").
create function public.definir_receita_parceria(p_id uuid, p_parceiro uuid, p_nf text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.lancamento_financeiro;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.lancamento_financeiro
  where id = p_id and empresa_id = v_empresa and apagado_em is null for update;
  if v_l.id is null then
    raise exception 'Lançamento não encontrado ou apagado' using errcode = 'P0002';
  end if;
  if v_l.tipo <> 'receita' then
    raise exception 'Parceria é só de receita' using errcode = '22023';
  end if;
  if length(coalesce(p_nf, '')) > 60 then
    raise exception 'Número da NF longo demais' using errcode = '22023';
  end if;
  if p_parceiro is not null and not exists (select 1 from public.parceiro p where p.id = p_parceiro
      and p.empresa_id = v_empresa and (p.ativo or p.id is not distinct from v_l.parceiro_id)) then
    raise exception 'Escolha o parceiro' using errcode = '22023';
  end if;
  perform priv.recusar_mes_fechado(v_empresa, v_l.mes);
  update public.lancamento_financeiro
  set parceiro_id = p_parceiro, nf = nullif(btrim(p_nf), '')
  where id = p_id;
end $$;
revoke execute on function public.definir_receita_parceria(uuid, uuid, text) from public, anon;
grant execute on function public.definir_receita_parceria(uuid, uuid, text) to authenticated;
