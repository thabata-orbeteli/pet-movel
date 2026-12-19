-- T42 · valores_atendimentos: previsto antes de finalizar, gravado depois, ajustado e sem preço
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);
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

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra,
  (select id from servico where nome = 'Trimming') as trim;
grant select on _v to authenticated;

insert into tabela_preco (id, empresa_id, nome, vigencia_inicio)
select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela 2026', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001', s, cao, 'P', v from _v,
  (values ((select banho from _v), 50), ((select hidra from _v), 20)) x(s, v);
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Tom', cao, 'P' from _v;

-- F (finalizado): banho 50, trimming sem preço, hidratação desmarcada
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-12-02', van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, 'a1000000-0000-0000-0000-000000000001',
       'be000000-0000-0000-0000-000000000001', s, f
from _v, (values ('11', (select banho from _v), true), ('12', (select trim from _v), true),
                 ('13', (select hidra from _v), false)) x(i, s, f);
select priv.gravar_valores('a1000000-0000-0000-0000-000000000001');
-- P (agendado): banho e hidratação pelo preço vigente
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000002', emp, '2026-12-10', van1, 'c1000000-0000-0000-0000-000000000001' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, 'a1000000-0000-0000-0000-000000000002',
       'be000000-0000-0000-0000-000000000001', s
from _v, (values ('21', (select banho from _v)), ('22', (select hidra from _v))) x(i, s);
-- C (cancelado)
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao)
select 'a1000000-0000-0000-0000-000000000003', emp, '2026-12-10', van1, 'c1000000-0000-0000-0000-000000000001', 'cancelado' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'a1000000-0000-0000-0000-000000000003', 'be000000-0000-0000-0000-000000000001', banho from _v;

create function pg_temp.ids() returns uuid[] language sql as $$
  select array['a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002',
               'a1000000-0000-0000-0000-000000000003']::uuid[] $$;

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select * from valores_atendimentos(pg_temp.ids())$$, '42501', null, 'van não lê valores dos atendimentos');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select array_agg(valor order by atendimento_item_id) from valores_atendimentos(pg_temp.ids())
           where atendimento_id = 'a1000000-0000-0000-0000-000000000002'), array[50, 20]::numeric[],
          'agendado: previsto pelo preço vigente');
select ok((select bool_and(not gravado) from valores_atendimentos(pg_temp.ids())
           where atendimento_id = 'a1000000-0000-0000-0000-000000000002'), 'agendado: não gravado');
select is((select count(*)::int from valores_atendimentos(pg_temp.ids())
           where atendimento_id = 'a1000000-0000-0000-0000-000000000003'), 0, 'cancelado fica fora');
select is((select count(*)::int from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000013'), 0, 'serviço desmarcado fica fora');
select is((select valor from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000011'), 50::numeric, 'finalizado: valor gravado');
select ok((select gravado and valor is null from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000012'), 'sem preço: gravado e vazio');

-- reajuste depois de finalizar não muda o gravado; muda o previsto
update preco_servico set valor = 70 where servico_id = (select banho from _v);
select is((select valor from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000011'), 50::numeric, 'reajuste não muda o gravado');
select is((select valor from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000021'), 70::numeric, 'reajuste muda o previsto');

-- ajuste e preenchimento do sem preço
select ajustar_valor_item('17000000-0000-0000-0000-000000000011', 45, 'desconto');
select ajustar_valor_item('17000000-0000-0000-0000-000000000012', 30, 'sem preço cadastrado');
select is((select row(valor, ajustado, motivo, valor_original)::text from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000011'), row(45.00, true, 'desconto', 50.00)::text,
          'ajustado: valor, marca, motivo e original');
select is((select row(valor, ajustado)::text from valores_atendimentos(pg_temp.ids())
           where atendimento_item_id = '17000000-0000-0000-0000-000000000012'), row(30.00, true)::text,
          'sem preço preenchido');
select ok((select bool_and(not ajustado and motivo is null) from valores_atendimentos(pg_temp.ids())
           where atendimento_id = 'a1000000-0000-0000-0000-000000000002'), 'previsto nunca vem ajustado');

select is((select count(*)::int from valores_atendimentos(array[gen_random_uuid()])), 0, 'id desconhecido: nada');
select throws_ok($$select * from valores_atendimentos(array(select gen_random_uuid() from generate_series(1, 501)))$$,
                 '22023', null, 'mais de 500 de uma vez recusa');

select * from finish();
rollback;
