-- T13 · Arrastar no planejamento: renumera origem e destino, marca alterado só ao trocar de van
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);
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

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _v as select (select id from van where nome = 'Van 1') as v1, (select id from van where nome = 'Van 2') as v2;
insert into cliente (id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Cliente ' || n, '09010000' from generate_series(1, 5) n;
-- Van 1: C1, C2, C3; Van 2: C4, C5 (C2 projetado)
insert into atendimento (id, data, van_id, cliente_id, ordem, origem)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '2026-12-10',
       case when n <= 3 then (select v1 from _v) else (select v2 from _v) end,
       ('c1000000-0000-0000-0000-00000000000' || n)::uuid,
       case when n <= 3 then n else n - 3 end,
       case when n = 2 then 'projetado'::origem_atendimento else 'manual' end
from generate_series(1, 5) n;

create function pg_temp.lista(v uuid) returns text language sql as $$
  select string_agg(c.nome, ',' order by a.ordem) from atendimento a join cliente c on c.id = a.cliente_id
  where a.data = '2026-12-10' and a.van_id = v
$$;

select mover_atendimento('a1000000-0000-0000-0000-000000000003', (select v1 from _v), 1);
select is(pg_temp.lista((select v1 from _v)), 'Cliente 3,Cliente 1,Cliente 2', 'reordena dentro da van');
select ok(not (select alterado_manualmente from atendimento where id = 'a1000000-0000-0000-0000-000000000002'),
  'reordenar não marca o projetado como alterado');

select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v2 from _v), 2);
select is(pg_temp.lista((select v1 from _v)), 'Cliente 3,Cliente 1', 'a van de origem fica sem ele');
select is(pg_temp.lista((select v2 from _v)), 'Cliente 4,Cliente 2,Cliente 5', 'entra na posição pedida da outra van');
select is((select array_agg(ordem order by ordem) from atendimento where data = '2026-12-10' and van_id = (select v1 from _v)),
  array[1, 2], 'origem renumerada sem buracos');
select ok((select alterado_manualmente from atendimento where id = 'a1000000-0000-0000-0000-000000000002'),
  'trocar de van marca o projetado como alterado');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000001', (select v1 from _v), 1)$$,
  '42501', null, 'a van não mexe no planejamento');

reset role;
select * from finish();
rollback;
