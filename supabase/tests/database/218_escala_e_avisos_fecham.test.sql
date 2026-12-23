-- U123: desativar tira da escala futura; "sem preço" e "escala diferente" fecham sozinhos
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select ('a0000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', l, l, p::perfil,
       case when p = 'van' then (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') end
from (values (1, 'admin', 'admin'), (2, 'VAN 01', 'van')) x(n, l, p);

create temp table _d as
select priv.hoje() as h, '00000000-0000-0000-0000-000000000001'::uuid as emp,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as v1;
grant select on _d to authenticated;
delete from escala where data >= priv.hoje() - 1;

create function pg_temp.p(n int) returns uuid language sql as $$ select ('b2180000-0000-0000-0000-00000000000' || n)::uuid $$;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select pg_temp.p(n), emp, nome, f::funcao_prestador, 'diaria'
from _d, (values (1, 'Mot A', 'motorista'), (2, 'Banho A', 'banhista'), (3, 'Banho B', 'banhista')) x(n, nome, f);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, h + d, v1, pg_temp.p(1), 'motorista'::funcao_prestador from _d, generate_series(-1, 2) d
union all select emp, h, v1, pg_temp.p(2), 'banhista' from _d;

-- ================================================================ escala diferente
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(confirmar_escala((select h from _d), false, array[pg_temp.p(1), pg_temp.p(3)]), 'aviso', 'a van diz que é outra pessoa');
reset role;
create function pg_temp.abertos(t text) returns int language sql as
  $$ select count(*)::int from public.aviso where tipo = t and resolvido_em is null $$;
select is(pg_temp.abertos('escala_diferente'), 1, 'aviso aberto');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_escala(h + 1, v1, 'banho', pg_temp.p(3)) from _d;
reset role;
select is(pg_temp.abertos('escala_diferente'), 1, 'mudar outro dia não fecha o aviso');
set local role authenticated;
select salvar_escala(h, v1, 'banho', pg_temp.p(3)) from _d;
reset role;
select is(pg_temp.abertos('escala_diferente'), 0, 'escala corrigida: o aviso fecha sozinho');
select is((select count(*)::int from aviso where tipo = 'escala_diferente' and resolvido_por is null), 1, 'fechado pelo sistema, sem nome de ninguém');

-- voltou ao errado: a van responde de novo e o aviso reaparece
set local role authenticated;
select salvar_escala(h, v1, 'banho', pg_temp.p(2)) from _d;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select confirmar_escala((select h from _d), false, array[pg_temp.p(1), pg_temp.p(3)]);
select confirmar_escala((select h from _d), false, array[pg_temp.p(1), pg_temp.p(3)]);
reset role;
select is(pg_temp.abertos('escala_diferente'), 1, 'a mesma diferença volta a avisar, uma vez só');

-- ================================================================ desativar
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update prestador set nome = 'Mot A2' where id = pg_temp.p(1);
select is((select count(*)::int from escala where prestador_id = pg_temp.p(1)), 4, 'mudar o nome não mexe na escala');
update prestador set ativo = false where id = pg_temp.p(1);
select is((select array_agg(data - h order by data) from escala, _d where prestador_id = pg_temp.p(1)), array[-1, 0],
          'desativado: ontem e hoje ficam, de amanhã em diante sai');
select is((select count(*)::int from escala, _d where data = h + 1 and prestador_id = pg_temp.p(3)), 1, 'o colega continua na escala');
reset role;

-- ================================================================ sem preço
insert into cliente (id, empresa_id, nome, cep) select 'c2180000-0000-0000-0000-000000000001', emp, 'Cliente Teste', '01001000' from _d;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'd2180000-0000-0000-0000-000000000001', emp, 'c2180000-0000-0000-0000-000000000001', 'Rex', (select id from especie where empresa_id = emp order by nome limit 1), 'M' from _d;
insert into servico (id, empresa_id, nome) select ('52180000-0000-0000-0000-00000000000' || n)::uuid, emp, 'Teste ' || n from _d, generate_series(1, 2) n;
insert into atendimento (id, empresa_id, cliente_id, van_id, data, situacao, hora_finalizado, conflito_conferir)
select 'a2180000-0000-0000-0000-000000000001', emp, 'c2180000-0000-0000-0000-000000000001', v1, h, 'finalizado', now(), true from _d;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('12180000-0000-0000-0000-00000000000' || n)::uuid, emp, 'a2180000-0000-0000-0000-000000000001', 'd2180000-0000-0000-0000-000000000001',
       ('52180000-0000-0000-0000-00000000000' || n)::uuid, true from _d, generate_series(1, 2) n;
select priv.gravar_valores('a2180000-0000-0000-0000-000000000001');
select is(pg_temp.abertos('sem_preco'), 1, 'dois serviços sem preço: um aviso');

set local role authenticated;
select ajustar_valor_item('12180000-0000-0000-0000-000000000001', 50, 'combinado');
reset role;
select is(pg_temp.abertos('sem_preco'), 1, 'falta um serviço: o aviso continua');
set local role authenticated;
select ajustar_valor_item('12180000-0000-0000-0000-000000000002', 0, 'cortesia');
reset role;
select is(pg_temp.abertos('sem_preco'), 0, 'todos com valor (zero conta): o aviso fecha');
select ok((select not conflito_conferir from atendimento where id = 'a2180000-0000-0000-0000-000000000001'), 'e o cartão para de pedir para conferir');

select * from finish();
rollback;
