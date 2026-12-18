-- Diária prevista (Thábata 18/12/2026): a diária entra em todo dia em que a pessoa está na escala da semana,
-- mesmo que o dia ainda não tenha chegado e sem atendimento; sair da escala tira a diária.
-- Quem recebe por hora não ganha nada antes do ponto.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

-- semana que vem inteira no futuro: segunda e sábado
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  priv.semana_de(priv.hoje() + 7) as seg,
  priv.semana_de(priv.hoje() + 7) + 5 as sab;
grant select on _v to authenticated;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001'::uuid, emp, 'Aaa Banhista', 'banhista'::funcao_prestador, 'diaria'::forma_pagamento from _v union all
select 'f1000000-0000-0000-0000-000000000002', emp, 'Aab Horista', 'motorista', 'hora' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000001'::uuid, 150, '2026-01-01'::date from _v union all
select emp, 'f1000000-0000-0000-0000-000000000002', 20, '2026-01-01' from _v;

insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, d, van1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador from _v, unnest(array[seg, sab]) d union all
select emp, sab, van1, 'f1000000-0000-0000-0000-000000000002', 'motorista' from _v;

create function pg_temp.pessoa(r jsonb, p_nome text) returns jsonb language sql as
  $$ select x from jsonb_array_elements(r -> 'pessoas') x where x ->> 'nome' = p_nome $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((select (pg_temp.pessoa(resumo_semana(seg), 'Aaa Banhista') ->> 'diarias')::int from _v), 2,
  'dias escalados que ainda não chegaram já contam, sem atendimento');
select is((select (pg_temp.pessoa(resumo_semana(seg), 'Aaa Banhista') ->> 'total')::numeric from _v), 300::numeric,
  'total previsto da semana');
select is((select (x ->> 'diaria')::numeric from _v, jsonb_array_elements(pg_temp.pessoa(resumo_semana(seg), 'Aaa Banhista') -> 'dias') x
           where (x ->> 'data')::date = _v.sab), 150::numeric, 'o sábado aparece no dia a dia com a diária');
select is((select coalesce((pg_temp.pessoa(resumo_semana(seg), 'Aab Horista') ->> 'total')::numeric, 0) from _v), 0::numeric,
  'quem recebe por hora não ganha antes do ponto');
select ok((select not coalesce((pg_temp.pessoa(resumo_semana(seg), 'Aab Horista') ->> 'ponto_pendente')::boolean, false) from _v),
  'dia futuro do horista não fica pendente');

reset role;
delete from escala where data = (select sab from _v) and prestador_id = 'f1000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((select (pg_temp.pessoa(resumo_semana(seg), 'Aaa Banhista') ->> 'total')::numeric from _v), 150::numeric,
  'saiu da escala: a diária some');

select * from finish();
rollback;
