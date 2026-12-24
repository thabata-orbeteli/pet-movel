-- Escala: dia de costume entra sozinho, sem expediente tira todos (Thábata 23/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select ('a0000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', l, l, p::perfil,
       case when p = 'van' then (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') end
from (values (1, 'admin', 'admin'), (2, 'VAN 01', 'van')) x(n, l, p);

-- s: a segunda que vem (sempre no futuro e dentro das duas semanas)
create temp table _d as
select date_trunc('week', priv.hoje())::date + 7 as s,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as v1,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2') as v2;
grant select on _d to authenticated;
insert into cliente (empresa_id, nome, cep) values ('00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
delete from escala where data >= priv.hoje() - 70;
delete from feriado where data between priv.hoje() - 30 and priv.hoje() + 30;
update empresa set dias_trabalho = '{1,2,3,4,5,6}', dados_reais_desde = null;

create function pg_temp.p(n int) returns uuid language sql as $$ select ('b1210000-0000-0000-0000-00000000000' || n)::uuid $$;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento, dias_costume)
select pg_temp.p(n), '00000000-0000-0000-0000-000000000001', nome, f::funcao_prestador, 'diaria', d::smallint[]
from (values (1, 'Mot', 'motorista', '{1,2,3}'), (2, 'Ban', 'banhista', '{1,2,3}'), (3, 'Novo', 'tosador', '{1}'),
             (4, 'Outro', 'motorista', '{1}')) x(n, nome, f, d);
-- história: há 3 semanas. Mot fez segunda na Van 2 e terça na Van 1; Ban sempre na Van 1; Outro só fez terça na Van 2
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', s - 21 + d, case v when 1 then v1 else v2 end, pg_temp.p(n), f::funcao_prestador
from _d, (values (0, 2, 1, 'motorista'), (1, 1, 1, 'motorista'), (0, 1, 2, 'banhista'), (1, 2, 4, 'motorista')) x(d, v, n, f);

create function pg_temp.quem(d int, v uuid) returns text language sql as $$
  select string_agg(p.nome, ' + ' order by p.nome) from public.escala e join public.prestador p on p.id = e.prestador_id
  where e.data = (select s + d from _d) and (v is null or e.van_id = v) $$;

-- esta semana já foi puxada: o resultado não depende do dia da semana em que o teste roda
update prestador set escala_puxada_ate = (select s - 1 from _d) where id in (select pg_temp.p(n) from generate_series(1, 4) n);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$ select puxar_escala() $$, '42501', null, 'a van não puxa');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- terça que vem é feriado nacional; quarta alguém não vem
insert into feriado (data, nome, abrangencia) select s + 1, 'Feriado', 'nacional' from _d;
insert into disponibilidade (prestador_id, data, vem) select pg_temp.p(2), s + 2, false from _d;
select cmp_ok(puxar_escala(), '>=', 3, 'abriu a tela: puxa');
select is((select pg_temp.quem(0, v2) from _d), 'Mot', 'na van do mesmo dia da semana; o lugar já tomado não é trocado');
select is((select pg_temp.quem(0, v1) from _d), 'Ban', 'cada um na sua van; quem nunca trabalhou fica para o Carlos escolher');
select is((select count(*)::int from escala, _d where data = s + 1), 0, 'feriado: ninguém entra sozinho');
select is((select pg_temp.quem(2, v2) from _d), 'Mot', 'sem história no dia, vale a última van (a de segunda); quem não vem fica fora');

-- o Carlos tira: não volta sozinho
select salvar_escala(s, v1, 'banho', null) from _d;
select is(puxar_escala(), 0, 'segunda vez não puxa de novo');
select is((select pg_temp.quem(0, v1) from _d), null, 'quem ele tirou não volta');

-- desmarcar e marcar o dia de costume
update prestador set dias_costume = '{1,2}' where id = pg_temp.p(1);
select is((select pg_temp.quem(2, null) from _d), null, 'desmarcou o dia: sai o que entrou sozinho');
select is((select pg_temp.quem(0, v2) from _d), 'Mot', 'os outros dias ficam');
update prestador set dias_costume = '{1,2,3}' where id = pg_temp.p(1);
select is((select pg_temp.quem(2, null) from _d), 'Mot', 'marcou: entra na hora');

-- feriado não mexe em quem já está; sem expediente tira; desfeito, os de costume voltam
insert into feriado (data, nome, abrangencia) select s, 'Estadual', 'estadual' from _d;
select is((select pg_temp.quem(0, v2) from _d), 'Mot', 'feriado deixa como está');
delete from feriado where nome = 'Estadual';
insert into feriado (data, nome, abrangencia) select s, 'Recesso', 'empresa' from _d;
select is((select count(*)::int from escala, _d where data = s), 0, 'sem expediente: todos saem');
select is((select pg_temp.quem(2, null) from _d), 'Mot', 'e só daquele dia');
delete from feriado where nome = 'Recesso';
select is((select pg_temp.quem(0, v2) from _d), 'Mot', 'desfez: os de costume voltam');

-- feriado nacional (terça que vem): o Carlos diz se trabalha
update feriado set trabalha = true where nome = 'Feriado';
select is((select pg_temp.quem(1, v1) from _d), 'Ban + Mot', 'vai trabalhar: os de costume entram');
select salvar_escala(s + 1, v1, 'motorista', null) from _d;
update feriado set nome = 'Feriadão' where nome = 'Feriado';
select is((select pg_temp.quem(1, v1) from _d), 'Ban', 'mudar só o nome não puxa de novo');
update feriado set trabalha = false where nome = 'Feriadão';
select is((select count(*)::int from escala, _d where data = s + 1), 0, 'não vai trabalhar: ninguém na escala');
select throws_like($$ insert into atendimento (data, van_id, cliente_id, ordem) select s + 1, v1, (select id from cliente limit 1), 1 from _d $$,
                   '%não trabalha em%', 'e a Agenda não aceita marcar');
insert into feriado (data, nome, abrangencia) select s + 7, 'Outro', 'nacional' from _d;
select copiar_escala_semana(s + 7) from _d;
select is((select count(*)::int from escala, _d where data = s + 7), 0, 'copiar pula feriado sem resposta');
update feriado set trabalha = true where nome = 'Outro';
select copiar_escala_semana(s + 7) from _d;
select is((select pg_temp.quem(7, v2) from _d), 'Mot', 'e copia quando vai trabalhar');
update feriado set trabalha = false where nome = 'Outro';
select is((select count(*)::int from escala, _d where data = s + 7), 0, 'mudou de ideia: todos saem');
update empresa set dias_trabalho = '{1,2,4,5,6}';
select is((select count(*)::int from escala, _d where data = s + 2), 0, 'dia da semana sem trabalho também tira');
reset role;

select * from finish();
rollback;
