-- 0057 · Categorias das despesas do mês (T67, etapa 5)
-- - categoria_gasto.uso: onde a categoria aparece: 'van' (só no "Gastei" do caixa da van), 'mes' (só em
--   "Despesas do mês") ou 'ambos'. As que já existem ficam 'ambos' (nada some de onde já aparecia).
-- - categoria_gasto.codigo: marca as categorias fixas do sistema. Hoje só 'das' (o DAS, rateado pela T69).
--   Categoria fixa: não muda nome, uso nem código, não desativa e não se apaga.
-- - A van só lê as categorias 'van' e 'ambos'; o admin lê todas.
-- - registrar_gasto (van) recusa categoria só do mês; salvar_lancamento recusa categoria só da van
--   (gatilho nas duas tabelas, com a mesma mensagem de "categoria inexistente": não vira oráculo).
-- PROVISÓRIA (D-087): ver docs/decisoes-pendentes.md.

alter table public.categoria_gasto
  add column uso text not null default 'ambos' check (uso in ('van', 'mes', 'ambos')),
  add column codigo text check (codigo in ('das')),
  add constraint categoria_gasto_fixa_check check (codigo is null or (uso = 'mes' and ativa)),
  add constraint categoria_gasto_codigo_key unique (empresa_id, codigo);

-- O DAS em toda empresa que já existe (o seed cria o da empresa nova)
insert into public.categoria_gasto (empresa_id, nome, ordem, uso, codigo)
select e.id, 'DAS', 0, 'mes', 'das' from public.empresa e
where not exists (select 1 from public.categoria_gasto c where c.empresa_id = e.id and c.codigo = 'das')
on conflict (empresa_id, nome) do update set uso = 'mes', codigo = 'das', ativa = true;

-- Categoria fixa não muda nem se apaga
create function priv.proteger_categoria_fixa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.codigo is not null then
      raise exception 'A categoria % é fixa e não pode ser apagada', old.nome using errcode = '22023';
    end if;
    return old;
  end if;
  if old.codigo is distinct from new.codigo
     or (old.codigo is not null and (old.nome <> new.nome or old.uso <> new.uso or not new.ativa)) then
    raise exception 'A categoria % é fixa e não pode ser mudada', old.nome using errcode = '22023';
  end if;
  return new;
end $$;
create trigger proteger_fixa before update or delete on public.categoria_gasto
  for each row execute function priv.proteger_categoria_fixa();

-- A van só lê as categorias do caixa da van
drop policy empresa_le on public.categoria_gasto;
create policy empresa_le on public.categoria_gasto for select to authenticated
  using (empresa_id = (select priv.empresa_id()) and (uso <> 'mes' or (select priv.is_admin())));

-- Gasto do caixa só com categoria da van; despesa do mês só com categoria do mês.
-- As duas tabelas só recebem linhas pelas funções (ou pelo admin), depois da conferência de permissão.
create function priv.conferir_uso_categoria() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_cat uuid;
  v_uso text;
begin
  if tg_table_name = 'movimento_caixa' then
    v_cat := new.categoria_gasto_id;
    if v_cat is null or (tg_op = 'UPDATE' and old.categoria_gasto_id is not distinct from v_cat) then
      return new;
    end if;
    select uso into v_uso from public.categoria_gasto where id = v_cat;
    if v_uso = 'mes' then
      raise exception 'Escolha a categoria do gasto' using errcode = '22023';
    end if;
  else
    v_cat := new.categoria_id;
    if tg_op = 'UPDATE' and old.categoria_id is not distinct from v_cat then
      return new;
    end if;
    select uso into v_uso from public.categoria_gasto where id = v_cat;
    if v_uso = 'van' then
      raise exception 'Escolha a categoria' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger conferir_uso_categoria before insert or update of categoria_gasto_id on public.movimento_caixa
  for each row execute function priv.conferir_uso_categoria();
create trigger conferir_uso_categoria before insert or update of categoria_id on public.lancamento_financeiro
  for each row execute function priv.conferir_uso_categoria();

revoke execute on function priv.proteger_categoria_fixa(), priv.conferir_uso_categoria() from public, anon, authenticated;
