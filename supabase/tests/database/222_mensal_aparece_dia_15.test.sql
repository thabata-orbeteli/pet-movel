-- Mensal sem dia fixo do mês que vem aparece em Pendências desde o dia 15 (Tata 23/12)
-- Vale em qualquer dia do mês; para ver os dois lados: RELOGIO='2026-12-14 10:00:00 -03' e '2026-12-15 10:00:00 -03'.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(5);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _d as
select date_trunc('month', priv.hoje())::date as mt, extract(day from priv.hoje()) >= 15 as abriu,
       (select id from van where nome = 'Van 1') as van1;
insert into cliente (id, nome, cep) values ('c9000000-0000-0000-0000-000000000001', 'Mensal Feito', '01001000');
insert into cliente_mensal (id, cliente_id, inicio)
select 'd9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000001', mt - 90 from _d;
insert into atendimento (data, van_id, cliente_id, situacao, hora_finalizado, origem)
select mt, van1, 'c9000000-0000-0000-0000-000000000001', 'finalizado', now(), 'encaixe' from _d;

select is((select count(*)::int from mensais_a_encaixar()), (select abriu::int from _d), 'banho neste mês: aparece só do dia 15 em diante');
select is((select bool_or(atrasado) from mensais_a_encaixar()), (select case when abriu then false end from _d), 'do mês que vem nunca é atrasado');
select is(mensal_vence('d9000000-0000-0000-0000-000000000001'), (select (mt + interval '1 month')::date from _d), 'a vez continua no dia 1º do mês que vem');

-- marcado no mês que vem: sai da lista (a vez vai para o outro mês, que ainda não abriu)
insert into atendimento (data, van_id, cliente_id, origem)
select (mt + interval '1 month')::date + 6, van1, 'c9000000-0000-0000-0000-000000000001', 'encaixe' from _d;
select is((select count(*)::int from mensais_a_encaixar()), 0, 'com banho marcado no mês que vem, sai da lista');
update atendimento set situacao = 'cancelado' where cliente_id = 'c9000000-0000-0000-0000-000000000001' and situacao <> 'finalizado';

-- pular o mês que vem
select pular_mes_mensal('d9000000-0000-0000-0000-000000000001') where (select abriu from _d);
select is((select count(*)::int from mensais_a_encaixar()), 0, 'pulado o mês que vem, não aparece');
select * from finish();
rollback;
