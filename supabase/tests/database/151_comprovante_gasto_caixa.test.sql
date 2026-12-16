-- 1001 · Gasto do caixa só vai para o contador com comprovante (foto ou nota); o admin digita a nota depois.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and uso <> 'mes' and ativa limit 1) as cat;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lancar_no_caixa('dd000000-0000-0000-0000-000000000001', (select van1 from _v), priv.hoje(), 'gasto', 5, (select cat from _v),
  null, null, null, 'almoço');
select lancar_no_caixa('dd000000-0000-0000-0000-000000000002', (select van1 from _v), priv.hoje(), 'gasto', 80, (select cat from _v),
  null, null, null, 'posto');

select is((select count(*)::int from jsonb_array_elements(pagamentos_contador(date_trunc('month', priv.hoje())::date) -> 'linhas') x
           where x ->> 'origem' = 'caixa'), 0, 'gasto sem comprovante não vai para o contador');

select lives_ok($$select nota_gasto_caixa('dd000000-0000-0000-0000-000000000002', ' 4521 ')$$, 'admin digita a nota');
select is((select nf from movimento_caixa where id = 'dd000000-0000-0000-0000-000000000002'), '4521', 'nota gravada sem espaços');
select is((select x ->> 'nf' from jsonb_array_elements(pagamentos_contador(date_trunc('month', priv.hoje())::date) -> 'linhas') x
           where x ->> 'origem' = 'caixa'), '4521', 'com nota, o gasto vai para o contador com o número');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select nota_gasto_caixa('dd000000-0000-0000-0000-000000000001', '1')$$, '42501', null, 'a van não digita nota');
select is((select nf from movimento_caixa where id = 'dd000000-0000-0000-0000-000000000001'), null, 'a nota da van não entrou');

select * from finish();
rollback;
