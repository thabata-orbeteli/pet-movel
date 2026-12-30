-- Tata 30/12 · Contas da empresa que o sócio paga: cada uma diz o mês, e a parcela sem fornecedor usa o da compra
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(2);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Admin', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
create temporary table _v as select '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao, (select id from servico where nome = 'Banho') as banho,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as cat;

insert into socio (id, empresa_id, nome, cpf, pro_labore, retirada_padrao)
values ('50c10000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '12345678909', 300, 1000);
insert into fornecedor (id, empresa_id, nome) select 'f0000000-0000-0000-0000-000000000001', emp, 'Oficina X' from _v;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, valor, divisao, tipo, vencimento, acerto, acerto_socio_id, parcela_grupo, parcela_numero, parcela_total, fornecedor_id)
select emp, m, date_trunc('month', m)::date, cat, 100, 'todas', 'despesa', m, 'socio_paga', '50c10000-0000-0000-0000-000000000001'::uuid,
       'aa000000-0000-0000-0000-000000000001'::uuid, n, 2, fo::uuid
from _v, (values (1, date '2026-10-20', 'f0000000-0000-0000-0000-000000000001'), (2, date '2026-11-20', null)) x(n, m, fo);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _c as select c from (select retirada_saldo('2026-11-01') r) s, jsonb_array_elements(r -> 'socios') x, jsonb_array_elements(x -> 'contas_empresa') c;
select is((select jsonb_agg(c ->> 'descricao' order by c ->> 'mes') from _c), '["Oficina X", "Oficina X"]'::jsonb, 'a parcela 2 usa o fornecedor da parcela 1');
select is((select jsonb_agg(c ->> 'mes' order by c ->> 'mes') from _c), '["2026-10-01", "2026-11-01"]'::jsonb, 'cada conta com o seu mês');
select * from finish();
rollback;
