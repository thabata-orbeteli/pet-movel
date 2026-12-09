-- 0122 · Fase de testes: escolher quais tipos de lançamento manter em "Apagar todos os lançamentos"
-- (Thábata 09/12: "pode ser que eu queira manter alguns [contas a pagar] e outros não").
-- - apagar_lancamentos ganha p_manter: tabelas de lançamento (as do menu) que não são apagadas. As partes internas
--   (no_menu = false) que apontam para um tipo mantido também ficam (ex.: a divisão por van da despesa mantida).
-- - Para manter só alguns registros de um tipo: marque o tipo como mantido e exclua os outros um por um.
-- - Se algum registro de um tipo mantido depender de um lançamento que vai ser apagado, nada é apagado e o erro
--   diz qual tipo (marque também o tipo de que ele depende).

drop function public.apagar_lancamentos(text);

create function public.apagar_lancamentos(p_confirmacao text, p_manter text[] default '{}')
returns table (tabela text, rotulo text, quantidade int, bucket text, fotos text[])
language plpgsql security definer set search_path = '' as $$
declare
  v_emp    uuid := priv.mt_guarda();
  v_manter text[] := coalesce(p_manter, '{}');
  v_ruim   text;
  r        record;
begin
  if upper(btrim(coalesce(p_confirmacao, ''))) <> 'APAGAR' then
    raise exception 'Para apagar, digite APAGAR' using errcode = '22023';
  end if;
  select m into v_ruim from unnest(v_manter) m
  where not exists (select 1 from priv.modo_teste_tipo t where t.tabela = m and t.lancamento and t.no_menu) limit 1;
  if v_ruim is not null then
    raise exception 'Tipo de lançamento desconhecido: %', v_ruim using errcode = '22023';
  end if;
  -- partes internas que apontam para um tipo mantido ficam junto com ele
  v_manter := v_manter || array(
    select t.tabela from priv.modo_teste_tipo t
    join pg_catalog.pg_class ch on ch.relname = t.tabela and ch.relnamespace = 'public'::regnamespace
    join pg_catalog.pg_constraint k on k.conrelid = ch.oid and k.contype = 'f'
    join pg_catalog.pg_class p on p.oid = k.confrelid
    where t.lancamento and not t.no_menu and p.relname = any(v_manter));

  perform priv.mt_preparar();
  for r in select t.tabela from priv.modo_teste_tipo t where t.lancamento and not (t.tabela = any(v_manter)) loop
    execute format('insert into pg_temp.mt_alvo (tabela, id, nivel) select %L, t.id, 0 from public.%I t where t.empresa_id = $1
                    on conflict do nothing', r.tabela, r.tabela) using v_emp;
  end loop;
  perform priv.mt_expandir(v_emp);
  select t.rotulo into v_ruim from pg_temp.mt_alvo m join priv.modo_teste_tipo t on t.tabela = m.tabela
  where m.tabela = any(v_manter) order by t.ordem limit 1;
  if v_ruim is not null then
    raise exception 'Não dá para manter "%": há registros ligados a lançamentos que seriam apagados. Mantenha também o tipo de que eles dependem.', v_ruim
      using errcode = '22023';
  end if;
  perform priv.mt_coletar_fotos(v_emp);
  perform priv.mt_apagar(v_emp);
  return query select * from priv.mt_resumo();
end $$;

revoke execute on function public.apagar_lancamentos(text, text[]) from public, anon;
grant execute on function public.apagar_lancamentos(text, text[]) to authenticated;
