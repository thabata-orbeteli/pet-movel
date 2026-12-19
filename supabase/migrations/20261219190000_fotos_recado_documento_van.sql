-- Fotos no recado da equipe e Documento da van (Thábata 19/12: "ok em tudo" na proposta do thread).
--
-- 1. Fotos do atendimento: a equipe anexa até 3 fotos ao recado da finalização (ou depois, no card finalizado
--    do dia). A foto é reduzida no celular (~150 KB), sobe pela fila offline para o bucket privado
--    "atendimentos" (pasta <empresa>/<van>/<id>.jpg) e a linha é gravada por anexar_foto_atendimento.
--    Quem vê: o administrador (todas) e a van (só as da própria van). O cliente não vê.
--    Guardar 12 meses (decisão da Thábata); a limpeza automática fica para depois (as primeiras vencem em 12/2027).
-- 2. Documento da van: o administrador sobe PDF ou foto (ex.: CRLV) por van, bucket privado "documentos"
--    (pasta <empresa>/<van>/<id>.<ext>); a van lê só os da própria van e guarda no celular para abrir sem sinal.

-- ---------------------------------------------------------------- fotos do atendimento
create table public.atendimento_foto (
  id             uuid primary key,                       -- gerado no celular: reenvio não duplica
  empresa_id     uuid not null default priv.empresa_id() references public.empresa(id),
  atendimento_id uuid not null references public.atendimento(id),
  van_id         uuid not null references public.van(id),
  foto           text not null check (length(foto) <= 300),  -- caminho no bucket "atendimentos"
  hora_celular   timestamptz not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index atendimento_foto_atendimento_idx on public.atendimento_foto (atendimento_id);
comment on table public.atendimento_foto is 'Fotos do recado da equipe (até 3 por atendimento), bucket "atendimentos"';

select priv.preparar_tabela('public.atendimento_foto'::regclass);
select priv.politica_admin('public.atendimento_foto'::regclass);
select priv.fk_empresa('public.atendimento_foto'::regclass, 'atendimento_id', 'public.atendimento'::regclass);
select priv.fk_empresa('public.atendimento_foto'::regclass, 'van_id', 'public.van'::regclass);

-- a van lê as fotos da própria van (grava só pela função)
create policy van_le on public.atendimento_foto for select to authenticated
  using (van_id = (select priv.van_id()) and empresa_id = (select priv.empresa_id()));

create function public.anexar_foto_atendimento(p_id uuid, p_atendimento uuid, p_foto text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_van     uuid := priv.van_id();
  v_hora    timestamptz;
  v_at      public.atendimento;
  v_ja      public.atendimento_foto;
begin
  if v_van is null then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_id is null or p_atendimento is null or p_hora_celular is null or p_foto is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;

  select * into v_ja from public.atendimento_foto where id = p_id;
  if v_ja.id is not null then
    if v_ja.empresa_id = v_empresa and v_ja.van_id = v_van then
      return 'repetido';
    end if;
    raise exception 'Foto não encontrada' using errcode = '22023';
  end if;

  -- só na pasta da própria van, com o nome que o celular gera
  if p_foto !~ ('^' || v_empresa::text || '/' || v_van::text || '/[0-9a-f-]{36}\.jpg$') then
    raise exception 'Foto inválida' using errcode = '22023';
  end if;
  v_hora := least(p_hora_celular, now());

  -- atendimento de hoje (do dia do toque, para a fila que chega depois da meia-noite) da própria van
  select * into v_at from public.atendimento where id = p_atendimento and empresa_id = v_empresa;
  if v_at.id is null
     or v_at.van_id is distinct from v_van
     or v_at.situacao = 'cancelado'
     or v_at.data <> (v_hora at time zone 'America/Sao_Paulo')::date
     or v_at.data < priv.hoje() - 1 then
    raise exception 'Atendimento de hoje não encontrado' using errcode = '22023';
  end if;

  -- duas fotos chegando juntas não passam de 3
  perform pg_advisory_xact_lock(hashtextextended('foto_atendimento:' || v_at.id::text, 0));
  if (select count(*) from public.atendimento_foto where atendimento_id = v_at.id) >= 3 then
    raise exception 'Até 3 fotos por atendimento' using errcode = '22023';
  end if;

  insert into public.atendimento_foto (id, empresa_id, atendimento_id, van_id, foto, hora_celular)
  values (p_id, v_empresa, v_at.id, v_van, p_foto, v_hora)
  on conflict (id) do nothing;
  if not found then
    return 'repetido';
  end if;
  return 'aplicado';
end $$;

revoke execute on function public.anexar_foto_atendimento(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.anexar_foto_atendimento(uuid, uuid, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------- documentos da van
create table public.documento_van (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default priv.empresa_id() references public.empresa(id),
  van_id     uuid not null references public.van(id),
  nome       text not null check (length(btrim(nome)) between 1 and 80),
  arquivo    text not null check (length(arquivo) <= 300),   -- caminho no bucket "documentos"
  tipo       text not null check (tipo in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documento_van_van_idx on public.documento_van (van_id);
comment on table public.documento_van is 'Documentos da van (ex.: CRLV) para mostrar numa abordagem; bucket "documentos"';

select priv.preparar_tabela('public.documento_van'::regclass);
select priv.politica_admin('public.documento_van'::regclass);
select priv.fk_empresa('public.documento_van'::regclass, 'van_id', 'public.van'::regclass);

create policy van_le on public.documento_van for select to authenticated
  using (van_id = (select priv.van_id()) and empresa_id = (select priv.empresa_id()));

-- ---------------------------------------------------------------- fase de testes
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('atendimento_foto', 'Foto do recado da equipe', 66, true, false, $d$t.id::text$d$),
('documento_van', 'Documento da van', 23, false, false,
  $d$coalesce((select v.nome from public.van v where v.id = t.van_id), '') || ' · ' || t.nome$d$);
insert into priv.modo_teste_foto (tabela, coluna, bucket) values
  ('atendimento_foto', 'foto', 'atendimentos'),
  ('documento_van', 'arquivo', 'documentos');

-- ---------------------------------------------------------------- Storage
-- Só existe no Supabase de verdade; no banco de teste local (sem o schema storage) é pulado.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage não disponível: buckets "atendimentos" e "documentos" não criados (só no Supabase)';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('atendimentos', 'atendimentos', false, 1048576, array['image/jpeg', 'image/webp', 'image/png']),
    ('documentos', 'documentos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/webp', 'image/png'])
  on conflict (id) do nothing;

  -- fotos: pasta <empresa>/<van>/<arquivo>. A van grava e lê a própria pasta; o admin lê a empresa toda.
  execute $p$
    create policy atendimentos_van_grava on storage.objects for insert to authenticated
    with check (bucket_id = 'atendimentos'
                and (storage.foldername(name))[1] = (select priv.empresa_id())::text
                and (storage.foldername(name))[2] = (select priv.van_id())::text)
  $p$;
  execute $p$
    create policy atendimentos_le on storage.objects for select to authenticated
    using (bucket_id = 'atendimentos'
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and ((select priv.is_admin()) or (storage.foldername(name))[2] = (select priv.van_id())::text))
  $p$;

  -- documentos: só o admin grava e apaga (trocar o CRLV todo ano); a van lê a pasta da própria van.
  execute $p$
    create policy documentos_admin_grava on storage.objects for insert to authenticated
    with check (bucket_id = 'documentos'
                and (storage.foldername(name))[1] = (select priv.empresa_id())::text
                and (select priv.is_admin()))
  $p$;
  execute $p$
    create policy documentos_admin_apaga on storage.objects for delete to authenticated
    using (bucket_id = 'documentos'
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and (select priv.is_admin()))
  $p$;
  execute $p$
    create policy documentos_le on storage.objects for select to authenticated
    using (bucket_id = 'documentos'
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and ((select priv.is_admin()) or (storage.foldername(name))[2] = (select priv.van_id())::text))
  $p$;

  -- a fase de testes também tira as fotos dos atendimentos
  drop policy if exists fase_testes_apaga_fotos on storage.objects;
  execute $p$
    create policy fase_testes_apaga_fotos on storage.objects for delete to authenticated
    using (bucket_id in ('cupons', 'multas', 'atendimentos')
           and (storage.foldername(name))[1] = (select priv.empresa_id())::text
           and (select priv.is_admin())
           and exists (select 1 from public.empresa e where e.id = (select priv.empresa_id()) and e.modo_teste))
  $p$;
end $$;
