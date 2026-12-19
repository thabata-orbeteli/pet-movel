-- S09 · D-115.4: ajuste à mão na fatura (ex.: saldo de dezembro, antes do sistema)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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

insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Devedora', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Outra', '09010000');

-- cliente 3: R$ 100 de serviço finalizado em novembro, ainda sem fatura
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Com serviço', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 'Rex',
       (select id from especie where nome = 'Cão'), 'P';
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', '2026-11-10', (select id from van where nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000003', 'finalizado', now();
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select '17000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003',
       'be000000-0000-0000-0000-000000000003', (select id from servico where nome = 'Banho'), true;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
values ('00000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000003', 100, 100);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- fatura criada pelo ajuste já com os serviços do mês; desconto vale contra os serviços
select ajustar_fatura('c1000000-0000-0000-0000-000000000003', '2026-11-01', -100, 'cortesia');
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000003' and mes = '2026-11-01'), 0.00,
          'fatura criada pelo ajuste soma os serviços do mês (100 − 100 de desconto = 0)');
select is((resumo_fechamento('2026-11-01') ->> 'faturado')::numeric >= 100, true, 'faturado do fechamento conta os serviços, sem os ajustes');
-- serviço cancelado depois do desconto: a fatura fica em R$ 0, sem erro
reset role;
update atendimento_item set feito = false where id = '17000000-0000-0000-0000-000000000003';
set local role authenticated;
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000003' and mes = '2026-11-01'), 0.00,
          'desconto maior que os serviços: a fatura fica em R$ 0');
select is((select ajustes from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000003' and mes = '2026-11-01'), -100.00,
          'o ajuste continua guardado');

-- fatura de novembro ainda não existe: o ajuste cria
select isnt(ajustar_fatura('c1000000-0000-0000-0000-000000000001', '2026-11-01', 150, 'saldo de outubro (antes do sistema)'), null,
            'ajuste cria a fatura do mês quando ainda não existe');
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-11-01'), 150.00,
          'o ajuste soma no total da fatura');
select is((select ajustes from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-11-01'), 150.00,
          'e fica separado em ajustes');
select is((select (v #>> '{}')::numeric from jsonb_each(em_aberto_faturas(
             array(select id from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-11-01'))) e(k, v)),
          150.00, 'em aberto conta o ajuste');
-- desconto
select ajustar_fatura('c1000000-0000-0000-0000-000000000001', '2026-11-15', -20, 'desconto combinado');
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-11-01'), 130.00,
          'ajuste negativo desconta (qualquer dia do mês serve)');

-- dezembro: gerar as faturas carrega o saldo e não perde o ajuste ao regerar novembro
select gerar_faturas('2026-11-01');
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-11-01'), 130.00,
          'regerar o mês mantém os ajustes no total');
select gerar_faturas('2026-12-01');
select is((select saldo_anterior from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-12-01'), 130.00,
          'o saldo vai para a fatura do mês seguinte');

select throws_ok($$select ajustar_fatura('c1000000-0000-0000-0000-000000000002', '2026-11-01', 10, '  ')$$, '22023',
                 'Diga o motivo do ajuste', 'sem motivo recusa');
select throws_ok($$select ajustar_fatura('c1000000-0000-0000-0000-000000000001', '2026-11-01', -500, 'erro')$$, '22023', null,
                 'não deixa a fatura negativa');
select throws_ok($$select ajustar_fatura('c1000000-0000-0000-0000-000000000001', (date_trunc('month', priv.hoje()) + interval '1 month')::date, 10, 'futuro')$$,
                 '22023', null, 'mês futuro recusa');
reset role;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em, fechado_por) values ('00000000-0000-0000-0000-000000000001', '2026-10-01', 'fechado', now(), 'a0000000-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok($$select ajustar_fatura('c1000000-0000-0000-0000-000000000002', '2026-10-01', 10, 'x')$$, '22023',
                 'O mês de 10/2026 está fechado: reabra o mês para ajustar a fatura', 'mês fechado recusa');
select throws_ok($$insert into fatura_ajuste (fatura_id, valor, motivo) select id, 1, 'direto' from fatura limit 1$$, '42501', null,
                 'nem o admin grava direto (só pela função)');

-- a van não lê nem executa
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from fatura_ajuste), 0, 'a van não lê os ajustes');
select throws_ok($$select ajustar_fatura('c1000000-0000-0000-0000-000000000002', '2026-11-01', 10, 'x')$$, '42501', null, 'a van não executa');

select * from finish();
rollback;
