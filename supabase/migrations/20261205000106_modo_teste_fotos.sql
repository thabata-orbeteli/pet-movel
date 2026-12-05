-- 0106 · Fase de testes apaga as fotos também (Thábata 05/12, U16: "quando eu mandar apagar, apaga tudo, até fotos")
-- - priv.modo_teste_foto: colunas com caminho de arquivo no Storage (tabela, coluna, bucket). O teste 087 cobra que
--   toda coluna "foto" do schema public esteja aqui.
-- - previa_exclusao, excluir_registro e apagar_lancamentos passam a devolver, por tipo de registro, também o bucket e
--   os caminhos das fotos das linhas apagadas (mesmo formato nas três). O banco não apaga arquivo do Storage: o front
--   chama storage.remove logo depois, em lotes. Foto que não sair não desfaz a exclusão (a tela avisa).
-- - Só caminho dentro da pasta da empresa (<empresa>/...) entra na lista.
-- - Política nova de DELETE em storage.objects (buckets cupons e multas): só administrador, pasta da própria empresa,
--   empresa em modo_teste. Encerrada a fase de testes, nenhuma foto se apaga.

create table priv.modo_teste_foto (
  tabela text not null references priv.modo_teste_tipo (tabela),
  coluna text not null,
  bucket text not null,
  primary key (tabela, coluna)
);
revoke all on priv.modo_teste_foto from public, anon, authenticated;
insert into priv.modo_teste_foto (tabela, coluna, bucket) values
  ('movimento_caixa', 'foto', 'cupons'),   -- foto do cupom do gasto (0031)
  ('multa_van', 'foto', 'multas');         -- foto do auto da multa (0100)

-- caminhos das fotos das linhas em mt_alvo (chamar ANTES de apagar)
create function priv.mt_coletar_fotos(p_emp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  drop table if exists pg_temp.mt_foto;
  create temporary table mt_foto (tabela text not null, caminho text not null, primary key (tabela, caminho)) on commit drop;
  for r in select f.tabela, f.coluna from priv.modo_teste_foto f
           where exists (select 1 from pg_temp.mt_alvo m where m.tabela = f.tabela) loop
    execute format(
      'insert into pg_temp.mt_foto (tabela, caminho)
       select %L, t.%I from public.%I t
       where t.empresa_id = $1 and t.id in (select m.id from pg_temp.mt_alvo m where m.tabela = %L)
         and t.%I is not null and starts_with(t.%I, $1::text || ''/'')
       on conflict do nothing', r.tabela, r.coluna, r.tabela, r.tabela, r.coluna, r.coluna) using p_emp;
  end loop;
end $$;

-- contagem por tipo do que está em mt_alvo, com o bucket e os caminhos das fotos
create function priv.mt_resumo() returns table (tabela text, rotulo text, quantidade int, bucket text, fotos text[])
language plpgsql security definer set search_path = '' as $$
begin
  return query
  select m.tabela, coalesce(t.rotulo, m.tabela), count(*)::int,
         (select min(f.bucket) from priv.modo_teste_foto f where f.tabela = m.tabela),
         coalesce((select array_agg(x.caminho order by x.caminho) from pg_temp.mt_foto x where x.tabela = m.tabela),
                  '{}'::text[])
  from pg_temp.mt_alvo m left join priv.modo_teste_tipo t on t.tabela = m.tabela
  group by m.tabela, t.rotulo, t.ordem
  order by min(m.nivel), t.ordem;
end $$;

revoke execute on function priv.mt_coletar_fotos(uuid), priv.mt_resumo() from public, anon, authenticated;

-- RPCs: mesmo formato nas três (o tipo de retorno muda: drop + create + grant)
drop function public.previa_exclusao(text, uuid);
drop function public.excluir_registro(text, uuid);
drop function public.apagar_lancamentos(text);
drop function priv.mt_contar();

-- quantos registros de cada tipo vão junto (o próprio incluído) e as fotos deles
create function public.previa_exclusao(p_tabela text, p_id uuid)
returns table (tabela text, rotulo text, quantidade int, bucket text, fotos text[])
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid := priv.mt_guarda();
begin
  perform priv.mt_partida(v_emp, p_tabela, p_id);
  perform priv.mt_coletar_fotos(v_emp);
  return query select * from priv.mt_resumo();
end $$;

-- exclui o registro e tudo que depende dele; devolve o que foi apagado e as fotos a tirar do Storage
create function public.excluir_registro(p_tabela text, p_id uuid)
returns table (tabela text, rotulo text, quantidade int, bucket text, fotos text[])
language plpgsql security definer set search_path = '' as $$
declare v_emp uuid := priv.mt_guarda();
begin
  perform priv.mt_partida(v_emp, p_tabela, p_id);
  perform priv.mt_coletar_fotos(v_emp);
  perform priv.mt_apagar(v_emp);
  return query select * from priv.mt_resumo();
end $$;

-- apaga todos os lançamentos da empresa (mantém os cadastros); confirmação digitando APAGAR
create function public.apagar_lancamentos(p_confirmacao text)
returns table (tabela text, rotulo text, quantidade int, bucket text, fotos text[])
language plpgsql security definer set search_path = '' as $$
declare
  v_emp uuid := priv.mt_guarda();
  r     record;
begin
  if upper(btrim(coalesce(p_confirmacao, ''))) <> 'APAGAR' then
    raise exception 'Para apagar, digite APAGAR' using errcode = '22023';
  end if;
  perform priv.mt_preparar();
  for r in select t.tabela from priv.modo_teste_tipo t where t.lancamento loop
    execute format('insert into pg_temp.mt_alvo (tabela, id, nivel) select %L, t.id, 0 from public.%I t where t.empresa_id = $1
                    on conflict do nothing', r.tabela, r.tabela) using v_emp;
  end loop;
  perform priv.mt_expandir(v_emp);
  perform priv.mt_coletar_fotos(v_emp);
  perform priv.mt_apagar(v_emp);
  return query select * from priv.mt_resumo();
end $$;

revoke execute on function public.previa_exclusao(text, uuid), public.excluir_registro(text, uuid),
  public.apagar_lancamentos(text) from public, anon;
grant execute on function public.previa_exclusao(text, uuid), public.excluir_registro(text, uuid),
  public.apagar_lancamentos(text) to authenticated;

-- ---------------------------------------------------------------- Storage: administrador apaga na fase de testes
-- Só existe no Supabase de verdade; no banco de teste local (sem o schema storage) é pulado.
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage não disponível: política de exclusão das fotos não criada (só no Supabase)';
    return;
  end if;
  execute $p$
    create policy fase_testes_apaga_fotos on storage.objects for delete to authenticated
    using (bucket_id in ('cupons', 'multas')
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and (select priv.is_admin())
           and exists (select 1 from public.empresa e where e.id = (select priv.empresa_id()) and e.modo_teste))
  $p$;
end $$;
