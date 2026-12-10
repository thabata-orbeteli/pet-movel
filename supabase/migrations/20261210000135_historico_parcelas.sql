-- 0135 · Histórico de parcelas da planilha antiga do cartão (Thábata 10/12: "as abas têm todos os meses, e alguns
-- CNPJs"). Serve só para sugerir NF, CNPJ e categoria na próxima parcela da mesma compra quando a fatura for
-- importada; não é despesa, não entra em resultado, fluxo de caixa nem giro.
-- - parcela_historico: data da compra, descrição (com a parcela), CNPJ, NF, observação (a planilha usa para a
--   categoria). Só o admin.
-- - importar_historico_parcelas(linhas): grava as linhas; mesma data e descrição atualiza (subir de novo não duplica
--   nem apaga nada). Até 5.000 linhas por vez. Devolve quantas linhas ficaram gravadas da planilha.
-- PROVISÓRIA (D-156): ver docs/decisoes-pendentes.md.

create table public.parcela_historico (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  data        date not null,
  descricao   text not null check (length(descricao) between 1 and 300),
  cnpj        text check (cnpj ~ '^([0-9]{11}|[0-9]{14})$'),
  nf          text check (length(nf) <= 60),
  observacao  text check (length(observacao) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, data, descricao)
);
select priv.preparar_tabela('public.parcela_historico'::regclass);
select priv.politica_admin('public.parcela_historico'::regclass);
revoke insert, update, delete, truncate on public.parcela_historico from authenticated, anon;

create function public.importar_historico_parcelas(p_linhas jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_n       integer;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha não tem parcelas com NF, CNPJ ou observação' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 5000 then
    raise exception 'Linhas demais de uma vez (até 5.000)' using errcode = '22023';
  end if;
  with l as (
    select distinct on ((x ->> 'data')::date, left(btrim(x ->> 'descricao'), 300))
           (x ->> 'data')::date as data, left(btrim(x ->> 'descricao'), 300) as descricao,
           case when regexp_replace(coalesce(x ->> 'cnpj', ''), '[^0-9]', '', 'g') ~ '^([0-9]{11}|[0-9]{14})$'
                then regexp_replace(x ->> 'cnpj', '[^0-9]', '', 'g') end as cnpj,
           nullif(left(btrim(coalesce(x ->> 'nf', '')), 60), '') as nf,
           nullif(left(btrim(coalesce(x ->> 'observacao', '')), 200), '') as observacao
    from jsonb_array_elements(p_linhas) x
    where nullif(btrim(x ->> 'descricao'), '') is not null and (x ->> 'data') ~ '^\d{4}-\d{2}-\d{2}$'
  )
  insert into public.parcela_historico (empresa_id, data, descricao, cnpj, nf, observacao)
  select v_empresa, data, descricao, cnpj, nf, observacao from l
  where cnpj is not null or nf is not null or observacao is not null
  on conflict (empresa_id, data, descricao) do update
    set cnpj = coalesce(excluded.cnpj, public.parcela_historico.cnpj), nf = coalesce(excluded.nf, public.parcela_historico.nf),
        observacao = coalesce(excluded.observacao, public.parcela_historico.observacao);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.importar_historico_parcelas(jsonb) from public, anon;
grant execute on function public.importar_historico_parcelas(jsonb) to authenticated;

-- fase de testes (o teste 087 cobra): é cadastro de apoio, fica
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('parcela_historico', 'Histórico de parcelas do cartão', 20, false, true,
 $d$to_char(t.data, 'DD/MM/YYYY') || ' · ' || t.descricao$d$);
