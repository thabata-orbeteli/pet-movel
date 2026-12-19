-- U13 · "Pedir zona azul": van só da própria van e do dia, 30 min sem duplicar, reenvio idempotente, anon não executa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

insert into condominio (id, empresa_id, nome, rua, numero, bairro, cep) values
  ('c0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cond. Azul', 'Rua das Flores', '100', 'Centro', '09010000');
insert into cliente (id, empresa_id, nome, condominio_id, torre, apto, rua, numero, bairro, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', 'c0000000-0000-0000-0000-000000000001', '1', '12', null, null, null, null),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Bia', null, null, null, 'Rua Sete', '7', 'Jardim', '09010000');
-- 1: Van 1 hoje (condomínio) · 2: Van 1 hoje (casa) · 3: Van 2 hoje · 4: Van 1 ontem · 5: Van 1 hoje cancelado
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001'::uuid,
       priv.hoje() - d, (select id from van where nome = v), ('c1000000-0000-0000-0000-00000000000' || c)::uuid, n,
       s::situacao_atendimento
from (values (1, 0, 'Van 1', 1, 'agendado'), (2, 0, 'Van 1', 2, 'agendado'), (3, 0, 'Van 2', 2, 'agendado'),
             (4, 1, 'Van 1', 2, 'agendado'), (5, 0, 'Van 1', 1, 'cancelado')) x(n, d, v, c, s);

create function pg_temp.p(n int) returns uuid language sql as
  $$ select ('2a000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.at(n int) returns uuid language sql as
  $$ select ('a1000000-0000-0000-0000-00000000000' || n)::uuid $$;

-- ================================================================ anon
set local role anon;
select throws_ok($$ select pedir_zona_azul('2a000000-0000-0000-0000-000000000099', 'a1000000-0000-0000-0000-000000000001', now()) $$, '42501', null, 'anon não executa');
reset role;

-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(pedir_zona_azul(pg_temp.p(1), pg_temp.at(1), now() - interval '1 minute'), 'aplicado', 'pedido aplicado');
select is(pedir_zona_azul(pg_temp.p(1), pg_temp.at(1), now() - interval '1 minute'), 'repetido', 'reenvio do mesmo id é repetido');
select is(pedir_zona_azul(pg_temp.p(2), pg_temp.at(1), now()), 'repetido', 'outro pedido do mesmo atendimento em 30 min é repetido');
select is(pedir_zona_azul(pg_temp.p(3), pg_temp.at(2), now()), 'aplicado', 'outro atendimento da van: aplicado');
select throws_ok($$ select pedir_zona_azul(pg_temp.p(4), pg_temp.at(3), now()) $$, '22023', 'Atendimento não encontrado',
                 'não pede para atendimento de outra van');
select throws_ok($$ select pedir_zona_azul(pg_temp.p(5), pg_temp.at(4), now()) $$, '22023', null,
                 'não pede para atendimento de outro dia');
select throws_ok($$ select pedir_zona_azul(pg_temp.p(6), pg_temp.at(5), now()) $$, '22023', 'Atendimento cancelado',
                 'não pede para atendimento cancelado');
select throws_ok($$ select pedir_zona_azul(pg_temp.p(3), pg_temp.at(1), now()) $$, '22023', 'Atendimento não encontrado',
                 'id de outro pedido para atendimento diferente é recusado');
select is((select count(*)::int from aviso), 0, 'van não lê avisos');
reset role;

select is((select count(*)::int from aviso where tipo = 'zona_azul'), 2, 'só dois avisos (reenvio e repetido não criam)');
select alike((select texto from aviso where id = pg_temp.p(1)),
            'Van 1 pede zona azul · Cond. Azul · Ana · Rua das Flores, 100 · Centro · __:__', 'texto do aviso (condomínio)');
select alike((select texto from aviso where id = pg_temp.p(3)),
            'Van 1 pede zona azul · Bia · Rua Sete, 7 · Jardim · __:__', 'texto do aviso (casa)');
select ok((select resolvido_em is null and atendimento_id = pg_temp.at(1) and data = priv.hoje() from aviso where id = pg_temp.p(1)),
          'aviso aberto, ligado ao atendimento e ao dia');

-- passados 30 minutos, pode pedir de novo
update aviso set created_at = now() - interval '31 minutes' where id = pg_temp.p(1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(pedir_zona_azul(pg_temp.p(7), pg_temp.at(1), now()), 'aplicado', 'depois de 30 min, novo pedido');

-- ================================================================ Carlos marca como visto
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select lives_ok($$ select resolver_aviso(pg_temp.p(7)) $$, 'Carlos marca como visto');
select throws_ok($$ select pedir_zona_azul(pg_temp.p(8), pg_temp.at(1), now()) $$, '42501', null, 'sem van (admin) não pede');
reset role;

select * from finish();
rollback;
