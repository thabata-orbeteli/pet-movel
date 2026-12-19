-- R61 · Recebimento sem valor visível para a van entra "a conferir" sem teto, com aviso, sem revelar valor
-- (D-088): serviço sem preço, atendimento de ontem pago hoje, cliente de outra van, fatura não gerada
-- (estes dois também no 043). Com valor visível, acima do em aberto continua recusado.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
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

-- ================================================================ cenário (dono do banco)
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina,
  (select id from prestador where nome = 'Larissa') as larissa,
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Márcia', '09010000', 'na_hora'),
       ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Plano', '09010000', 'plano');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Max', cao, 'P' from _v;
-- Márcia finalizada hoje na Van 1 com banho de R$ 60 gravado
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, priv.hoje(), van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000001', emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho, true from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, '17000000-0000-0000-0000-000000000001', 60, 60 from _v;

-- Sem Preço: atendimento de hoje com serviço sem valor gravado; Ontem: finalizado ontem com R$ 45
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
values ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Sem Preço', '09010000', 'na_hora'),
       ('c1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Ontem', '09010000', 'na_hora');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet' || n, cao, 'P'
from _v, (values (3), (4)) x(n);
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000003'::uuid, emp, priv.hoje(), van1, 'c1000000-0000-0000-0000-000000000003'::uuid, 'finalizado'::situacao_atendimento, now() from _v union all
select 'a1000000-0000-0000-0000-000000000004', emp, priv.hoje() - 1, van1, 'c1000000-0000-0000-0000-000000000004', 'finalizado', now() - interval '1 day' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid,
       ('be000000-0000-0000-0000-00000000000' || n)::uuid, banho, true from _v, (values (3), (4)) x(n);
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, '17000000-0000-0000-0000-000000000004', 45, 45 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 999, 'avulso', now()),
          '{"resultado": "conferir"}'::jsonb, 'serviço sem preço: a conferir, sem teto e sem valor na resposta');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000004', 45, 'avulso', now()),
          '{"resultado": "conferir"}'::jsonb, 'atendimento de ontem pago no caixa de hoje: a conferir');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000004', 45, 'avulso', now()),
          '{"resultado": "repetido"}'::jsonb, 'reenvio continua repetido');
select throws_ok($$select registrar_recebimento('ee000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 60.01, 'avulso', now())$$,
                 '22023', 'Valor maior que o em aberto; peça ao Carlos para lançar', 'com valor visível, acima do em aberto continua recusado');
select is(registrar_recebimento('ee000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 60, 'avulso', now()),
          '{"resultado": "aplicado"}'::jsonb, 'com valor visível, o valor certo entra normal');
-- sem oráculo: o a conferir sem teto esconde o em aberto do cliente até o Carlos conferir
select is(saldo_em_aberto('c1000000-0000-0000-0000-000000000004'), null, 'com recebimento sem teto pendente, a van não vê o em aberto');
reset role;
update pagamento set conferido_em = now(), conferido_por = 'a0000000-0000-0000-0000-000000000001'
where movimento_caixa_id = 'ee000000-0000-0000-0000-000000000002';
-- R86: no dia 1º, "ontem" é do mês anterior; a van só vê o em aberto depois que o Carlos gera aquelas faturas (D-088)
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas(date_trunc('month', priv.hoje() - 1)::date) where extract(day from priv.hoje()) = 1;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select isnt(saldo_em_aberto('c1000000-0000-0000-0000-000000000004'), null, 'depois de conferido, volta a ver');

reset role;
select is((select count(*)::int from aviso where tipo = 'recebimento_conferir'), 2, 'um aviso por recebimento a conferir');
select ok(exists (select 1 from aviso where tipo = 'recebimento_conferir' and texto like '%R$ 999,00 de Sem Preço%sem atendimento finalizado com preço%'),
          'aviso diz cliente, valor e o motivo');
select is((select count(*)::int from pagamento p join movimento_caixa m on m.id = p.movimento_caixa_id
           where m.id in ('ee000000-0000-0000-0000-000000000001', 'ee000000-0000-0000-0000-000000000002') and p.sem_teto), 2,
          'os dois viram pagamento marcado sem teto');

select * from finish();
rollback;
