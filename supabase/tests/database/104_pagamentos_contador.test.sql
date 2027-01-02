-- U28 · Pagamentos do mês para o contador: despesas pagas pela data, compras do cartão na data da fatura, prestador,
-- vale, linha sem NF destacada, conta não paga fora; a van não chama
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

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
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from especie where nome = 'Cão') as cao,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as contador;
grant select on _v to authenticated;

insert into fornecedor (id, empresa_id, nome, cnpj) select 'f0000000-0000-0000-0000-000000000001', emp, 'Posto Bom', '12345678000190' from _v;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'b0000000-0000-0000-0000-000000000001', emp, 'José', 'banhista', 'diaria' from _v;
-- despesa paga com NF; despesa paga sem NF; conta ainda não paga (fora)
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, pago_em, vencimento, forma_pagamento, fornecedor_id, nf)
select emp, d::date, '2026-12-01', contador, descr, valor, 'todas', 'despesa', pago::date, venc::date, forma, f::uuid, nf
from _v, (values ('2026-12-05', 'Combustível', 100, '2026-12-05', null, 'pix', 'f0000000-0000-0000-0000-000000000001', '123'),
                 ('2026-12-10', 'Contador', 50, '2026-12-10', null, 'boleto', null, null),
                 ('2026-12-15', 'Aluguel', 900, null, '2026-12-20', null, null, null)) x(d, descr, valor, pago, venc, forma, f, nf);
-- fatura do cartão de novembro paga em 10/12 com uma compra
insert into fatura_cartao (id, empresa_id, mes, vencimento, total, pago_em, forma_pagamento)
select 'fc000000-0000-0000-0000-000000000001', emp, '2026-11-01', '2026-12-10', 30, '2026-12-10', 'pix' from _v;
-- impostos em janeiro/2027, sem fornecedor: o DAS e um de categoria criada no grupo Impostos
insert into categoria_gasto (empresa_id, grupo, nome, ordem, uso) select emp, 'Impostos', 'INSS', 91, 'mes' from _v;
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, pago_em, nf)
select v.emp, '2027-01-18', '2027-01-01', c.id, x.descr, 10, 'todas', 'despesa', '2027-01-18', x.nf
from _v v, (values ('DAS', 'DAS', null), ('INSS', 'INSS', null), ('INSS', 'INSS com guia', 'Guia 9'), ('Contador', 'Outra', null)) x(cat, descr, nf)
join categoria_gasto c on c.nome = x.cat and c.empresa_id = '00000000-0000-0000-0000-000000000001';
insert into lancamento_financeiro (empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, pago_em, vencimento, forma_pagamento, fatura_cartao_id)
select emp, '2026-11-20', '2026-11-01', contador, 'Petz', 30, 'todas', 'despesa', '2026-12-10', '2026-12-10', 'cartao', 'fc000000-0000-0000-0000-000000000001' from _v;
-- semana paga em 07/12 (Brasília) e vale em 03/12
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select emp, 'b0000000-0000-0000-0000-000000000001', '2026-11-30', '2026-12-07 10:00-03', 'a0000000-0000-0000-0000-000000000001', '{"total": 500}' from _v;
insert into vale (empresa_id, prestador_id, data, valor, origem)
select emp, 'b0000000-0000-0000-0000-000000000001', '2026-12-03', 20, 'carlos' from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select pagamentos_contador('2026-12-01') as r;

select is((select jsonb_agg(x ->> 'origem') from _r, jsonb_array_elements(r -> 'linhas') x),
          '["vale", "despesa", "prestador", "cartao", "despesa"]'::jsonb, 'pela data do pagamento; conta não paga fica fora');
select is((select (r ->> 'total')::numeric from _r), 700::numeric, 'total pago no mês');
select is((select x - 'data' - 'origem' - 'id' - 'pago_por_socio' - 'valor_socio' from _r, jsonb_array_elements(r -> 'linhas') x where x ->> 'descricao' = 'Combustível'),
          '{"fornecedor": "Posto Bom", "cnpj": "12345678000190", "descricao": "Combustível", "categoria": "Administrativo › Contador",
            "forma": "pix", "valor": 100.00, "nf": "123", "valor_nf": null, "sem_nf": false,
            "fornecedor_sem_nf": false}'::jsonb, 'despesa com fornecedor, CNPJ e NF');
select is((select (x ->> 'sem_nf')::boolean from _r, jsonb_array_elements(r -> 'linhas') x where x ->> 'descricao' = 'Contador'),
          true, 'despesa sem NF fica destacada');
select is((select (x ->> 'data') || ' ' || (x ->> 'forma') from _r, jsonb_array_elements(r -> 'linhas') x where x ->> 'origem' = 'cartao'),
          '2026-12-10 cartão (fatura 11/2026)', 'compra do cartão na data em que a fatura foi paga');
select is((select (x ->> 'data') || ' ' || (x ->> 'descricao') || ' ' || (x ->> 'valor') || ' ' || (x ->> 'sem_nf')
           from _r, jsonb_array_elements(r -> 'linhas') x where x ->> 'origem' = 'prestador'),
          '2026-12-07 Semana de 30/11/2026 500.00 false', 'prestador pela data do Pago, sem destaque');
select is((select x ->> 'fornecedor' from _r, jsonb_array_elements(r -> 'linhas') x where x ->> 'origem' = 'vale'), 'José', 'vale do prestador');
select is((select jsonb_object_agg(x ->> 'descricao', concat_ws('|', x ->> 'nf', x ->> 'sem_nf', x ->> 'fornecedor_sem_nf'))
           from jsonb_array_elements(pagamentos_contador('2027-01-01') -> 'linhas') x),
          '{"DAS": "Imposto|false|true", "INSS": "Imposto|false|true", "INSS com guia": "Guia 9|false|true", "Outra": "true|false"}'::jsonb,
          'imposto sai como "Imposto" e não conta como sem NF; a NF digitada vale; o resto continua cobrando');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select pagamentos_contador('2026-12-01')$$, '42501', null, 'van não chama');
select throws_ok($$select pagamentos_contador(null)$$, '42501', null, 'van não chama nem com mês vazio');

select * from finish();
rollback;
