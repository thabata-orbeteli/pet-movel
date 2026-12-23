-- U34 · Recibo de distribuição de lucros: número inicial digitado, sequência por empresa, mesmo mês reusa o número,
-- valor mudou = recibo novo com o anterior; sem distribuição recusa; a van não gera nem lê
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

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

insert into socio (id, empresa_id, nome, cpf, pro_labore, retirada_padrao) values
  ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '52998224725', 1000, 5000),
  ('50000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Bia', null, 1000, 1000);
insert into retirada_socio_mes (empresa_id, mes, socio_id, valor, pro_labore) values
  ('00000000-0000-0000-0000-000000000001', '2026-11-01', '50000000-0000-0000-0000-000000000001', 5000, 1000),
  ('00000000-0000-0000-0000-000000000001', '2026-11-01', '50000000-0000-0000-0000-000000000002', 1000, 1000),
  ('00000000-0000-0000-0000-000000000001', '2026-10-01', '50000000-0000-0000-0000-000000000001', 3000, 1000);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok($$select gerar_recibo_distribuicao('2026-11-01', '50000000-0000-0000-0000-000000000001')$$, '22023',
  'Digite o número do primeiro recibo em Configurações › Empresa (continua a numeração de papel)', 'sem número inicial: pede');
update empresa set recibo_numero_inicial = 12, endereco = 'Rua Exemplo, 100', cidade_recibo = 'Cidade Exemplo';

select is((select r ->> 'numero' from (select gerar_recibo_distribuicao('2026-11-15', '50000000-0000-0000-0000-000000000001') r) x),
  '12', 'primeiro recibo usa o número digitado');
select is((select gerar_recibo_distribuicao('2026-11-01', '50000000-0000-0000-0000-000000000001') ->> 'valor'),
  '4000.00', 'valor = retirada − pró-labore');
select is((select count(*)::int from recibo_distribuicao), 1, 'gerar de novo o mesmo mês reusa o número');
select is((select gerar_recibo_distribuicao('2026-10-01', '50000000-0000-0000-0000-000000000001') ->> 'numero'),
  '13', 'outro mês: número seguinte');
select is((select gerar_recibo_distribuicao('2026-10-01', '50000000-0000-0000-0000-000000000001') -> 'empresa' ->> 'cidade'),
  'Cidade Exemplo', 'traz a cidade do recibo');
select throws_ok($$select gerar_recibo_distribuicao('2026-11-01', '50000000-0000-0000-0000-000000000002')$$, '22023',
  'Bia não teve distribuição de lucros em 11/2026 (só pró-labore)', 'só pró-labore: sem recibo');
select throws_ok($$select gerar_recibo_distribuicao('2026-12-01', '50000000-0000-0000-0000-000000000001')$$, '22023',
  'Confirme a retirada de Ana em 12/2026 antes do recibo', 'sem retirada confirmada: recusa');

reset role;
update retirada_socio_mes set valor = 4500 where mes = '2026-11-01' and socio_id = '50000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((select gerar_recibo_distribuicao('2026-11-01', '50000000-0000-0000-0000-000000000001') - 'empresa' - 'socio' - 'mes'),
  '{"numero": 14, "valor": 3500.00, "anterior": {"numero": 12, "valor": 4000.00}}'::jsonb,
  'valor mudou: recibo novo e avisa o anterior');

select throws_ok($$insert into recibo_distribuicao (socio_id, mes, numero, valor) values ('50000000-0000-0000-0000-000000000001', '2026-09-01', 99, 1)$$,
  '42501', null, 'admin não grava recibo direto');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select gerar_recibo_distribuicao('2026-11-01', '50000000-0000-0000-0000-000000000001')$$, '42501',
  'Sem permissão', 'van não gera recibo');
select is((select count(*)::int from recibo_distribuicao), 0, 'van não lê os recibos');

select * from finish();
rollback;
