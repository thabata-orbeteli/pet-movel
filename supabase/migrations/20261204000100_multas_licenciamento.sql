-- 0100 · Licenciamento e multas das vans (U10)
-- - van.vencimento_licenciamento: data do vencimento do licenciamento, digitada pelo Carlos em Cadastros.
-- - multa_van: multas de cada van (data e hora da infração, local, descrição/auto, valor, vencimento, pago em,
--   observação, foto opcional do auto no bucket "multas"). Só o administrador lê e grava (a van não vê multas).
-- - Avisos no sino, um por marco, sem duplicar:
--     licenciamento_mes (faltam 30 dias ou menos) e licenciamento_semana (faltam 7 dias ou menos, ou venceu);
--     multa_semana (multa não paga, faltam 7 dias ou menos) e multa_vence (multa não paga no dia do vencimento ou depois).
--   Marco atrasado não gera os anteriores: cadastrou a 5 dias do vencimento, nasce só o de 7 dias.
--   Gerados por gerar_avisos_vans() (o Planejamento chama ao abrir) e todo dia às 8h05 de Brasília pelo pg_cron.
--   O aviso de licenciamento guarda o vencimento em aviso.data: mudou o vencimento (renovou), os marcos voltam a valer.
-- - Marcar a multa como paga resolve os avisos abertos dela.

alter table public.van add column vencimento_licenciamento date;
comment on column public.van.vencimento_licenciamento is 'Vencimento do licenciamento (avisos no sino 30 e 7 dias antes).';

create table public.multa_van (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  van_id      uuid not null references public.van(id),
  data_hora   timestamptz not null,
  local       text check (length(local) <= 200),
  descricao   text check (length(descricao) <= 300),          -- descrição ou número do auto
  valor       numeric(12,2) not null check (valor > 0),
  vencimento  date not null,
  pago_em     date,
  observacao  text check (length(observacao) <= 500),
  foto        text,                                            -- caminho no bucket "multas"
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index multa_van_van_idx on public.multa_van (van_id, data_hora desc);
create index multa_van_aberta_idx on public.multa_van (empresa_id, vencimento) where pago_em is null;
select priv.preparar_tabela('public.multa_van'::regclass);
select priv.politica_admin('public.multa_van'::regclass);
select priv.fk_empresa('public.multa_van'::regclass, 'van_id', 'public.van'::regclass);

-- aviso de multa aponta para a multa (o marco não se repete)
alter table public.aviso add column multa_van_id uuid references public.multa_van(id);
select priv.fk_empresa('public.aviso'::regclass, 'multa_van_id', 'public.multa_van'::regclass);
create unique index aviso_multa_marco_idx on public.aviso (multa_van_id, tipo) where multa_van_id is not null;
create unique index aviso_licenciamento_marco_idx on public.aviso (van_id, tipo, data)
  where tipo in ('licenciamento_mes', 'licenciamento_semana');

-- fase de testes: multa é lançamento (o teste 087 cobra)
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('multa_van', 'Multa de van', 55, true, true,
  $d$to_char(t.data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || ' · '
     || coalesce((select v.nome from public.van v where v.id = t.van_id), '') || ' · ' || priv.mt_reais(t.valor)
     || coalesce(' · ' || t.local, '')$d$);

-- ---------------------------------------------------------------- avisos
-- p_empresa nulo = todas as empresas (pg_cron). Devolve quantos avisos nasceram.
create function priv.gerar_avisos_vans(p_empresa uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_n    integer := 0;
  v_k    integer;
begin
  -- licenciamento: o marco mais adiantado que já chegou
  insert into public.aviso (empresa_id, tipo, van_id, data, texto)
  select v.empresa_id, m.tipo, v.id, v.vencimento_licenciamento,
         'Licenciamento da ' || v.nome || case
           when v.vencimento_licenciamento < v_hoje then ' venceu em '
           else ' vence em ' end || to_char(v.vencimento_licenciamento, 'DD/MM/YYYY')
         || case when v.vencimento_licenciamento >= v_hoje
                 then ' (faltam ' || (v.vencimento_licenciamento - v_hoje) || ' dias)' else '' end
  from public.van v
  cross join lateral (select case when v.vencimento_licenciamento - v_hoje <= 7 then 'licenciamento_semana'
                                  else 'licenciamento_mes' end as tipo) m
  where v.ativa and v.vencimento_licenciamento is not null
    and v.vencimento_licenciamento - v_hoje <= 30
    and (p_empresa is null or v.empresa_id = p_empresa)
    -- já passou do marco de 7: o de 30 não nasce depois
    and not exists (select 1 from public.aviso a where a.van_id = v.id and a.data = v.vencimento_licenciamento
                    and a.tipo in (m.tipo, 'licenciamento_semana'))
  on conflict do nothing;
  get diagnostics v_k = row_count;
  v_n := v_n + v_k;

  -- multas não pagas
  insert into public.aviso (empresa_id, tipo, van_id, data, texto, multa_van_id)
  select mu.empresa_id, m.tipo, mu.van_id, mu.vencimento,
         'Multa da ' || v.nome || ' (' || priv.mt_reais(mu.valor) || coalesce(', ' || mu.local, '') || ') '
         || case when mu.vencimento = v_hoje then 'vence hoje'
                 when mu.vencimento < v_hoje then 'venceu em ' || to_char(mu.vencimento, 'DD/MM/YYYY')
                 else 'vence em ' || to_char(mu.vencimento, 'DD/MM/YYYY') end,
         mu.id
  from public.multa_van mu
  join public.van v on v.id = mu.van_id
  cross join lateral (select case when mu.vencimento <= v_hoje then 'multa_vence' else 'multa_semana' end as tipo) m
  where mu.pago_em is null
    and mu.vencimento - v_hoje <= 7
    and (p_empresa is null or mu.empresa_id = p_empresa)
    and not exists (select 1 from public.aviso a where a.multa_van_id = mu.id and a.tipo in (m.tipo, 'multa_vence'))
  on conflict do nothing;
  get diagnostics v_k = row_count;
  return v_n + v_k;
end $$;
revoke execute on function priv.gerar_avisos_vans(uuid) from public, anon, authenticated;

create function public.gerar_avisos_vans() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return priv.gerar_avisos_vans(priv.empresa_id());
end $$;
revoke execute on function public.gerar_avisos_vans() from public, anon;
grant execute on function public.gerar_avisos_vans() to authenticated;

-- paga: os avisos abertos da multa saem do sino
create function priv.multa_paga_resolve_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso set resolvido_em = now(), resolvido_por = auth.uid()
  where multa_van_id = new.id and resolvido_em is null and auth.uid() is not null;
  return new;
end $$;
revoke execute on function priv.multa_paga_resolve_avisos() from public, anon, authenticated;
create trigger multa_van_paga after update of pago_em on public.multa_van
  for each row when (old.pago_em is null and new.pago_em is not null) execute function priv.multa_paga_resolve_avisos();

-- todo dia às 8h05 de Brasília (11h05 UTC), com pg_cron se houver (como a projeção da agenda, 0023)
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron não disponível: avisos das vans só ao abrir o planejamento';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.unschedule(jobid) from cron.job where jobname = 'avisos-vans';
    perform cron.schedule('avisos-vans', '5 11 * * *', 'select priv.gerar_avisos_vans(null)');
  exception when others then
    raise notice 'não foi possível agendar com o pg_cron (%): avisos das vans só ao abrir o planejamento', sqlerrm;
  end;
end $$;

-- ---------------------------------------------------------------- fotos dos autos (Storage)
-- Bucket privado "multas", pasta <empresa>/<arquivo>: só o administrador grava e lê.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage não disponível: bucket "multas" não criado (só no Supabase)';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('multas', 'multas', false, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
  on conflict (id) do nothing;
  execute $p$
    create policy multas_admin_grava on storage.objects for insert to authenticated
    with check (bucket_id = 'multas'
                and (storage.foldername(name))[1] = (select priv.empresa_id())::text
                and (select priv.is_admin()))
  $p$;
  execute $p$
    create policy multas_admin_le on storage.objects for select to authenticated
    using (bucket_id = 'multas'
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and (select priv.is_admin()))
  $p$;
end $$;
