-- Planilhas do contador de antes do app (Tata 31/12): o contador recebe o extrato e a fatura do cartão num arquivo do ano,
-- uma aba por mês, mas o app só tem os meses desde empresa.dados_reais_desde. A planilha que ela já mandava fica guardada
-- como veio, uma por tipo (e por conta, no extrato), só para completar as abas do arquivo baixado: não vira despesa,
-- linha do extrato, saldo nem relatório. Só o administrador.
create table public.contador_antes (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default priv.empresa_id() references public.empresa(id),
  tipo       text not null check (tipo in ('cartao', 'extrato')),
  conta_id   uuid references public.conta_bancaria(id),
  -- [{ mes: "AAAA-MM-01", colunas: [...], linhas: [[...]] }]
  abas       jsonb not null check (jsonb_typeof(abas) = 'array' and pg_column_size(abas) < 5000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((tipo = 'extrato') = (conta_id is not null)),
  unique nulls not distinct (empresa_id, tipo, conta_id)
);
comment on table public.contador_antes is 'Planilhas do contador dos meses de antes do app, guardadas como vieram (só para o arquivo do ano)';
select priv.preparar_tabela('public.contador_antes'::regclass);
select priv.politica_admin('public.contador_antes'::regclass);
select priv.fk_empresa('public.contador_antes'::regclass, 'conta_id', 'public.conta_bancaria'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('contador_antes', 'Planilha do contador de antes do app', 20, false, true,
 $d$case t.tipo when 'cartao' then 'Fatura do cartão' else 'Extrato do banco' end || ' · ' || jsonb_array_length(t.abas) || ' meses'$d$);
