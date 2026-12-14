-- 0172 · U60 · Nota fiscal do cliente (cadastro). Requisitos: Clientes → Nota fiscal do cliente.
-- Tabela à parte (1 linha por cliente), não colunas em cliente: a van lê a linha do cliente dos atendimentos dela
-- (política van_le da 0016) e RLS não esconde coluna; aqui só o admin lê e grava (D-191).
-- nf_documento: CPF (11) ou CNPJ (14), só dígitos, OPCIONAL mesmo com emite_nf (Thábata 14/12); se preenchido,
-- com os dígitos verificadores conferidos. O tipo (PF/PJ) sai do tamanho. Sem linha = não emite.

create table public.cliente_nf (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default priv.empresa_id() references public.empresa(id),
  cliente_id    uuid not null unique references public.cliente(id) on delete cascade,
  emite_nf      boolean not null default false,
  nf_documento  text check (nf_documento is null
                            or (length(nf_documento) = 11 and priv.cpf_valido(nf_documento))
                            or (length(nf_documento) = 14 and priv.cnpj_valido(nf_documento))),
  nf_nome       text check (nf_nome is null or length(btrim(nf_nome)) between 1 and 150),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.cliente_nf is
  'Nota fiscal do cliente (U60): emite NF, CPF/CNPJ do tomador (opcional) e nome para a nota. Só o admin.';
comment on column public.cliente_nf.nf_documento is 'CPF (11) ou CNPJ (14) só dígitos, conferido; null = sem CPF (aviso nas notas do mês)';
comment on column public.cliente_nf.nf_nome is 'Nome do tomador na nota (PJ: razão social); null = nome do cliente';

select priv.preparar_tabela('public.cliente_nf'::regclass);
select priv.politica_admin('public.cliente_nf'::regclass);
select priv.fk_empresa('public.cliente_nf'::regclass, 'cliente_id', 'public.cliente'::regclass);

-- fase de testes: vai junto com o cliente (não aparece sozinha no menu)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('cliente_nf', 'Nota fiscal do cliente', 3, false, false,
  $d$case when t.emite_nf then 'Emite NF' else 'Não emite NF' end || coalesce(' · ' || t.nf_documento, '')$d$);
