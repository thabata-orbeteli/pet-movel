-- 0138 · Fornecedores por planilha (Thábata 10/12: "todos os cnpjs que você já colocou, coloca na lista de fornecedores,
-- com cnpj e categoria"). Linhas {nome, cnpj, categoria (nome), recibo}. Mesmo nome (sem diferença de maiúsculas) ou
-- mesmo CNPJ = o mesmo fornecedor: só completa o que está vazio (CNPJ, categoria) e liga o recibo se vier marcado;
-- nunca troca o que já está preenchido (correção é no cadastro). Tudo numa transação (D-159).

create function public.importar_fornecedores(p_linhas jsonb) returns jsonb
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
      select c.id into v_cat from public.categoria_gasto c
      where c.empresa_id = v_empresa and c.ativa and c.uso <> 'van' and c.codigo is distinct from 'das'
        and lower(btrim(c.nome)) = lower(v_catn);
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
revoke execute on function public.importar_fornecedores(jsonb) from public, anon;
grant execute on function public.importar_fornecedores(jsonb) to authenticated;
