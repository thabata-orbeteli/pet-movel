-- U121: dias de costume, mover com troca, "Não vem" e copiar a semana passada
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select ('a0000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', l, l, p::perfil,
       case when p = 'van' then (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') end
from (values (1, 'admin', 'admin'), (2, 'VAN 01', 'van')) x(n, l, p);

-- s: a segunda daqui a duas semanas (sempre no futuro)
create temp table _d as
select date_trunc('week', priv.hoje())::date + 14 as s,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as v1,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2') as v2;
grant select on _d to authenticated;
update empresa set dias_trabalho = '{1,2,3,4,5,6}';
delete from escala where data between (select s - 7 from _d) and (select s + 6 from _d);
delete from feriado where data between (select s - 7 from _d) and (select s + 6 from _d);

create function pg_temp.p(n int) returns uuid language sql as $$ select ('b1210000-0000-0000-0000-00000000000' || n)::uuid $$;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento, dias_costume)
select pg_temp.p(n), '00000000-0000-0000-0000-000000000001', nome, f::funcao_prestador, 'diaria', d::smallint[]
from (values (1, 'Mot A', 'motorista', '{1,2,3,4,5,6}'), (2, 'Mot B', 'motorista', '{1}'),
             (3, 'Banho A', 'banhista', '{2,4,6}'), (4, 'Banho B', 'tosador', '{}')) x(n, nome, f, d);
select throws_ok($$ update prestador set dias_costume = '{8}' where id = pg_temp.p(1) $$, '23514', null, 'dia da semana inválido não entra');

create function pg_temp.quem(d int, v uuid) returns text language sql as $$
  select string_agg(p.nome, ' + ' order by p.nome) from public.escala e join public.prestador p on p.id = e.prestador_id
  where e.data = (select s + d from _d) and e.van_id = v $$;

set local role anon;
select throws_ok($$ select copiar_escala_semana(current_date) $$, '42501', null, 'anon não executa');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from prestador where dias_costume <> '{}'), 0, 'a van não lê os dias de costume');
select throws_ok($$ select marcar_nao_vem(pg_temp.p(1), (select s from _d)) $$, '42501', null, 'a van não marca falta');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select mover_escala(pg_temp.p(1), 'motorista', s, v1) from _d;
select mover_escala(pg_temp.p(2), 'motorista', s, v2) from _d;
select mover_escala(pg_temp.p(3), 'banho', s, v1) from _d;
select is((select pg_temp.quem(0, v1) from _d), 'Banho A + Mot A', 'quem estava livre entra na van');

select mover_escala(pg_temp.p(1), 'motorista', s, v2, s, v1) from _d;
select is((select pg_temp.quem(0, v1) || ' / ' || pg_temp.quem(0, v2) from _d), 'Banho A + Mot B / Mot A', 'mesmo dia: os dois trocam de van');

select mover_escala(pg_temp.p(2), 'motorista', s + 1, v1) from _d;
select mover_escala(pg_temp.p(1), 'motorista', s + 1, v1, s, v2) from _d;
select is((select pg_temp.quem(1, v1) from _d), 'Mot A', 'outro dia: entra no lugar');
select is((select pg_temp.quem(0, v2) from _d), null, 'quem saiu já está noutra van naquele dia: não troca, o lugar fica vazio');

select marcar_nao_vem(pg_temp.p(3), s, ' médico ') from _d;
select is((select pg_temp.quem(0, v1) from _d), 'Mot B', 'Não vem tira a pessoa da van do dia');
select is((select comentario from disponibilidade where prestador_id = pg_temp.p(3) and data = (select s from _d) and not vem), 'médico', 'e guarda o motivo');
select marcar_nao_vem(pg_temp.p(3), s) from _d;
select is((select count(*)::int from disponibilidade where prestador_id = pg_temp.p(3)), 1, 'marcar de novo não duplica');

-- ================================================================ copiar: semana s-7 → s
delete from escala where data >= (select s - 7 from _d) and data <= (select s + 6 from _d);
select mover_escala(pg_temp.p(1), 'motorista', s - 7 + d, v1) from _d, generate_series(0, 3) d;
select mover_escala(pg_temp.p(3), 'banho', s - 7, v1) from _d;
select mover_escala(pg_temp.p(2), 'motorista', s + 1, v1) from _d;
insert into feriado (data, nome, abrangencia) select s + 2, 'Nacional de teste', 'nacional' from _d;
select throws_ok($$ select copiar_escala_semana((select s + 1 from _d)) $$, '22023', null, 'só a partir da segunda');
select is((select copiar_escala_semana(s) from _d), 2, 'copia segunda e quinta; pula quem não vem, lugar cheio e feriado');
select is((select pg_temp.quem(0, v1) from _d), 'Mot A', 'quem marcou que não vem não entra');
select is((select pg_temp.quem(1, v1) from _d), 'Mot B', 'o que já estava montado fica');
select is((select pg_temp.quem(2, v1) from _d), null, 'feriado fica vazio');
select is((select copiar_escala_semana(s) from _d), 0, 'copiar de novo não muda nada');

select * from finish();
rollback;
