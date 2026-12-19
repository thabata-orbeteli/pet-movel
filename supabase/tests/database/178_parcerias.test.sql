-- Parcerias: parceiro, receita de parceria (parceiro + NF) e clientes da parceria (relatório "Clientes Adriano").
-- Só o admin lê e grava; a van não vê nada.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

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
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as van1,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep) values
  ('c7000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente do parceiro', '01001000'),
  ('c7000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Outro cliente', '01001000');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lives_ok($$insert into parceiro (id, nome) values ('9a000000-0000-0000-0000-000000000001', 'Petlove'),
                  ('9a000000-0000-0000-0000-000000000002', 'Adriano')$$, 'admin cadastra parceiros');
select throws_ok($$insert into parceiro (nome) values (' petlove ')$$, '23505', null, 'nome repetido recusado (sem diferença de maiúscula)');

-- receita de parceria
create temporary table _l (receita uuid, despesa uuid);
insert into _l select
  salvar_lancamento(null, '2026-12-05', '2026-12-01', null, 'Comissão novembro', 250, 'uma', array[(select van1 from _v)], null, 'receita'),
  salvar_lancamento(null, '2026-12-05', '2026-12-01', (select contador from _v), 'Contador', 90, 'uma', array[(select van1 from _v)], null, 'despesa');

select lives_ok($$select definir_receita_parceria((select receita from _l), '9a000000-0000-0000-0000-000000000001', ' 123 ')$$,
                'grava parceiro e NF na receita');
select is((select parceiro_id::text || '|' || nf from lancamento_financeiro where id = (select receita from _l)),
          '9a000000-0000-0000-0000-000000000001|123', 'parceiro e NF (sem espaços) gravados');
select lives_ok($$select definir_receita_parceria((select receita from _l), '9a000000-0000-0000-0000-000000000001', '')$$,
                'NF vazia = ainda não emitida');
select is((select nf from lancamento_financeiro where id = (select receita from _l)), null, 'NF volta a vazia');
select throws_ok($$select definir_receita_parceria((select despesa from _l), '9a000000-0000-0000-0000-000000000001', null)$$,
                 '22023', 'Parceria é só de receita', 'despesa não tem parceiro');
select throws_ok($$update lancamento_financeiro set parceiro_id = '9a000000-0000-0000-0000-000000000001' where id = (select despesa from _l)$$,
                 '42501', null, 'admin não grava lançamento direto');
select throws_ok($$select definir_receita_parceria((select receita from _l), gen_random_uuid(), null)$$,
                 '22023', 'Escolha o parceiro', 'parceiro de fora recusado');

-- clientes da parceria
select lives_ok($$insert into cliente_parceiro (cliente_id, parceiro_id) values ('c7000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000002')$$,
                'admin marca cliente do parceiro');
select throws_ok($$insert into cliente_parceiro (cliente_id, parceiro_id) values ('c7000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000001')$$,
                 '23505', null, 'um parceiro por cliente');

-- a van não vê nem grava
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from parceiro) + (select count(*)::int from cliente_parceiro), 0, 'van não lê parceiros nem clientes da parceria');
select throws_ok($$insert into cliente_parceiro (cliente_id, parceiro_id) values ('c7000000-0000-0000-0000-000000000002', '9a000000-0000-0000-0000-000000000002')$$,
                 '42501', null, 'van não grava');
select throws_ok($$select definir_receita_parceria((select receita from _l), null, null)$$, '42501', null, 'van não usa a função');

select * from finish();
rollback;
