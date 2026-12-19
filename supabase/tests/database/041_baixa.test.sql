-- T44 · Baixa: pagamentos, saldo que passa adiante, situação calculada, confirmar, estornar
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(38);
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

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;

create function pg_temp.at(p_id text, p_data date, p_valor numeric) returns void language plpgsql as $$
declare v uuid;
begin
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || p_id)::uuid, emp, p_data, van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  select emp, ('a1000000-0000-0000-0000-0000000000' || p_id)::uuid, 'be000000-0000-0000-0000-000000000001', banho, true from _v
  returning id into v;
  insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
  values ('00000000-0000-0000-0000-000000000001', v, p_valor, p_valor);
end $$;
select pg_temp.at('11', '2026-11-10', 100);
select pg_temp.at('12', '2026-12-01', 50);

create function pg_temp.f(p_mes date) returns fatura language sql as $$ select * from fatura where mes = p_mes and cliente_id = 'c1000000-0000-0000-0000-000000000001' $$;
create function pg_temp.sit(p_mes date) returns text language sql as $$ select situacao from fatura where mes = p_mes and cliente_id = 'c1000000-0000-0000-0000-000000000001' $$;

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select registrar_pagamento(gen_random_uuid(), 10, null, null)$$, '42501', null, 'van não dá baixa');
select throws_ok($$select confirmar_pagamento(gen_random_uuid())$$, '42501', null, 'van não confirma');
select throws_ok($$select estornar_pagamento(gen_random_uuid(), 'x')$$, '42501', null, 'van não estorna');
select throws_ok($$select saldo_fatura(gen_random_uuid())$$, '42501', null, 'van não lê saldo');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');
select is(pg_temp.sit('2026-11-01'), 'pronta', 'nova: pronta');
reset role;
update fatura set enviada_em = now(), total_enviado = total where mes = '2026-11-01';
set local role authenticated;
select is(pg_temp.sit('2026-11-01'), 'enviada', 'enviada');

select lives_ok($$select registrar_pagamento((pg_temp.f('2026-11-01')).id, 40, '2026-12-02', 'Pix')$$, 'baixa parcial de 40');
select is(pg_temp.sit('2026-11-01'), 'paga_parcial', 'paga parcial');
select is(saldo_fatura((pg_temp.f('2026-11-01')).id), 60::numeric, 'saldo 60');
select throws_like($$select registrar_pagamento((pg_temp.f('2026-11-01')).id, 70, '2026-12-02', null)$$,
                   'Valor maior que o saldo em aberto (R$ 60,00)', 'pagamento maior que o saldo recusado');
select throws_ok($$select registrar_pagamento((pg_temp.f('2026-11-01')).id, 10, '2099-01-01', null)$$, '22023',
                 'A data do pagamento não pode ser no futuro', 'data futura recusada');
select throws_ok($$select registrar_pagamento((pg_temp.f('2026-11-01')).id, 10, '2025-11-01', null)$$, '22023',
                 'Data do pagamento antiga demais para a fatura de 11/2026', 'data antiga demais recusada');

-- dezembro: o saldo de 60 passa adiante
select gerar_faturas('2026-12-01');
select is((pg_temp.f('2026-12-01')).saldo_anterior, 60::numeric, 'saldo parcial aparece na fatura seguinte');
select is(saldo_fatura((pg_temp.f('2026-12-01')).id), 110::numeric, 'dezembro: 60 + 50');
select throws_like($$select registrar_pagamento((pg_temp.f('2026-11-01')).id, 10, '2026-12-02', null)$$,
                   'O saldo desta fatura já passou para a fatura de 12/2026%', 'baixa só na fatura mais recente');

select registrar_pagamento((pg_temp.f('2026-12-01')).id, 110, '2026-12-03', null);
select is(pg_temp.sit('2026-12-01'), 'paga', 'dezembro paga');
select is(pg_temp.sit('2026-11-01'), 'paga', 'novembro também quitada (o mais antigo primeiro)');

-- estorno
select throws_ok($$select estornar_pagamento((select id from pagamento where valor = 110), '  ')$$, '22023',
                 'Diga o motivo do estorno', 'estorno sem motivo recusado');
select estornar_pagamento((select id from pagamento where valor = 110), 'Pix devolvido pelo banco');
select is(pg_temp.sit('2026-12-01'), 'pronta', 'estorno: dezembro volta a pronta');
select is(pg_temp.sit('2026-11-01'), 'paga_parcial', 'estorno: novembro volta a paga parcial');
select is((select row(estornado_por, estorno_motivo)::text from pagamento where valor = 110),
          row('a0000000-0000-0000-0000-000000000001'::uuid, 'Pix devolvido pelo banco')::text, 'estorno registra quem e por quê');
select throws_ok($$select estornar_pagamento((select id from pagamento where valor = 110), 'de novo')$$, '22023',
                 'Este pagamento já foi estornado', 'estornar duas vezes recusa');
select throws_ok($$select confirmar_pagamento((select id from pagamento where valor = 110))$$, '22023',
                 'Pagamento estornado não se confirma', 'estornado não se confirma');

-- recebido na van (T46): a conferir até o Carlos confirmar; ainda devendo vira paga parcial
reset role;
insert into caixa_van (id, empresa_id, van_id, data) select 'ca000000-0000-0000-0000-000000000001', emp, van1, '2026-12-03' from _v;
create function pg_temp.van(p_n int, p_valor numeric) returns void language sql as $$
  insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, cliente_id, recebimento_de, hora_celular)
  values (('ab000000-0000-0000-0000-00000000000' || p_n)::uuid, '00000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000001',
          'recebimento', p_valor, 'c1000000-0000-0000-0000-000000000001', 'fatura', now());
  insert into pagamento (empresa_id, fatura_id, valor, data, origem, movimento_caixa_id)
  values ('00000000-0000-0000-0000-000000000001', (pg_temp.f('2026-12-01')).id, p_valor, '2026-12-03', 'van',
          ('ab000000-0000-0000-0000-00000000000' || p_n)::uuid) $$;
select pg_temp.van(1, 80);   -- 40 + 80 = 120: quita novembro (100) e chega em dezembro
set local role authenticated;
select is(pg_temp.sit('2026-12-01'), 'paga_conferir', 'pagamento da van que chega em dezembro: a conferir');
select confirmar_pagamento((select id from pagamento where valor = 80));
select is(pg_temp.sit('2026-12-01'), 'paga_parcial', 'confirmado e ainda devendo: paga parcial');
select is(pg_temp.sit('2026-11-01'), 'paga', 'novembro coberto e conferido: paga');
select is((select conferido_por from pagamento where valor = 80), 'a0000000-0000-0000-0000-000000000001'::uuid, 'confirmado registra quem');
select lives_ok($$select confirmar_pagamento((select id from pagamento where valor = 80))$$, 'confirmar de novo não falha');
select is(saldo_fatura((pg_temp.f('2026-12-01')).id), 30::numeric, 'saldo depois da van: 110 − 80');
reset role;
select pg_temp.van(2, 30);
set local role authenticated;
select is(pg_temp.sit('2026-11-01'), 'paga', 'novembro já conferido não volta a "a conferir"');
select is(pg_temp.sit('2026-12-01'), 'paga_conferir', 'quitada pela van: a conferir');
select confirmar_pagamento((select id from pagamento where valor = 30));
select is(pg_temp.sit('2026-12-01'), 'paga', 'a conferir → paga ao confirmar');
select throws_ok($$select registrar_pagamento((pg_temp.f('2026-12-01')).id, 1, '2026-12-03', null)$$, '22023',
                 'Esta fatura não tem saldo em aberto', 'sem saldo: mensagem própria');

-- valores e datas inválidos, fatura de outra empresa ou inexistente
select throws_ok($$select registrar_pagamento((pg_temp.f('2026-12-01')).id, 0, null, null)$$, '22023', 'Valor inválido', 'valor zero');
select throws_ok($$select registrar_pagamento((pg_temp.f('2026-12-01')).id, 10.555, null, null)$$, '22023', 'Valor inválido', 'três casas');
select throws_ok($$select registrar_pagamento(gen_random_uuid(), 10, null, null)$$, 'P0002', 'Fatura não encontrada', 'fatura desconhecida');
select is(saldo_fatura(gen_random_uuid()), null, 'saldo de fatura desconhecida: vazio');

-- cliente só com agendado: fatura bloqueada e zerada fica "pronta", não "paga"
reset role;
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000002', emp, 'Cliente Y', '09010000' from _v;
insert into atendimento (empresa_id, data, van_id, cliente_id) select emp, '2026-12-20', van1, 'c1000000-0000-0000-0000-000000000002' from _v;
set local role authenticated;
select gerar_faturas('2026-12-01');
select is((select situacao from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000002'), 'pronta', 'bloqueada sem valor: pronta');

select * from finish();
rollback;
