-- Depois de restaurar um backup num projeto Supabase novo (T80; docs/publicacao.md, seção 10).
-- O backup leva os esquemas public e priv e os logins; isto refaz o que fica fora dele e é do Supabase:
-- tempo real (Realtime), projeção da agenda às 5h (pg_cron) e o bucket das fotos dos cupons com as regras.
-- Pode rodar mais de uma vez. Em banco sem Realtime, pg_cron ou Storage, só avisa.

-- Tempo real: planejamento e app da van recebem as mudanças na hora
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'sem a publicação supabase_realtime: tempo real não ligado';
    return;
  end if;
  foreach t in array array['atendimento', 'atendimento_item', 'escala', 'aviso', 'caixa_van', 'movimento_caixa'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Projeção da agenda todo dia às 5h de Brasília (8h UTC)
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron não disponível: projeção diária não agendada (roda ao abrir o planejamento)';
    return;
  end if;
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.unschedule(jobid) from cron.job where jobname = 'projetar-agenda';
  perform cron.schedule('projetar-agenda', '0 8 * * *', 'select public.projetar_agenda()');
end $$;

-- Fotos dos cupons: bucket privado e regras (as fotos antigas não estão no backup)
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage não disponível: bucket "cupons" não criado';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('cupons', 'cupons', false, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
  on conflict (id) do nothing;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'cupons_van_grava') then
    execute $p$
      create policy cupons_van_grava on storage.objects for insert to authenticated
      with check (bucket_id = 'cupons'
                  and (storage.foldername(name))[1] = (select priv.empresa_id())::text
                  and (storage.foldername(name))[2] = (select priv.van_id())::text)
    $p$;
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'cupons_le') then
    execute $p$
      create policy cupons_le on storage.objects for select to authenticated
      using (bucket_id = 'cupons'
             and (storage.foldername(name))[1] = (select priv.empresa_id())::text
             and ((select priv.is_admin()) or (storage.foldername(name))[2] = (select priv.van_id())::text))
    $p$;
  end if;
end $$;
