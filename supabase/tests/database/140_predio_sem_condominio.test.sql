-- U65 · Prédio sem condomínio: cadastrar_predio liga os clientes; predio_ignorado guarda o "Ignorar"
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
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into cliente (id, nome, cep, rua, numero, bairro, cidade) values
  ('c9000000-0000-0000-0000-000000000001', 'Ana',   '09750730', 'Rua das Flores', '100', 'Centro', 'São Bernardo do Campo'),
  ('c9000000-0000-0000-0000-000000000002', 'Bia',   '09750730', 'R. das Flores',  '100', 'Centro', 'São Bernardo do Campo'),
  ('c9000000-0000-0000-0000-000000000003', 'Caio',  '09750730', 'Rua das Flores', '100', 'Centro', 'São Bernardo do Campo'),
  ('c9000000-0000-0000-0000-000000000004', 'Duda',  '09750731', 'Rua B',          '5',   'Centro', 'São Bernardo do Campo'),
  ('c9000000-0000-0000-0000-000000000005', 'Edu',   '09750731', 'Rua B',          '5',   'Centro', 'São Bernardo do Campo');
insert into condominio (id, nome, cep, rua, numero, bairro, cidade)
values ('c9100000-0000-0000-0000-000000000001', 'Residencial B', '09750731', 'Rua B', '5', 'Centro', 'São Bernardo do Campo');

-- recusas
select throws_ok($$select cadastrar_predio('{}')$$, '22023', 'Escolha os clientes', 'sem clientes recusado');
select throws_ok($$select cadastrar_predio(array['c9000000-0000-0000-0000-000000000001'::uuid], null, '  ')$$,
                 '22023', 'Digite o nome do condomínio', 'sem nome recusado');

-- criar um condomínio novo com o endereço do primeiro cliente
select lives_ok($$select cadastrar_predio(array['c9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000002',
                                                'c9000000-0000-0000-0000-000000000003']::uuid[], null, ' Edifício  Flores ')$$,
                'cria o condomínio e liga os clientes');
select is((select row(nome, cep, rua, numero, bairro, cidade)::text from condominio where nome = 'Edifício Flores'),
          row('Edifício Flores', '09750730', 'Rua das Flores', '100', 'Centro', 'São Bernardo do Campo')::text,
          'condomínio novo com o endereço do primeiro cliente e o nome sem espaços sobrando');
select is((select count(*)::int from cliente c join condominio co on co.id = c.condominio_id
           where co.nome = 'Edifício Flores' and c.rua is null and c.cep is null and c.numero is null), 3,
          'os três clientes ligados, sem o endereço próprio');

-- tudo ou nada: cliente que já tem condomínio
select throws_ok($$select cadastrar_predio(array['c9000000-0000-0000-0000-000000000001', 'c9000000-0000-0000-0000-000000000004']::uuid[],
                                           'c9100000-0000-0000-0000-000000000001')$$,
                 '22023', null, 'cliente que já tem condomínio recusa o lote');
select is((select condominio_id from cliente where id = 'c9000000-0000-0000-0000-000000000004'), null::uuid,
          'nada mudou no lote recusado');

-- usar um condomínio que já existe
select is(cadastrar_predio(array['c9000000-0000-0000-0000-000000000004', 'c9000000-0000-0000-0000-000000000005']::uuid[],
                           'c9100000-0000-0000-0000-000000000001'),
          'c9100000-0000-0000-0000-000000000001'::uuid, 'liga a um condomínio que já existe');
select is((select count(*)::int from cliente where condominio_id = 'c9100000-0000-0000-0000-000000000001'), 2,
          'os dois clientes no condomínio existente');

-- ignorar
select lives_ok($$insert into predio_ignorado (chave) values ('rua:rua x|10')$$, 'admin ignora um endereço');
select throws_ok($$insert into predio_ignorado (chave) values ('rua:rua x|10')$$, '23505', null, 'mesmo endereço não duplica');

-- a van não lê nem liga
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from predio_ignorado), 0, 'a van não lê os endereços ignorados');
select throws_ok($$select cadastrar_predio(array['c9000000-0000-0000-0000-000000000001'::uuid], null, 'Outro')$$,
                 null, null, 'a van não cadastra condomínio');

select * from finish();
rollback;
