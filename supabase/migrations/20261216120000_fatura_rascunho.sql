-- Fatura do cartão pela metade (Thábata 16/12): a conferência pode ser guardada como rascunho e continuada depois,
-- por ela ou pelo Carlos (outro login, outro aparelho). Um rascunho por cartão e mês; salvar a fatura apaga o
-- rascunho. "faltam" = linhas ainda sem categoria ou sem van (o app mostra o aviso). Só o admin.
-- Rateio padrão: categoria com "dividir entre todas as vans" já vem com "Todas as vans" na conferência
-- (Insumos › Laços, bandanas, gravatas e adesivos e o grupo Financeiro: tarifas, anuidade, juros do banco).

create table public.fatura_cartao_rascunho (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default priv.empresa_id() references public.empresa(id),
  cartao_id       uuid not null references public.cartao(id),
  mes             date not null check (extract(day from mes) = 1),
  vencimento      date,
  estado          jsonb not null check (jsonb_typeof(estado) = 'object' and pg_column_size(estado) < 500000),
  linhas          integer not null default 0 check (linhas >= 0),
  faltam          integer not null default 0 check (faltam >= 0),
  atualizado_por  uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (empresa_id, cartao_id, mes)
);
select priv.preparar_tabela('public.fatura_cartao_rascunho'::regclass);
select priv.politica_admin('public.fatura_cartao_rascunho'::regclass);
select priv.fk_empresa('public.fatura_cartao_rascunho'::regclass, 'cartao_id', 'public.cartao'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('fatura_cartao_rascunho', 'Fatura do cartão pela metade', 59, true, false,
 $d$priv.mt_data(t.mes) || ' · faltam ' || t.faltam || ' de ' || t.linhas || ' linhas'$d$);

alter table public.categoria_gasto add column dividir_todas boolean not null default false;
update public.categoria_gasto set dividir_todas = true
where grupo = 'Financeiro' or (grupo = 'Insumos' and nome = 'Laços, bandanas, gravatas e adesivos');
