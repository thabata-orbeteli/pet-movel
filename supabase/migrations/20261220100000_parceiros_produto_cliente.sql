-- Parceiros no menu Equipe e produto comprado para o cliente (Thábata 20/12).
-- - Tela Equipe › Parceiros: cadastro dos parceiros (já existia a tabela parceiro, 20261219060000), com editar,
--   desativar e apagar. Apagar só se o parceiro nunca foi usado (receita de parceria ou cliente da parceria);
--   usado, desativa. apagar_parceiro checa e apaga (a FK da receita é "on delete set null" e apagaria a ligação
--   sem avisar).
-- - Produto comprado para o cliente: o Studio compra (ex.: ração) e o cliente paga o MESMO valor na fatura. É um
--   reembolso, não é venda nem faturamento: vira um ajuste da fatura do mês (fatura_ajuste, já aparece na cobrança
--   e na página da fatura com o motivo), marcado produto = true para a tela listar. Fica fora do faturamento, do
--   resultado das vans e das notas fiscais do mês, como todo ajuste. Sem cadastro de produtos (Thábata 20/12: não
--   temos loja; catálogo é ideia de módulo futuro).
-- - Errou: "Estornar" lança o valor contrário na mesma fatura (estorno_de aponta para o produto; um estorno só).

alter table public.fatura_ajuste
  add column produto boolean not null default false,
  add column estorno_de uuid references public.fatura_ajuste(id);
select priv.fk_empresa('public.fatura_ajuste'::regclass, 'estorno_de', 'public.fatura_ajuste'::regclass);
create unique index fatura_ajuste_estorno_idx on public.fatura_ajuste (estorno_de) where estorno_de is not null;
create index fatura_ajuste_produto_idx on public.fatura_ajuste (empresa_id) where produto;
comment on column public.fatura_ajuste.produto is 'Produto comprado para o cliente e cobrado na fatura pelo mesmo valor (reembolso).';
comment on column public.fatura_ajuste.estorno_de is 'Estorno de um produto lançado errado (valor contrário).';

create function public.lancar_produto_cliente(p_cliente uuid, p_mes date, p_valor numeric, p_descricao text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if nullif(btrim(p_descricao), '') is null then
    raise exception 'Diga qual é o produto' using errcode = '22023';
  end if;
  if length(btrim(p_descricao)) > 200 then
    raise exception 'Descrição do produto longa demais' using errcode = '22023';
  end if;
  if p_valor is null or round(p_valor, 2) <= 0 then
    raise exception 'Diga o valor do produto' using errcode = '22023';
  end if;
  v_id := public.ajustar_fatura(p_cliente, p_mes, p_valor, 'Produto: ' || btrim(p_descricao));
  update public.fatura_ajuste set produto = true where id = v_id;
  return v_id;
end $$;
revoke execute on function public.lancar_produto_cliente(uuid, date, numeric, text) from public, anon;
grant execute on function public.lancar_produto_cliente(uuid, date, numeric, text) to authenticated;

create function public.estornar_produto_cliente(p_ajuste uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_aj      public.fatura_ajuste;
  v_f       public.fatura;
  v_id      uuid;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_aj from public.fatura_ajuste
  where id = p_ajuste and empresa_id = v_empresa and produto and estorno_de is null;
  if v_aj.id is null then
    raise exception 'Produto não encontrado' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.fatura_ajuste where estorno_de = v_aj.id) then
    raise exception 'Este produto já foi estornado' using errcode = '22023';
  end if;
  select * into v_f from public.fatura where id = v_aj.fatura_id;
  v_id := public.ajustar_fatura(v_f.cliente_id, v_f.mes, -v_aj.valor,
                                'Estorno: ' || regexp_replace(v_aj.motivo, '^Produto: ', ''));
  update public.fatura_ajuste set produto = true, estorno_de = v_aj.id where id = v_id;
  return v_id;
end $$;
revoke execute on function public.estornar_produto_cliente(uuid) from public, anon;
grant execute on function public.estornar_produto_cliente(uuid) to authenticated;

create function public.apagar_parceiro(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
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
     or exists (select 1 from public.cliente_parceiro where parceiro_id = p_id) then
    raise exception 'Este parceiro já tem lançamentos ou clientes: desative em vez de apagar' using errcode = '22023';
  end if;
  delete from public.parceiro where id = p_id;
end $$;
revoke execute on function public.apagar_parceiro(uuid) from public, anon;
grant execute on function public.apagar_parceiro(uuid) to authenticated;
