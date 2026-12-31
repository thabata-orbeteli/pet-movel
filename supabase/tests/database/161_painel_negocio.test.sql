-- 130001 · Painel do negócio: hoje por situação, bairros mais atendidos e dias da semana; só o administrador.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id) values
  ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
insert into cliente (id, empresa_id, nome, cep, bairro) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000', 'Jardim'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Bia', '09010000', 'Centro'),
  ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Caio', '09010000', null);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select x.id::uuid, '00000000-0000-0000-0000-000000000001', x.c::uuid, x.n, e.id, 'P'
from especie e, (values ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Rex'),
                        ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'Mel')) x(id, c, n)
where e.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão';

create temporary table _v as select (select id from van where nome = 'Van 1') as van1,
  (select id from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome like 'Banho%' limit 1) as banho;

-- hoje: Ana (2 pets, finalizado), Bia (agendado), Caio (cancelado)
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
select x.id::uuid, '00000000-0000-0000-0000-000000000001', priv.hoje(), van1, x.c::uuid, x.o, x.s::situacao_atendimento,
       case when x.s = 'finalizado' then now() end
from _v, (values ('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 1, 'finalizado'),
                 ('d1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 2, 'agendado'),
                 ('d1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000003', 3, 'cancelado')) x(id, c, o, s);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select '00000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', p, banho
from _v, unnest(array['b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002']::uuid[]) p;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _p as select painel_negocio(priv.hoje()) as j;

select is((select (j->'hoje'->>'finalizados')::int from _p), 1, 'hoje: 1 finalizado');
select is((select (j->'hoje'->>'agendados')::int from _p), 1, 'hoje: 1 agendado');
select is((select (j->'hoje'->'vans'->0->>'total')::int from _p), 2, 'hoje por van sem os cancelados');
select is((select jsonb_path_query_array(j, '$.regioes[*].bairro')::text from _p), '["Jardim"]', 'bairros: só finalizado; agendado e cancelado ficam fora');
select is((select (j->'regioes' @> '[{"bairro":"Jardim","atendimentos":1,"pets":2}]') from _p), true,
  'bairro conta atendimentos e pets; cancelado fica fora');

-- Thábata 18/12: pet desmarcado na finalização (feito = false) não conta nos pets
reset role;
update atendimento_item set feito = (pet_id = 'b0000000-0000-0000-0000-000000000001')
where atendimento_id = 'd1000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select (painel_negocio(priv.hoje())->'regioes' @> '[{"bairro":"Jardim","atendimentos":1,"pets":1}]')), true,
  'pet não feito na finalização fica fora dos pets');

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select painel_negocio(priv.hoje())$$, '42501', null, 'van não lê o painel');
select is((select jsonb_path_query_array(j, '$.semana[*].atendimentos')::text from _p), '[1]', 'dia da semana conta só o finalizado');

select * from finish();
rollback;
