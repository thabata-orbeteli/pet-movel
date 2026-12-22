-- U47 · Pedidos da equipe (Reposição e Reparos): van cria, edita, apaga e reforça só na própria van e só aberto;
-- não resolve; admin resolve; reforço não duplica; pedido novo cai no sino
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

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

create temporary table _v as select
  (select id from prestador where nome = 'Larissa') as larissa,
  (select id from prestador where ativo and nome <> 'Larissa' order by nome limit 1) as outra;
grant select on _v to authenticated;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('dd000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
grant execute on function pg_temp.m(int) to authenticated;

-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_pedido_equipe(pg_temp.m(1), 'reposicao', '  Shampoo neutro ', (select larissa from _v), now()), 'aplicado', 'van registra pedido');
select is(registrar_pedido_equipe(pg_temp.m(1), 'reposicao', 'Shampoo neutro', (select larissa from _v), now()), 'repetido', 'reenvio do mesmo id não duplica');
select is(registrar_pedido_equipe(pg_temp.m(2), 'reparo', 'Torneira pingando', (select larissa from _v), now()), 'aplicado', 'pedido de reparo');
select is((select texto from pedido_equipe where id = pg_temp.m(1)), 'Shampoo neutro', 'texto sem espaços nas pontas');
select throws_ok($$select registrar_pedido_equipe(pg_temp.m(3), 'outra', 'x', (select larissa from _v), now())$$,
                 '22023', 'Escolha Reposição ou Reparos', 'aba inválida');
select throws_ok($$select registrar_pedido_equipe(pg_temp.m(3), 'reparo', repeat('x', 301), (select larissa from _v), now())$$,
                 '22023', 'Pedido com mais de 300 letras', 'texto acima de 300');
select throws_ok($$select registrar_pedido_equipe(pg_temp.m(3), 'reparo', 'x', gen_random_uuid(), now())$$,
                 '22023', 'Escolha quem está pedindo', 'pessoa que não é da empresa (pedido antigo na fila)');
select is(editar_pedido_equipe(pg_temp.m(1), 'Shampoo neutro 5 L'), 'aplicado', 'van edita o próprio pedido aberto');
select is(reforcar_pedido_equipe(pg_temp.m(10), pg_temp.m(1), (select outra from _v), now()), 'aplicado', '"Também precisa"');
select is(reforcar_pedido_equipe(pg_temp.m(10), pg_temp.m(1), (select outra from _v), now()), 'repetido', 'reenvio do reforço');
select is(reforcar_pedido_equipe(pg_temp.m(11), pg_temp.m(1), (select outra from _v), now()), 'repetido', 'a mesma pessoa não reforça duas vezes');
select is(reforcar_pedido_equipe(pg_temp.m(12), pg_temp.m(1), (select larissa from _v), now()), 'repetido', 'quem pediu não reforça o próprio');
select is((select count(*)::int from pedido_equipe_reforco), 1, 'um reforço só');
select throws_ok($$select resolver_pedido_equipe(pg_temp.m(1), 'ok')$$, '42501', null, 'van não resolve');

-- ================================================================ Van 2
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is((select count(*)::int from pedido_equipe) + (select count(*)::int from pedido_equipe_reforco), 0, 'Van 2 não lê os pedidos da Van 1');
select throws_ok($$select editar_pedido_equipe(pg_temp.m(1), 'x')$$, '22023', 'Pedido não encontrado', 'Van 2 não edita');
select throws_ok($$select apagar_pedido_equipe(pg_temp.m(2))$$, '22023', 'Pedido não encontrado', 'Van 2 não apaga');
select throws_ok($$select reforcar_pedido_equipe(pg_temp.m(13), pg_temp.m(1), (select larissa from _v), now())$$,
                 '22023', 'Pedido não encontrado', 'Van 2 não reforça');
select throws_ok($$select registrar_pedido_equipe(pg_temp.m(1), 'reparo', 'x', (select larissa from _v), now())$$,
                 '22023', 'Pedido não encontrado', 'id de pedido da Van 1 não vira "repetido" para a Van 2');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select count(*)::int from aviso where tipo = 'pedido_equipe' and resolvido_em is null), 2, 'cada pedido novo é um aviso no sino');
select lives_ok($$select resolver_pedido_equipe(pg_temp.m(1), 'Comprei no atacado')$$, 'admin resolve com comentário');
select is((select (comentario_resolucao, resolvido_em is not null) from pedido_equipe where id = pg_temp.m(1)),
          ('Comprei no atacado'::text, true), 'resolvido com comentário; o aviso também sai do sino');

-- ================================================================ Van 1 de novo: resolvido não muda; apagar aberto
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select editar_pedido_equipe(pg_temp.m(1), 'x')$$, '22023', 'Pedido já resolvido: não muda mais', 'resolvido não se edita');
select is(apagar_pedido_equipe(pg_temp.m(2)), 'aplicado', 'apaga o pedido aberto');
select is(apagar_pedido_equipe(pg_temp.m(2)), 'repetido', 'reenvio do apagar é repetido');
reset role;
select is((select count(*)::int from aviso where id = pg_temp.m(2)), 0, 'o aviso do pedido apagado sai do sino');

select * from finish();
rollback;
