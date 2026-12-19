-- 20261216200900 · Juntar pets do mesmo cliente ("Pet 1" da importação → pet de verdade)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente X', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Rex', (select id from especie where nome = 'Cão'), 'P');
with a as (
  insert into atendimento (empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  values ('00000000-0000-0000-0000-000000000001', date_trunc('month', priv.hoje())::date, (select id from van where nome = 'Van 1'),
          'c1000000-0000-0000-0000-000000000001', 'finalizado', now())
  returning id
), i as (
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  select '00000000-0000-0000-0000-000000000001', a.id, 'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true from a
  returning id
)
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select '00000000-0000-0000-0000-000000000001', i.id, 100, 100 from i;

insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Shitzu', (select id from especie where nome = 'Cão'), 'P');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((previa_juntar_pets('be000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000001')->>'atendimentos')::int, 1, 'prévia conta o atendimento');
select throws_ok($$select juntar_pets('be000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001')$$, '22023', null, 'o mesmo pet não');
select lives_ok($$select juntar_pets('be000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000001')$$, 'junta Rex no Shitzu');
select is((select count(*)::int from atendimento_item where pet_id = 'be000000-0000-0000-0000-000000000002'), 1, 'atendimento passou');
select is((select count(*)::int from pet where id = 'be000000-0000-0000-0000-000000000001'), 0, 'pet que sai é apagado');
reset role;
select is((select count(*)::int from atendimento_item_valor v join atendimento_item i on i.id = v.atendimento_item_id
           where i.pet_id = 'be000000-0000-0000-0000-000000000002' and v.valor = 100), 1, 'valor continua');
select * from finish();
rollback;
