-- Botão "Baixar todos os cadastros" (Thábata 19/12): exportar_cadastros devolve clientes, contatos, pets e agenda
-- da empresa, só para o admin; a van é recusada.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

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

insert into cliente (id, empresa_id, nome, rua, bairro, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente Exporta', 'Rua A', 'Centro', '09750000');
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, leva_busca, quem_e) values
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Dona A', '+5511999990001', true, true, 'dono'),
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Filha A', '+5511999990002', false, true, 'familiar');
insert into pet (empresa_id, cliente_id, nome, especie_id, porte)
select e.empresa_id, 'c1000000-0000-0000-0000-000000000001', 'Rex', e.id, 'M'
from especie e where e.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _x as select exportar_cadastros() as j;

select ok((select j ? 'gerado_em' and j ? 'enderecos' and j ? 'agenda_fixa' and j ? 'mensais' and j ? 'nf' and j ? 'agendamentos' from _x),
          'devolve todas as partes');
select ok((select exists (select 1 from jsonb_array_elements(j->'clientes') c where c->>'nome' = 'Cliente Exporta' and c->>'rua' = 'Rua A') from _x),
          'o cliente vem com o endereço');
select is((select count(*)::int from _x, jsonb_array_elements(j->'contatos') t
           where t->>'cliente_id' = 'c1000000-0000-0000-0000-000000000001'), 2, 'os dois contatos do cliente');
select ok((select exists (select 1 from jsonb_array_elements(j->'pets') p where p->>'nome' = 'Rex' and p->>'especie_nome' = 'Cão') from _x),
          'o pet vem com a espécie');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok('select exportar_cadastros()', '42501', 'Sem permissão', 'a van não exporta');

reset role;
set local role anon;
select throws_ok('select exportar_cadastros()', '42501', null, 'sem login não exporta');

select * from finish();
rollback;
