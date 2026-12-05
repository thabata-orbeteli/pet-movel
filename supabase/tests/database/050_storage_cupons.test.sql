-- R47 · Fotos dos cupons (bucket "cupons" do Storage): quem grava e quem lê.
-- Só roda com o Storage (Supabase de verdade ou `supabase start` sem excluir storage-api); no banco local sem o
-- schema storage os testes são pulados. Todo acesso ao schema storage é por SQL dinâmico (o arquivo precisa
-- compilar mesmo sem ele).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

create schema teste;
grant usage on schema teste to anon, authenticated;
create function teste.tentar(cmd text) returns text
language plpgsql as $$
begin
  execute cmd;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create function teste.valor(cmd text) returns text
language plpgsql as $$
declare v text;
begin
  execute cmd into v;
  return v;
exception when others then
  return '!' || sqlstate;
end $$;
grant execute on all functions in schema teste to anon, authenticated;

create temporary table _s as select to_regclass('storage.objects') is not null as tem,
  '00000000-0000-0000-0000-000000000001'::uuid as emp, '00000000-0000-0000-0000-00000000000b'::uuid as emp_b,
  (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
  'f0000000-0000-0000-0000-00000000000b'::uuid as van_b;
grant select on _s to anon, authenticated;

-- cenário: empresa B com van; usuários; um cupom da Van 2 e um da empresa B (gravados pelo dono)
insert into empresa (id, nome) values ('00000000-0000-0000-0000-00000000000b', 'Empresa B');
insert into van (id, empresa_id, nome) values ('f0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Van B');
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000006', 'inativo@teste.local'),
  ('a0000000-0000-0000-0000-000000000007', 'perdido@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
delete from auth.sessions where id = 'e0000000-0000-0000-0000-000000000007';
insert into usuario (id, empresa_id, login, nome, perfil, van_id, ativo)
select 'a0000000-0000-0000-0000-000000000001'::uuid, emp, 'admin', 'Carlos', 'admin'::perfil, null::uuid, true from _s union all
select 'a0000000-0000-0000-0000-000000000002', emp, 'VAN 01', 'Van 1', 'van', van1, true from _s union all
select 'a0000000-0000-0000-0000-000000000006', emp, 'VAN 01 antigo', 'Ex-equipe', 'van', van1, false from _s union all
select 'a0000000-0000-0000-0000-000000000007', emp, 'VAN 01 perdido', 'Celular perdido', 'van', van1, true from _s;

do $$
begin
  if to_regclass('storage.objects') is not null then
    execute format($i$insert into storage.objects (bucket_id, name) values
      ('cupons', '%s/%s/van2.jpg'), ('cupons', '%s/%s/b.jpg')$i$,
      (select emp from _s), (select van2 from _s), (select emp_b from _s), (select van_b from _s));
  end if;
end $$;

-- caminho de um arquivo: <empresa>/<van>/<nome>
create function teste.cupom(p_emp uuid, p_van uuid, p_nome text) returns text
language sql as $$ select format($i$insert into storage.objects (bucket_id, name) values ('cupons', '%s/%s/%s')$i$, p_emp, p_van, p_nome) $$;
grant execute on function teste.cupom(uuid, uuid, text) to anon, authenticated;
create function teste.quantos() returns text
language sql as $$ select teste.valor($q$select count(*)::text from storage.objects where bucket_id = 'cupons'$q$) $$;
grant execute on function teste.quantos() to anon, authenticated;

-- ================================================================ bucket e políticas
-- no Supabase (há o papel do Storage) os testes têm de rodar de verdade, não ser pulados
select ok((select tem from _s) or not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin'),
  'no Supabase com Storage os testes do bucket rodam (não são pulados)');
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.valor($q$select public::text || ' ' || file_size_limit || ' ' || array_to_string(allowed_mime_types, ',')
                   from storage.buckets where id = 'cupons'$q$),
     'false 1048576 image/jpeg,image/webp,image/png', 'bucket cupons privado, até 1 MB, só jpeg, webp e png') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.valor($q$select string_agg(policyname || ':' || cmd || ':' || array_to_string(roles, ','), ' ' order by policyname)
                   from pg_policies where schemaname = 'storage' and tablename = 'objects'
                    and (qual like '%cupons%' or with_check like '%cupons%')$q$),
     'cupons_le:SELECT:authenticated cupons_van_grava:INSERT:authenticated fase_testes_apaga_fotos:DELETE:authenticated',
     'só três políticas no bucket: a van grava, a empresa lê, o administrador apaga na fase de testes (U16)') end;

-- ================================================================ van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.tentar(teste.cupom((select emp from _s), (select van1 from _s), 'a.jpg')), 'ok', 'van 1 grava na própria pasta') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(array[teste.tentar(teste.cupom((select emp from _s), (select van2 from _s), 'x.jpg')),
           teste.tentar(teste.cupom((select emp_b from _s), (select van_b from _s), 'x.jpg')),
           teste.tentar($q$insert into storage.objects (bucket_id, name) values ('cupons', 'x.jpg')$q$)],
     array['42501', '42501', '42501'], 'van 1 não grava na pasta da Van 2, da empresa B nem na raiz') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.quantos(), '1', 'van 1 lê só o próprio cupom') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  ok(teste.tentar($q$update storage.objects set name = name || '.x' where bucket_id = 'cupons'$q$) is not null
     and teste.tentar($q$delete from storage.objects where bucket_id = 'cupons'$q$) is not null, 'van 1 tenta mudar e apagar (conferido abaixo)') end;
reset role;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.valor(format($q$select count(*)::text from storage.objects where bucket_id = 'cupons' and name = '%s/%s/a.jpg'$q$,
                        (select emp from _s), (select van1 from _s))), '1', 'o cupom da van 1 continua igual (não mudou nem foi apagado)') end;

-- ================================================================ admin da empresa A
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.quantos(), '2', 'admin lê os cupons das vans da empresa e nada da empresa B') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.tentar(teste.cupom((select emp from _s), (select van1 from _s), 'adm.jpg')), '42501', 'admin não grava cupom') end;
reset role;

-- ================================================================ desativado, celular perdido e visitante
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000006","session_id":"e0000000-0000-0000-0000-000000000006"}';
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.tentar(teste.cupom((select emp from _s), (select van1 from _s), 'ina.jpg')), '42501', 'desativado não grava') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.quantos(), '0', 'desativado não lê') end;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000007","session_id":"e0000000-0000-0000-0000-000000000007"}';
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.tentar(teste.cupom((select emp from _s), (select van1 from _s), 'perd.jpg')), '42501', 'celular perdido não grava') end;
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  is(teste.quantos(), '0', 'celular perdido não lê') end;
reset role;
set local role anon;
set local request.jwt.claims = '{}';
select case when not (select tem from _s) then skip('sem Storage neste banco', 1) else
  ok(teste.quantos() in ('0', '!42501') and teste.tentar(teste.cupom((select emp from _s), (select van1 from _s), 'anon.jpg')) = '42501',
     'visitante não lê nem grava') end;
reset role;

select * from finish();
rollback;
