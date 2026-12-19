-- Fotos do recado da equipe (até 3, só da própria van e do dia, pasta da van, reenvio idempotente) e
-- documento da van (admin grava; a van lê só o da própria van)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

insert into cliente (id, empresa_id, nome, rua, numero, bairro, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', 'Rua Sete', '7', 'Jardim', '09010000');
-- 1: Van 1 hoje · 2: Van 2 hoje · 3: Van 1 há 3 dias · 4: Van 1 hoje cancelado
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001'::uuid,
       priv.hoje() - d, (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = v),
       'c1000000-0000-0000-0000-000000000001'::uuid, n, s::situacao_atendimento
from (values (1, 0, 'Van 1', 'agendado'), (2, 0, 'Van 2', 'agendado'), (3, 3, 'Van 1', 'agendado'),
             (4, 0, 'Van 1', 'cancelado')) x(n, d, v, s);

create function pg_temp.f(n int) returns uuid language sql as
  $$ select ('f0700000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.at(n int) returns uuid language sql as
  $$ select ('a1000000-0000-0000-0000-00000000000' || n)::uuid $$;
-- caminho da foto na pasta da van (empresa/van/id.jpg)
create function pg_temp.cam(v text, n int) returns text language sql as
  $$ select '00000000-0000-0000-0000-000000000001/' || (select id from public.van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = v)::text
            || '/' || pg_temp.f(n)::text || '.jpg' $$;

-- ================================================================ anon
set local role anon;
select throws_ok($$ select anexar_foto_atendimento(pg_temp.f(99), pg_temp.at(1), 'x', now()) $$, '42501', null, 'anon não executa');
reset role;

-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(anexar_foto_atendimento(pg_temp.f(1), pg_temp.at(1), pg_temp.cam('Van 1', 1), now()), 'aplicado', 'foto aplicada');
select is(anexar_foto_atendimento(pg_temp.f(1), pg_temp.at(1), pg_temp.cam('Van 1', 1), now()), 'repetido', 'reenvio do mesmo id é repetido');
select is(anexar_foto_atendimento(pg_temp.f(2), pg_temp.at(1), pg_temp.cam('Van 1', 2), now()), 'aplicado', '2ª foto');
select is(anexar_foto_atendimento(pg_temp.f(3), pg_temp.at(1), pg_temp.cam('Van 1', 3), now()), 'aplicado', '3ª foto');
select throws_ok($$ select anexar_foto_atendimento(pg_temp.f(4), pg_temp.at(1), pg_temp.cam('Van 1', 4), now()) $$,
                 '22023', 'Até 3 fotos por atendimento', 'a 4ª foto é recusada');
select throws_ok($$ select anexar_foto_atendimento(pg_temp.f(5), pg_temp.at(2), pg_temp.cam('Van 1', 5), now()) $$,
                 '22023', 'Atendimento de hoje não encontrado', 'não anexa em atendimento de outra van');
select throws_ok($$ select anexar_foto_atendimento(pg_temp.f(6), pg_temp.at(3), pg_temp.cam('Van 1', 6), now()) $$,
                 '22023', 'Atendimento de hoje não encontrado', 'não anexa em atendimento de outro dia');
select throws_ok($$ select anexar_foto_atendimento(pg_temp.f(7), pg_temp.at(4), pg_temp.cam('Van 1', 7), now()) $$,
                 '22023', 'Atendimento de hoje não encontrado', 'não anexa em atendimento cancelado');
select throws_ok($$ select anexar_foto_atendimento(pg_temp.f(8), pg_temp.at(1), pg_temp.cam('Van 2', 8), now()) $$,
                 '22023', 'Foto inválida', 'caminho fora da pasta da própria van é recusado');
select is((select count(*)::int from atendimento_foto), 3, 'a van lê as 3 fotos da própria van');
select throws_ok($$ insert into atendimento_foto (id, atendimento_id, van_id, foto, hora_celular)
                    select pg_temp.f(9), pg_temp.at(1), van_id, 'x', now() from atendimento where id = pg_temp.at(1) $$,
                 '42501', null, 'a van não grava a tabela direto');
reset role;

-- ================================================================ Van 2: não vê as fotos da Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is((select count(*)::int from atendimento_foto), 0, 'outra van não vê as fotos');
reset role;

-- ================================================================ Documento da van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
insert into documento_van (van_id, nome, arquivo, tipo)
select id, 'CRLV ' || nome, '00000000-0000-0000-0000-000000000001/' || id || '/doc.pdf', 'application/pdf'
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome in ('Van 1', 'Van 2');
select is((select count(*)::int from documento_van), 2, 'admin grava e lê os documentos');
select is((select count(*)::int from atendimento_foto), 3, 'admin lê todas as fotos');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select array_agg(nome) from documento_van), array['CRLV Van 1'], 'a van lê só o documento da própria van');
select throws_ok($$ insert into documento_van (van_id, nome, arquivo, tipo)
                    select id, 'X', 'x', 'application/pdf' from van where nome = 'Van 1' limit 1 $$,
                 '42501', null, 'a van não grava documento');
delete from documento_van;
reset role;
select is((select count(*)::int from documento_van), 2, 'a van não apaga documento');

select * from finish();
rollback;
