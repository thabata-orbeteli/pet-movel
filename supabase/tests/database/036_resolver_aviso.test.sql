-- R38 · Resolver aviso desliga a etiqueta "conferir" quando não sobra aviso aberto do atendimento
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Márcia', '09010000');
insert into atendimento (id, empresa_id, data, van_id, cliente_id, conflito_conferir)
select a.id, '00000000-0000-0000-0000-000000000001', priv.hoje(), (select id from van where nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000001', true
from (values ('a1000000-0000-0000-0000-000000000001'::uuid), ('a1000000-0000-0000-0000-000000000002'::uuid)) a(id);
insert into aviso (id, empresa_id, tipo, atendimento_id, texto) values
  ('a7000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'conflito', 'a1000000-0000-0000-0000-000000000001', 'um'),
  ('a7000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'conflito', 'a1000000-0000-0000-0000-000000000001', 'dois'),
  ('a7000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'conflito', 'a1000000-0000-0000-0000-000000000002', 'três'),
  ('a7000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'conflito', 'a1000000-0000-0000-0000-000000000002', 'quatro');

-- van não executa
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select resolver_aviso('a7000000-0000-0000-0000-000000000001')$$, '42501', null, 'van não resolve aviso');
select throws_ok($$select conferir_atendimento('a1000000-0000-0000-0000-000000000001')$$, '42501', null, 'van não confere atendimento');

-- admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select lives_ok($$select resolver_aviso('a7000000-0000-0000-0000-000000000001')$$, 'resolve o primeiro aviso');
select is((select resolvido_por from aviso where id = 'a7000000-0000-0000-0000-000000000001'),
          'a0000000-0000-0000-0000-000000000001'::uuid, 'marca quem viu');
select is((select conflito_conferir from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), true,
          'com outro aviso aberto a etiqueta continua');
select lives_ok($$select resolver_aviso('a7000000-0000-0000-0000-000000000002')$$, 'resolve o último aviso');
select is((select conflito_conferir from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), false,
          'resolver o último aviso desliga a etiqueta');
select lives_ok($$select resolver_aviso('a7000000-0000-0000-0000-000000000002')$$, 'resolver de novo não dá erro');
select throws_ok($$select resolver_aviso('a7000000-0000-0000-0000-0000000000ff')$$, 'P0002', 'Aviso não encontrado', 'aviso inexistente');

select lives_ok($$select conferir_atendimento('a1000000-0000-0000-0000-000000000002')$$, '"Conferido" no card');
select is((select row((select conflito_conferir from atendimento where id = 'a1000000-0000-0000-0000-000000000002'),
                      (select count(*) from aviso where atendimento_id = 'a1000000-0000-0000-0000-000000000002' and resolvido_em is null))::text),
          row(false, 0::bigint)::text, '"Conferido" desliga a etiqueta e marca vistos os avisos do atendimento');

select * from finish();
rollback;
