-- O mês termina quando não tem mais expediente nele (Tata 30/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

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
create temporary table _v as select '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as van1;
update empresa set dias_trabalho = '{1,2,3,4,5,6}';
delete from feriado where data between '2027-03-01' and '2027-04-30';

-- março/2027 termina numa quarta (31)
select is(priv.mes_terminou((select emp from _v), '2027-03-01', '2027-04-01'), true, 'dia 1º do mês seguinte: terminou');
select is(priv.mes_terminou((select emp from _v), '2027-03-01', '2027-03-30'), false, 'ainda tem expediente no dia 31');
insert into feriado (empresa_id, data, nome, abrangencia) select emp, '2027-03-31', 'Sem expediente', 'empresa' from _v;
select is(priv.mes_terminou((select emp from _v), '2027-03-01', '2027-03-30'), true, 'dia 31 marcado sem expediente: terminou no dia 30');
select is(priv.mes_terminou((select emp from _v), '2027-03-01', '2027-03-29'), false, 'no dia 29 ainda falta o dia 30');
select is(priv.mes_terminou((select emp from _v), '2027-04-01', '2027-03-30'), false, 'mês que não começou não terminou');

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, origem)
select 'a1000000-0000-0000-0000-000000000001', emp, '2027-03-30', van1, 'c1000000-0000-0000-0000-000000000001', 1, 'agendado', 'manual' from _v;
select is(priv.mes_terminou((select emp from _v), '2027-03-01', '2027-03-30'), false, 'alguém ainda agendado hoje: em andamento');
update atendimento set situacao = 'finalizado', hora_finalizado = '2027-03-30 17:00-03' where id = 'a1000000-0000-0000-0000-000000000001';
select is(priv.mes_terminou((select emp from _v), '2027-03-01', '2027-03-30'), true, 'todos finalizados: terminou');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(mes_terminou('2020-01-01'), true, 'o admin consulta');
select is((giro_empresa((now() at time zone 'America/Sao_Paulo')::date) ->> 'mes_terminou')::boolean,
          mes_terminou((now() at time zone 'America/Sao_Paulo')::date), 'o giro usa a mesma conta');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select mes_terminou('2027-03-01')$$, '42501', null, 'a van não consulta');

select * from finish();
rollback;
