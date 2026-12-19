-- T33 · Caixa da van: abrir, gastar, receber (com comparação), vale; idempotência; outra van; caixa fechado
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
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

-- Larissa na escala da Van 1 hoje (vale só para quem está na escala, R54)
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, priv.hoje(), van1, larissa, 'banhista' from _v;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- R60: o caixa nasce com o que sobrou no anterior; aqui, um caixa fechado há 5 dias com R$ 100
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, fechado_em, fechado_por, saldo_calculado, saldo_conferido, reposicao)
select '00000000-0000-0000-0000-000000000001', (select id from van where nome = 'Van 1'), priv.hoje() - 5, 100, now(),
       'a0000000-0000-0000-0000-000000000001', 100, 100, 0;

-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select ok(abrir_caixa(100, now()) is not null, 'abre o caixa com a emergência');
select is(abrir_caixa(999, now()), (select id from caixa_van where data = priv.hoje()), 'abrir de novo devolve o mesmo caixa');
select is((select saldo_inicial from caixa_van where data = priv.hoje()), 100.00::numeric(10,2), 'abrir de novo não muda o saldo inicial');

select is(registrar_gasto(pg_temp.m(1), 30.5, (select gasolina from _v), now(), null, 'Posto'), 'aplicado', 'gasto aplicado');
select is(registrar_gasto(pg_temp.m(1), 30.5, (select gasolina from _v), now()), 'repetido', 'reenvio do gasto é repetido');
select throws_ok($$select registrar_gasto(pg_temp.m(2), 10, (select gasolina from _v), now(), 'outra-empresa/van/x.jpg')$$,
                 '22023', 'Foto do cupom inválida', 'foto fora da pasta da própria van é recusada');
select throws_ok($$select registrar_gasto(pg_temp.m(2), 0.004, (select gasolina from _v), now())$$, '22023', 'Valor inválido',
                 'valor que arredonda para zero é recusado em português');
select throws_ok($$select registrar_gasto(pg_temp.m(2), 10, (select gasolina from _v), now(),
                   (select emp from _v)::text || '/' || (select id from van where nome = 'Van 2')::text || '/x.jpg')$$,
                 '22023', 'Foto do cupom inválida', 'foto na pasta de outra van é recusada');

-- recebimento de avulso: esperado 60
select is(registrar_recebimento(pg_temp.m(3), 'c1000000-0000-0000-0000-000000000001', 50, 'avulso', now()),
          '{"resultado": "diferente", "esperado": 60.00}'::jsonb, 'valor diferente do esperado: a van vê o esperado');
select is(registrar_recebimento(pg_temp.m(3), 'c1000000-0000-0000-0000-000000000001', 50, 'avulso', now()),
          '{"resultado": "repetido"}'::jsonb, 'reenvio do recebimento é repetido');
select is(registrar_recebimento(pg_temp.m(4), 'c1000000-0000-0000-0000-000000000001', 10, 'avulso', now()),
          '{"resultado": "aplicado"}'::jsonb, 'o resto (10) fecha o esperado: sem aviso');
select is(registrar_recebimento(pg_temp.m(5), 'c1000000-0000-0000-0000-000000000002', 80, 'fatura', now()),
          '{"resultado": "conferir"}'::jsonb, 'fatura de cliente fora da lista da van: a conferir (R61) (R54)');
select is(registrar_recebimento(pg_temp.m(8), 'c1000000-0000-0000-0000-000000000002', 0.01, 'avulso', now()),
          '{"resultado": "conferir"}'::jsonb, 'cliente do plano como "avulso": a conferir (R61) sem revelar valor (R54)');

select is(registrar_vale(pg_temp.m(6), (select larissa from _v), 20, now()), 'aplicado', 'vale aplicado');
select is(saldo_caixa((select id from caixa_van where data = priv.hoje())), 189.51::numeric,
          'saldo: 100 − 30,50 + 50 + 10 + 80 + 0,01 (a conferir, R61) − 20');
select is((select count(*)::int from movimento_caixa), 6, 'reenvios não duplicaram');

-- ================================================================ Van 2
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is((select count(*)::int from caixa_van) + (select count(*)::int from movimento_caixa), 0, 'Van 2 não lê o caixa da Van 1');
select throws_ok($$select registrar_gasto(pg_temp.m(1), 30.5, (select gasolina from _v), now())$$, '22023',
                 'Movimento não encontrado', 'id de movimento da Van 1 não vira "repetido" para a Van 2');
select throws_ok($$select fechar_caixa((select id from caixa_van limit 1), 0)$$, '42501', null, 'van não fecha caixa');
-- a Van 2 recebendo "avulso" da cliente atendida pela Van 1 não descobre o valor (esperado 0 nesta van)
select is(registrar_recebimento(pg_temp.m(20), 'c1000000-0000-0000-0000-000000000001', 5, 'avulso', now()),
          '{"resultado": "conferir"}'::jsonb, 'outra van não recebe nem descobre o valor de atendimento alheio');
select registrar_gasto(pg_temp.m(21), 5, (select gasolina from _v), now());
select is((select saldo_inicial from caixa_van where data = priv.hoje()), 0.00::numeric(10,2),
          'movimento sem caixa aberto abre o caixa do dia com emergência 0');

-- ================================================================ admin
reset role;
select is((select count(*)::int from aviso where tipo = 'recebimento_diferente' and texto like 'Van 1%'), 1, 'diferença gera um aviso para o Carlos');
select ok((select texto like '%esperado R$ 60,00, recebido R$ 50,00%' from aviso where tipo = 'recebimento_diferente' and texto like 'Van 1%'),
          'aviso com esperado e recebido');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select abrir_caixa(10)$$, '42501', null, 'admin não abre caixa pela função da van');
select lives_ok($$select fechar_caixa((select id from caixa_van where data = priv.hoje() and van_id = (select van1 from _v)), 189.51, 30, 'ok')$$, 'Carlos fecha o caixa');
select is((select saldo_calculado from caixa_van where data = priv.hoje() and van_id = (select van1 from _v)), 189.51::numeric(10,2),
          'o fechamento guarda o saldo calculado');

-- caixa fechado recusa movimento
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_gasto(pg_temp.m(7), 10, (select gasolina from _v), now()), 'apos_fechamento', 'caixa fechado: movimento guardado depois do fechamento (R36)');
select is(registrar_gasto(pg_temp.m(1), 30.5, (select gasolina from _v), now()), 'repetido', 'reenvio de movimento já gravado continua "repetido"');
select is((select count(*)::int from movimento_caixa), 7, 'a van lê os movimentos do próprio caixa (o de depois do fechamento entrou)');
reset role;
select is((select count(*)::int from aviso where tipo = 'caixa_fechado'), 1, 'o Carlos é avisado do movimento depois do fechamento');

select * from finish();
rollback;
