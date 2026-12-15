-- Entradas de clientes sem dono (U67, Thábata 15/12): sugestões só entre clientes em aberto (provável / talvez),
-- ligar o Pix à baixa feita antes pelo comprovante (sem pagamento novo), conciliar sozinho sem dúvida, desfazer
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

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

-- Ana (contato Jéssica paga, deve 380), Bruno (deve 380, CPF na nota), Carla (já pagou pelo comprovante, 200),
-- Daniela e Débora (devem 150 e 90), Eduardo (deve 275)
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana Flamboyant', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Bruno Central Park', '09010000'),
  ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Carla Domo', '09010000'),
  ('c1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Daniela Merit', '09010000'),
  ('c1000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'Daniela Trésor', '09010000'),
  ('c1000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'Eduardo Prestige', '09010000');
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga) values
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Jéssica', '+5511999990001', true);
insert into cliente_nf (empresa_id, cliente_id, emite_nf, nf_documento) values
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', true, '52998224725');
insert into fatura (id, empresa_id, cliente_id, mes, total) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', '2026-11-01', 380),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', '2026-11-01', 380),
  ('f1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', '2026-11-01', 200),
  ('f1000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000004', '2026-11-01', 150),
  ('f1000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000005', '2026-11-01', 90),
  ('f1000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000006', '2026-11-01', 275);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- o Carlos deu baixa na Carla pelo comprovante
select registrar_pagamento('f1000000-0000-0000-0000-000000000003', 200, '2026-11-06', 'comprovante');

select importar_extrato($j$[
  {"data_lancamento":"2026-11-05","data_movimento":"2026-11-05","historico":"CRED PIX CHAVE","documento":"900001","valor":380,"saldo":380,"cpf_cnpj":"***.111.222-**","nome":"JESSICA MARIA DE ANDRADE"},
  {"data_lancamento":"2026-11-05","data_movimento":"2026-11-05","historico":"CRED PIX CHAVE","documento":"900002","valor":200,"saldo":580,"cpf_cnpj":"***.333.444-**","nome":"CARLA DOS SANTOS"},
  {"data_lancamento":"2026-11-07","data_movimento":"2026-11-07","historico":"CRED PIX CHAVE","documento":"900003","valor":380,"saldo":960,"cpf_cnpj":"***.982.247-**","nome":"MARCOS PAI DO BRUNO"},
  {"data_lancamento":"2026-11-08","data_movimento":"2026-11-08","historico":"CRED PIX CHAVE","documento":"900004","valor":100,"saldo":1060,"cpf_cnpj":"***.555.666-**","nome":"DANIELA ROCHA"},
  {"data_lancamento":"2026-11-09","data_movimento":"2026-11-09","historico":"CRED PIX CHAVE","documento":"900005","valor":275,"saldo":1335,"cpf_cnpj":"***.777.888-**","nome":"FULANO SEM PISTA"}
]$j$::jsonb);
select classificar_extrato(id, 'cliente', false) from extrato_linha where tipo <> 'cliente';

create temporary table _s as
  select (x ->> 'linha_id')::uuid as linha, x -> 'sugestoes' as s from jsonb_array_elements(extrato_clientes_mes('2026-11-01')) x;
create function pg_temp.sug(p_doc text) returns jsonb language sql as
  $$ select s from _s where linha = (select id from extrato_linha where documento = p_doc) $$;

-- Clientes em aberto × extrato (o centro): só quem está em aberto, com os Pix possíveis
create temporary table _a as select em_aberto_com_pix() as r;
create function pg_temp.cli(p_id text) returns jsonb language sql as
  $$ select x from _a, jsonb_array_elements(r -> 'clientes') x where x ->> 'cliente_id' = p_id $$;
select is(pg_temp.cli('c1000000-0000-0000-0000-000000000001') -> 'pix' -> 0 ->> 'nome', 'JESSICA MARIA DE ANDRADE', 'Ana: pode ter pago com o Pix da Jéssica');
select is(pg_temp.cli('c1000000-0000-0000-0000-000000000001') -> 'pix' -> 0 ->> 'nivel', 'provavel', 'Ana: provável');
select is(pg_temp.cli('c1000000-0000-0000-0000-000000000002') -> 'pix' -> 0 ->> 'motivo', 'CPF/CNPJ da nota confere', 'Bruno: pelo CPF');
select is(pg_temp.cli('c1000000-0000-0000-0000-000000000004') -> 'pix' -> 0 ->> 'nivel', 'talvez', 'Daniela: talvez (duas Danielas em aberto)');
select ok(pg_temp.cli('c1000000-0000-0000-0000-000000000003') is null, 'Carla já tem baixa: nem entra');
select ok(pg_temp.cli('c1000000-0000-0000-0000-000000000006') is null, 'Eduardo: só o valor bate, não sugere');
select is((select (r ->> 'sem_pix')::int from _a), 1, 'conta quem está em aberto sem Pix possível');

-- primeiro nome do Pix = contato que paga de um único cliente em aberto → provável
select is(pg_temp.sug('900001') -> 'candidatos' -> 0 ->> 'cliente_id', 'c1000000-0000-0000-0000-000000000001', 'primeiro nome do contato que paga sugere Ana');
select is(pg_temp.sug('900001') -> 'candidatos' -> 0 ->> 'nivel', 'provavel', 'um só cliente em aberto com esse nome: provável');
-- CPF mascarado confere com o CPF da nota → provável
select is(pg_temp.sug('900003') -> 'candidatos' -> 0 ->> 'cliente_id', 'c1000000-0000-0000-0000-000000000002', 'CPF da nota sugere Bruno');
select is(pg_temp.sug('900003') -> 'candidatos' -> 0 ->> 'motivo', 'CPF/CNPJ da nota confere', 'motivo: CPF');
-- dois clientes em aberto com o mesmo primeiro nome → talvez, os dois; valor diferente (parcial) não impede
select is(jsonb_array_length(pg_temp.sug('900004') -> 'candidatos'), 2, 'Daniela: dois candidatos');
select is(pg_temp.sug('900004') -> 'candidatos' -> 0 ->> 'nivel', 'talvez', 'mais de um: talvez');
-- sem pista pelo nome: o valor sozinho não sugere ninguém
select is(jsonb_array_length(pg_temp.sug('900005') -> 'candidatos'), 0, 'só o valor não sugere');
-- Carla já pagou: não é candidata, mas a baixa do comprovante aparece
select is(jsonb_array_length(pg_temp.sug('900002') -> 'candidatos'), 0, 'quem já pagou não é sugerido');
select is(pg_temp.sug('900002') -> 'ja_baixado' -> 0 ->> 'cliente_id', 'c1000000-0000-0000-0000-000000000003', 'mostra a baixa do comprovante');

-- "É esta": liga sem criar pagamento e lembra o pagador
select ligar_baixa_extrato((select id from extrato_linha where documento = '900002'),
  ((pg_temp.sug('900002') -> 'ja_baixado' -> 0 ->> 'pagamento_id'))::uuid);
select is((select count(*)::int from pagamento where fatura_id = 'f1000000-0000-0000-0000-000000000003'), 1, 'não cria outro pagamento');
select is(saldo_fatura('f1000000-0000-0000-0000-000000000003'), 0::numeric, 'Carla segue quitada (sem crédito em dobro)');
select is((select cliente_id from extrato_regra where pessoa = '***.333.444-**|CARLA DOS SANTOS'),
          'c1000000-0000-0000-0000-000000000003'::uuid, 'lembra o pagador');

-- desfazer a ligação não estorna a baixa do comprovante
select desfazer_baixa_extrato((select id from extrato_linha where documento = '900002'));
select is(saldo_fatura('f1000000-0000-0000-0000-000000000003'), 0::numeric, 'desfazer só tira a ligação');

-- conciliar: pagador conhecido + uma baixa dele com esse valor → liga sozinho
select is(conciliar_extrato_clientes('2026-11-01'), 1, 'liga sozinho o Pix da Carla');
select is((select ja_existia from extrato_cliente where linha_id = (select id from extrato_linha where documento = '900002')),
          true, 'ligado à baixa que já existia');

-- a van não chama
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select conciliar_extrato_clientes('2026-11-01')$$, '42501', null, 'van não concilia');

select * from finish();
rollback;
