-- Fatura do cartão pela metade (Thábata 16/12): rascunho por cartão e mês, só o admin; categorias que já vêm
-- divididas entre todas as vans.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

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

select ok((select dividir_todas from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
           and grupo = 'Insumos' and nome = 'Laços, bandanas, gravatas e adesivos'), 'laços já dividem entre todas as vans');
select ok((select bool_and(dividir_todas) from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
           and grupo = 'Financeiro'), 'tarifas e juros do banco também');
select ok(not (select dividir_todas from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
           and grupo = 'Vans' and nome = 'Combustível'), 'combustível não');

insert into fatura_cartao_rascunho (empresa_id, cartao_id, mes, estado, linhas, faltam)
select empresa_id, id, '2026-11-01', '{"linhas": []}', 5, 3 from cartao where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1;
select throws_ok($$insert into fatura_cartao_rascunho (empresa_id, cartao_id, mes, estado)
  select empresa_id, id, '2026-11-01', '{}' from cartao where empresa_id = '00000000-0000-0000-0000-000000000001' limit 1$$,
  '23505', null, 'um rascunho por cartão e mês');

-- o admin lê e atualiza; a van não vê nem grava
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update fatura_cartao_rascunho set faltam = 1;
select is((select faltam from fatura_cartao_rascunho), 1, 'o admin continua o rascunho');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from fatura_cartao_rascunho), 0, 'a van não lê o rascunho');
update fatura_cartao_rascunho set faltam = 0;
reset role;
select is((select faltam from fatura_cartao_rascunho), 1, 'a van não muda o rascunho');

select * from finish();
rollback;
