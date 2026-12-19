-- Dias sem trabalho (dias da semana da empresa e folga "Sem expediente"), sem aviso de comissão e pendências
-- do Painel (Thábata 19/12/2026)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1;
grant select on _v to authenticated;

-- 2027 para não cruzar com feriados do seed: 04/01/2027 é segunda, 09/01 sábado, 10/01 domingo
insert into feriado (empresa_id, data, nome, abrangencia, meio_expediente)
select emp, '2027-01-05'::date, 'Folga da equipe', 'empresa'::abrangencia, false from _v union all
select emp, '2027-01-06', 'Meio dia', 'empresa', true from _v;
insert into cliente (id, empresa_id, nome, cep) select 'c1780000-0000-0000-0000-000000000001', emp, 'Cliente 178', '09010000' from _v;

-- ================================================================ motivo
select is(priv.dia_sem_trabalho((select emp from _v), '2027-01-10'), 'domingo', 'domingo fora dos dias de trabalho');
select is(priv.dia_sem_trabalho((select emp from _v), '2027-01-05'), 'Folga da equipe', 'folga da empresa sem expediente');
select is(priv.dia_sem_trabalho((select emp from _v), '2027-01-06'), null, 'meio expediente trabalha');
select is(priv.dia_sem_trabalho((select emp from _v), '2027-01-04'), null, 'segunda trabalha');

-- sábado desmarcado em Empresa › Dias de trabalho: sem meta (fração 0) e sem agenda
update empresa set dias_trabalho = '{1,2,3,4,5}' where id = (select emp from _v);
select is(priv.fracao_util((select emp from _v), '2027-01-09'), 0::numeric, 'sábado desmarcado: dia sem meta');
select is(priv.fracao_util((select emp from _v), '2027-01-04'), 1::numeric, 'segunda: dia inteiro');
select is(priv.fracao_util((select emp from _v), '2027-01-06'), 0.5::numeric, 'meio expediente: meio dia');

-- ================================================================ agenda
select throws_ok($$insert into atendimento (empresa_id, data, van_id, cliente_id)
                   select emp, '2027-01-09', van1, 'c1780000-0000-0000-0000-000000000001' from _v$$,
                 '22023', 'A empresa não trabalha em 09/01 (sábado). Escolha outro dia.', 'não marca em dia sem trabalho');
select throws_ok($$insert into atendimento (empresa_id, data, van_id, cliente_id)
                   select emp, '2027-01-05', van1, 'c1780000-0000-0000-0000-000000000001' from _v$$,
                 '22023', 'A empresa não trabalha em 05/01 (Folga da equipe). Escolha outro dia.', 'nem na folga da empresa');
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1780000-0000-0000-0000-000000000001', emp, '2027-01-04', van1, 'c1780000-0000-0000-0000-000000000001' from _v;
select throws_ok($$update atendimento set data = '2027-01-10' where id = 'a1780000-0000-0000-0000-000000000001'$$,
                 '22023', null, 'não muda para dia sem trabalho');
-- a agenda fixa projeta (o Carlos vê e muda de dia)
insert into atendimento (id, empresa_id, data, data_projetada, van_id, cliente_id, origem)
select 'a1780000-0000-0000-0000-000000000002', emp, '2027-01-05', '2027-01-05', van1, 'c1780000-0000-0000-0000-000000000001', 'projetado' from _v;
select lives_ok($$update atendimento set data = '2027-01-07' where id = 'a1780000-0000-0000-0000-000000000002'$$,
                'tira do dia sem trabalho');

-- ================================================================ avisos de comissão
insert into aviso (empresa_id, tipo, texto) select emp, 'comissao_sem_liberacao', 'x' from _v;
insert into aviso (empresa_id, tipo, texto) select emp, 'comissoes_refeitas', 'x' from _v;
select is((select count(*)::int from aviso where tipo in ('comissao_sem_liberacao', 'comissoes_refeitas')), 0,
          'aviso de comissão não é mais criado');

-- ================================================================ pendências do Painel
insert into atendimento (empresa_id, data, data_projetada, van_id, cliente_id, origem)
select emp, '2027-01-09', '2027-01-09', van1, 'c1780000-0000-0000-0000-000000000001', 'projetado' from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((pendencias_painel('2027-01-08') -> 'dias_passados' -> 0 ->> 'data'), '2027-01-04',
          'dia que passou sem finalizar');
select is((pendencias_painel('2027-01-08') -> 'dias_sem_trabalho'),
          '[{"data": "2027-01-09", "motivo": "sábado", "atendimentos": 1}]'::jsonb,
          'atendimento marcado em dia sem trabalho');

select * from finish();
rollback;
