-- U57/U59 · Reajuste dos preços próprios com vigências: prévia, desmarcado não muda, dois reajustes seguidos,
-- mesma data substitui, atendimento aberto antes usa o valor da sua data, finalizado não muda, van fora
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);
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
  (select id from servico where nome = 'Banho') as banho,
  priv.hoje() + 10 as inicio;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep) select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'Cliente ' || n, '09010000'
from _v, generate_series(1, 2) n;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 2) n;
insert into preco_cliente (id, empresa_id, cliente_id, pet_id, servico_id, valor)
select ('9c000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid,
       ('be000000-0000-0000-0000-00000000000' || n)::uuid, banho, 70
from _v, generate_series(1, 2) n;

-- atendimento finalizado no futuro (depois da data) com o valor já gravado
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, inicio + 1, van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000001', emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho, true from _v;
select priv.gravar_valores('a1000000-0000-0000-0000-000000000001');
-- atendimento aberto ontem (antes de qualquer reajuste)
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000002', emp, priv.hoje() - 1, van1, 'c1000000-0000-0000-0000-000000000001' from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is(
  (select array_agg(atual::text || '>' || novo::text) from reajustar_precos_proprios((select inicio from _v), 7.5,
     array['c1000000-0000-0000-0000-000000000001'::uuid])),
  array['70.00>75.25'], 'prévia: só o cliente marcado, arredondado em centavos');
select is((select count(*)::int from preco_cliente_vigencia), 0, 'prévia não grava');

select lives_ok($$select * from reajustar_precos_proprios((select inicio from _v), 7.5,
                    array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$, 'confirma o reajuste');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), (select inicio - 1 from _v)), 70.00::numeric,
          'antes da data: valor inicial');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), (select inicio from _v)), 75.25::numeric,
          'a partir da data: valor novo');
select is(preco_vigente('be000000-0000-0000-0000-000000000002', (select banho from _v), (select inicio from _v)), 70.00::numeric,
          'cliente desmarcado não muda');

-- segundo reajuste em outra data: sem recusa, parte do valor que vale antes dela
select is((select novo from reajustar_precos_proprios((select inicio + 20 from _v), 10,
             array['c1000000-0000-0000-0000-000000000001'::uuid], true)), 82.78::numeric,
          'segundo reajuste em data diferente: 75,25 + 10%');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), (select inicio + 19 from _v)), 75.25::numeric,
          'entre as duas datas: o do primeiro reajuste');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), (select inicio + 20 from _v)), 82.78::numeric,
          'depois da segunda data: o do segundo reajuste');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), priv.hoje() - 1), 70.00::numeric,
          'atendimento aberto antes do primeiro reajuste: valor da sua data');

-- mesma data: substitui (refaz a partir do valor de antes dela)
select lives_ok($$select * from reajustar_precos_proprios((select inicio from _v), 10,
                   array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$, 'mesma data: refaz');
select is((select string_agg(valor::text, ',' order by vigencia_inicio) from preco_cliente_vigencia
            where preco_cliente_id = '9c000000-0000-0000-0000-000000000001'), '77.00,82.78',
          'mesma data substitui (70 + 10%); a outra data fica');

select is((select valor from valores_atendimentos(array['a1000000-0000-0000-0000-000000000001'::uuid])), 70.00::numeric,
          'finalizado não muda (valor gravado)');

select throws_ok($$select * from reajustar_precos_proprios(priv.hoje(), 5, array['c1000000-0000-0000-0000-000000000001'::uuid])$$,
                 '22023', null, 'data de início hoje ou no passado: recusa');
select throws_ok($$select * from reajustar_precos_proprios(priv.hoje() + 3, null, array['c1000000-0000-0000-0000-000000000002'::uuid])$$,
                 '22023', null, 'percentual vazio: recusa');

-- outro serviço do mesmo pet (130002: todo preço próprio é de um pet)
insert into preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
select emp, 'c1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000002',
       (select id from servico where nome like 'Tosa%' order by nome limit 1), 50 from _v;
select is((select array_agg(coalesce(pet, '-') || ':' || novo order by novo)
             from reajustar_precos_proprios((select inicio from _v), 10, array['c1000000-0000-0000-0000-000000000002'::uuid])),
          array['Pet 2:55.00', 'Pet 2:77.00'], 'prévia inclui os preços de cada serviço do pet');

-- equipe da van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from preco_cliente_vigencia), 0, 'van não lê as vigências do preço próprio');
select throws_ok($$select * from reajustar_precos_proprios(priv.hoje() + 3, 5, array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$,
                 '42501', null, 'van não reajusta');

select * from finish();
rollback;
