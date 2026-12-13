-- U57 · Reajuste dos preços próprios: valor novo com data, prévia, desmarcado não muda, finalizado não muda, van fora
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);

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
select ('9c000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, null, banho, 70
from _v, generate_series(1, 2) n;

-- atendimento finalizado no futuro (depois da data) com o valor já gravado
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, inicio + 1, van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000001', emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho, true from _v;
select priv.gravar_valores('a1000000-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is(
  (select array_agg(atual::text || '>' || novo::text) from reajustar_precos_proprios((select inicio from _v), 7.5,
     array['c1000000-0000-0000-0000-000000000001'::uuid])),
  array['70.00>75.25'], 'prévia: só o cliente marcado, arredondado em centavos');
select is((select count(*)::int from preco_cliente where valor_novo is not null), 0, 'prévia não grava');

select lives_ok($$select * from reajustar_precos_proprios((select inicio from _v), 7.5,
                    array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$, 'confirma o reajuste');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), (select inicio - 1 from _v)), 70.00::numeric,
          'antes da data: valor atual');
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), (select inicio from _v)), 75.25::numeric,
          'a partir da data: valor novo');
select is(preco_vigente('be000000-0000-0000-0000-000000000002', (select banho from _v), (select inicio from _v)), 70.00::numeric,
          'cliente desmarcado não muda');
select is((select valor from valores_atendimentos(array['a1000000-0000-0000-0000-000000000001'::uuid])), 70.00::numeric,
          'finalizado não muda (valor gravado)');

select throws_ok($$select * from reajustar_precos_proprios((select inicio + 5 from _v), 5,
                   array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$,
                 '22023', null, 'outro reajuste para data diferente com um já marcado: recusa');
select lives_ok($$select * from reajustar_precos_proprios((select inicio from _v), 10,
                   array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$, 'mesma data: refaz a partir do valor atual');
select is((select valor_novo from preco_cliente where id = '9c000000-0000-0000-0000-000000000001'), 77.00::numeric, 'refeito: 70 + 10%');

-- editar o valor atual antes da data mantém o valor novo
update preco_cliente set valor = 72 where id = '9c000000-0000-0000-0000-000000000001';
select is((select valor || '/' || valor_novo from preco_cliente where id = '9c000000-0000-0000-0000-000000000001'), '72.00/77.00',
          'editar o atual antes da data não mexe no valor novo');

select throws_ok($$select * from reajustar_precos_proprios(priv.hoje(), 5, array['c1000000-0000-0000-0000-000000000001'::uuid])$$,
                 '22023', null, 'data de início hoje ou no passado: recusa');
select throws_ok($$select * from reajustar_precos_proprios(priv.hoje() + 3, null, array['c1000000-0000-0000-0000-000000000002'::uuid])$$,
                 '22023', null, 'percentual vazio: recusa');

-- a data chega: o valor antigo continua para o que é antes dela; com atendimento aberto antes, não reajusta de novo
reset role;
update preco_cliente set valor_novo_desde = priv.hoje() where id = '9c000000-0000-0000-0000-000000000001';
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000002', emp, priv.hoje() - 2, van1, 'c1000000-0000-0000-0000-000000000001' from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(preco_vigente('be000000-0000-0000-0000-000000000001', (select banho from _v), priv.hoje() - 2), 72.00::numeric,
          'depois da data, atendimento de antes dela segue com o valor antigo');
select throws_ok($$select * from reajustar_precos_proprios((select inicio from _v), 5, array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$,
                 '22023', null, 'reajuste seguinte com atendimento aberto antes do anterior: recusa');
update atendimento set situacao = 'cancelado' where id = 'a1000000-0000-0000-0000-000000000002';
select is((select novo from reajustar_precos_proprios((select inicio from _v), 10, array['c1000000-0000-0000-0000-000000000001'::uuid], true)),
          84.70::numeric, 'sem atendimento aberto: o novo em vigor (77) vira base do próximo');

-- preço do pet
insert into preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
select emp, 'c1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000002', banho, 50 from _v;
select is((select array_agg(coalesce(pet, '-') || ':' || novo order by pet nulls first)
             from reajustar_precos_proprios((select inicio from _v), 10, array['c1000000-0000-0000-0000-000000000002'::uuid])),
          array['-:77.00', 'Pet 2:55.00'], 'prévia inclui o preço do pet');

-- equipe da van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from preco_cliente), 0, 'van não lê preço próprio');
select throws_ok($$select * from reajustar_precos_proprios(priv.hoje() + 3, 5, array['c1000000-0000-0000-0000-000000000001'::uuid], true)$$,
                 '42501', null, 'van não reajusta');

select * from finish();
rollback;
