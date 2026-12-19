-- 20261216200000 · Baixa do Carlos com a forma (Pix ou Dinheiro); dinheiro não espera Pix do extrato
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente X', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Rex', (select id from especie where nome = 'Cão'), 'P');
with a as (
  insert into atendimento (empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  values ('00000000-0000-0000-0000-000000000001', date_trunc('month', priv.hoje())::date, (select id from van where nome = 'Van 1'),
          'c1000000-0000-0000-0000-000000000001', 'finalizado', now())
  returning id
), i as (
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  select '00000000-0000-0000-0000-000000000001', a.id, 'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true from a
  returning id
)
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select '00000000-0000-0000-0000-000000000001', i.id, 100, 100 from i;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas(date_trunc('month', priv.hoje())::date);
create temporary table _f as select id from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001';

select throws_ok($$select registrar_pagamento((select id from _f), 10, priv.hoje(), null, 'cheque')$$, '22023', null, 'só Pix ou Dinheiro');
select lives_ok($$select registrar_pagamento((select id from _f), 10, priv.hoje(), null, 'dinheiro')$$, 'baixa em dinheiro');
select lives_ok($$select registrar_pagamento((select id from _f), 20, priv.hoje(), null, 'pix')$$, 'baixa em Pix');
select lives_ok($$select registrar_pagamento((select id from _f), 5, priv.hoje(), null)$$, 'sem dizer: Pix (chamadas antigas)');
reset role;
select is((select array_agg(forma order by valor) from pagamento), array['pix', 'dinheiro', 'pix'], 'forma gravada');
select is((select count(*)::int from priv.baixas_sem_pix('00000000-0000-0000-0000-000000000001', 10, priv.hoje())), 0,
          'baixa em dinheiro não espera Pix do extrato');

select * from finish();
rollback;
