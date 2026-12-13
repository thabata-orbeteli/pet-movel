-- U46 · Anexar o cupom depois: só gasto da própria van, dos últimos 7 dias, sem foto; reenvio é 'repetido'
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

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
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina,
  (select id from prestador where nome = 'Larissa') as larissa;
grant select on _v to authenticated;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.f(van uuid, n int) returns text language sql as
  $$ select '00000000-0000-0000-0000-000000000001/' || van::text || '/' || pg_temp.m(n)::text || '.jpg' $$;
grant execute on function pg_temp.m(int), pg_temp.f(uuid, int) to authenticated;

-- caixas: hoje (fechado) e há 10 dias, na Van 1
insert into caixa_van (id, empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select 'cc000000-0000-0000-0000-000000000001'::uuid, emp, van1, priv.hoje(), 100, now(), 'a0000000-0000-0000-0000-000000000001'::uuid, 0, 0, 0 from _v
union all
select 'cc000000-0000-0000-0000-000000000002', emp, van1, priv.hoje() - 10, 100, now(), 'a0000000-0000-0000-0000-000000000001', 0, 0, 0 from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, hora_celular)
select pg_temp.m(1), emp, 'cc000000-0000-0000-0000-000000000001'::uuid, 'gasto', 30, gasolina, null, now() from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, hora_celular)
select pg_temp.m(2), emp, 'cc000000-0000-0000-0000-000000000001'::uuid, 'gasto', 20, gasolina, pg_temp.f(van1, 99), now() from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, categoria_gasto_id, foto, hora_celular)
select pg_temp.m(3), emp, 'cc000000-0000-0000-0000-000000000002'::uuid, 'gasto', 15, gasolina, null, now() - interval '10 days' from _v;
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select 'c1000000-0000-0000-0000-000000000001', emp, 'Márcia', '09010000', 'na_hora' from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, recebimento_de, cliente_id, hora_celular)
select pg_temp.m(4), emp, 'cc000000-0000-0000-0000-000000000001', 'recebimento', 50, 'avulso', 'c1000000-0000-0000-0000-000000000001', now() from _v;

-- ================================================================ Van 2: não anexa em gasto da Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select throws_ok($$select anexar_foto_gasto(pg_temp.m(10), pg_temp.m(1), pg_temp.f((select van2 from _v), 10), now())$$,
                 '22023', 'Gasto não encontrado', 'outra van não anexa foto no gasto da Van 1');

-- ================================================================ Van 1
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select anexar_foto_gasto(pg_temp.m(11), pg_temp.m(1), pg_temp.f((select van2 from _v), 11), now())$$,
                 '22023', 'Foto do cupom inválida', 'foto na pasta de outra van é recusada');
select is(anexar_foto_gasto(pg_temp.m(12), pg_temp.m(1), pg_temp.f((select van1 from _v), 12), now()), 'aplicado',
          'anexa a foto no gasto da própria van, com o caixa fechado');
select is(anexar_foto_gasto(pg_temp.m(12), pg_temp.m(1), pg_temp.f((select van1 from _v), 12), now()), 'repetido',
          'reenvio do mesmo id é repetido');
select is((select foto from movimento_caixa where id = pg_temp.m(1)), pg_temp.f((select van1 from _v), 12), 'foto gravada');
select is((select (valor, categoria_gasto_id) from movimento_caixa where id = pg_temp.m(1)),
          (30.00::numeric(10,2), (select gasolina from _v)), 'valor e categoria não mudam');
select throws_ok($$select anexar_foto_gasto(pg_temp.m(13), pg_temp.m(1), pg_temp.f((select van1 from _v), 13), now())$$,
                 '22023', 'Este gasto já tem foto do cupom', 'não troca a foto que acabou de anexar');
select throws_ok($$select anexar_foto_gasto(pg_temp.m(14), pg_temp.m(2), pg_temp.f((select van1 from _v), 14), now())$$,
                 '22023', 'Este gasto já tem foto do cupom', 'gasto que já tinha foto é recusado');
select throws_ok($$select anexar_foto_gasto(pg_temp.m(15), pg_temp.m(3), pg_temp.f((select van1 from _v), 15), now())$$,
                 '22023', 'Gasto com mais de 7 dias: mostre o cupom ao Carlos', 'gasto com mais de 7 dias é recusado');
select throws_ok($$select anexar_foto_gasto(pg_temp.m(16), pg_temp.m(4), pg_temp.f((select van1 from _v), 16), now())$$,
                 '22023', 'Só gasto tem foto do cupom', 'movimento que não é gasto é recusado');
select throws_ok($$select anexar_foto_gasto(pg_temp.m(17), pg_temp.m(99), pg_temp.f((select van1 from _v), 17), now())$$,
                 '22023', 'Gasto não encontrado', 'movimento inexistente');
select is((select saldo_calculado from caixa_van where id = 'cc000000-0000-0000-0000-000000000001'), 0.00::numeric(10,2),
          'caixa fechado continua como estava');

-- ================================================================ admin não usa (só o celular da van)
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select anexar_foto_gasto(pg_temp.m(18), pg_temp.m(3), pg_temp.f((select van1 from _v), 18), now())$$,
                 '42501', 'Só o celular da van usa o caixa', 'admin não anexa pela função da van');
reset role;
select is((select count(*)::int from movimento_caixa where cupom_acao_id is not null), 1, 'só uma foto anexada');

select * from finish();
rollback;
