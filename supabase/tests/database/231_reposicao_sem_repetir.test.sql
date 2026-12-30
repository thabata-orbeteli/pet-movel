-- Reposição: o mesmo item entra uma vez por dia em cada van (Tata 30/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dd310000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function pg_temp.m(int) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_pedido_equipe(pg_temp.m(1), 'reposicao', 'Perfume Donna', null, now()), 'aplicado', 'primeiro pedido do dia');
select is(registrar_pedido_equipe(pg_temp.m(2), 'reposicao', 'Perfume Donna', null, now()), 'repetido', 'mesmo item no mesmo dia');
select is(registrar_pedido_equipe(pg_temp.m(3), 'reposicao', '  perfume   DONNA ', null, now()), 'repetido', 'maiúsculas e espaços não contam');
select is((select count(*)::int from pedido_equipe where aba = 'reposicao'), 1, 'um pedido só');
select is(registrar_pedido_equipe(pg_temp.m(4), 'reposicao', 'Perfume Blue', null, now()), 'aplicado', 'outro item entra');
select throws_ok($$select editar_pedido_equipe(pg_temp.m(4), 'Perfume Donna')$$, '22023', 'Este item já foi pedido hoje', 'editar não cria repetido');
select is(registrar_pedido_equipe(pg_temp.m(5), 'reposicao', 'Perfume Donna', null, now() - interval '1 day'), 'aplicado', 'outro dia não conta');
select registrar_pedido_equipe(pg_temp.m(6), 'reparo', 'Torneira', null, now());
select is(registrar_pedido_equipe(pg_temp.m(7), 'reparo', 'Torneira', null, now()), 'aplicado', 'Reparos não muda');
select apagar_pedido_equipe(pg_temp.m(1));
select is(registrar_pedido_equipe(pg_temp.m(8), 'reposicao', 'Perfume Donna', null, now()), 'aplicado', 'apagar libera o item');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(registrar_pedido_equipe(pg_temp.m(9), 'reposicao', 'Perfume Donna', null, now()), 'aplicado', 'outra van pede o mesmo item');
reset role;
select is((select count(*)::int from aviso where id in (pg_temp.m(2), pg_temp.m(3))), 0, 'repetido não vira aviso do Carlos');
select ok(not has_function_privilege('authenticated', 'priv.reposicao_ja_pedida(uuid, date, text, uuid)', 'execute'), 'função interna fechada');

select * from finish();
rollback;
