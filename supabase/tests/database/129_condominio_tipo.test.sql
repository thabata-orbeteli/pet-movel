-- U54 · Condomínio de prédios ou de casas: tipo, padrão "predios" e parada por cliente no de casas
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

select is((select count(*)::int from condominio where tipo <> 'predios'), 0, 'condomínios existentes ficam como prédios');

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Prédios', '09010000');
insert into condominio (id, nome, cep, tipo) values ('c0000000-0000-0000-0000-000000000002', 'Casas', '09010000', 'casas');
select is((select tipo from condominio where id = 'c0000000-0000-0000-0000-000000000001'), 'predios', 'tipo padrão é predios');
select throws_ok($$insert into condominio (nome, cep, tipo) values ('X', '09010000', 'chacaras')$$,
                 '23514', null, 'tipo fora da lista é recusado');

insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-00000000000a', 'A', 'c0000000-0000-0000-0000-000000000001', '1', '1'),
  ('c1000000-0000-0000-0000-00000000000b', 'B', 'c0000000-0000-0000-0000-000000000001', '1', '2'),
  ('c1000000-0000-0000-0000-00000000000c', 'C', 'c0000000-0000-0000-0000-000000000002', 'C', '228'),
  ('c1000000-0000-0000-0000-00000000000d', 'D', 'c0000000-0000-0000-0000-000000000002', 'L', '622');
insert into atendimento (id, data, van_id, cliente_id, ordem)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, priv.hoje(),
       (select id from van where nome = 'Van 1'), ('c1000000-0000-0000-0000-00000000000' || c)::uuid, n
from (values (1, 'a'), (2, 'b'), (3, 'c'), (4, 'd')) x(n, c);

select is(
  (select array_agg(c.nome || '=' || p.parada order by a.ordem)
     from priv.paradas(priv.hoje(), (select id from van where nome = 'Van 1')) p
     join atendimento a on a.id = p.atendimento_id join cliente c on c.id = a.cliente_id)::text,
  '{A=1,B=1,C=2,D=3}',
  'prédios seguidos são uma parada; no condomínio de casas cada cliente é uma parada');

reset role;
update atendimento set situacao = 'finalizado', hora_finalizado = now() where id::text like 'a1000000-0000-0000-0000-00000000000%';
select is(
  (select visitas from priv.visitas_van('00000000-0000-0000-0000-000000000001', priv.hoje())
    where van_id = (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001')),
  3, 'visitas do mês: condomínio de casas conta uma visita por cliente');

update condominio set tipo = 'predios' where id = 'c0000000-0000-0000-0000-000000000002';
select is(
  (select visitas from priv.visitas_van('00000000-0000-0000-0000-000000000001', priv.hoje())
    where van_id = (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001')),
  2, 'o mesmo condomínio como prédios junta os dois clientes numa visita');

select * from finish();
rollback;
