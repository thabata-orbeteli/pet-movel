-- U62 · Viagem do cliente fixo: cancela os agendados da ida até a véspera da volta (D-192), a projeção pula os dias, remover devolve
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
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

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- segundas-feiras a partir da próxima
create temporary table _d as
select (priv.hoje() + (8 - extract(isodow from priv.hoje())::int)) as m1,
       (select id from van where nome = 'Van 1') as van1,
       (select id from servico where nome = 'Banho') as banho,
       (select id from especie where nome = 'Cão') as cao;

insert into cliente (id, nome, cep) values ('c7000000-0000-0000-0000-000000000001', 'Cliente Viaja', '01001000');
insert into pet (id, cliente_id, nome, especie_id, porte)
values ('b7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000001', 'Bidu', (select cao from _d), 'P');
insert into recorrencia (id, cliente_id, frequencia, dia_semana, van_id, posicao, vigencia_inicio)
values ('d7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000001', 'semanal', 1, (select van1 from _d), 1, priv.hoje());
insert into recorrencia_item (recorrencia_id, pet_id, servico_id)
values ('d7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', (select banho from _d));
select projetar_agenda((select m1 + 21 from _d));
-- avulso no período (terça da 2ª semana)
insert into atendimento (id, data, van_id, cliente_id, ordem, origem)
select 'a7000000-0000-0000-0000-000000000001', m1 + 8, van1, 'c7000000-0000-0000-0000-000000000001', 5, 'manual' from _d;

create function pg_temp.ativos(p_de date, p_ate date) returns int language sql as $$
  select count(*)::int from atendimento
  where cliente_id = 'c7000000-0000-0000-0000-000000000001' and data between p_de and p_ate and situacao <> 'cancelado'
$$;

select is(pg_temp.ativos((select m1 from _d), (select m1 + 21 from _d)), 5, 'antes: 4 segundas + 1 avulso');
select throws_ok($$select registrar_viagem('c7000000-0000-0000-0000-000000000001', (select m1 + 7 from _d), (select m1 + 6 from _d))$$,
                 '22023', null, 'volta antes da ida recusada');
select throws_ok($$select registrar_viagem('c7000000-0000-0000-0000-000000000001', (select m1 + 7 from _d), (select m1 + 7 from _d))$$,
                 '22023', null, 'volta no mesmo dia da ida recusada');
select is(registrar_viagem('c7000000-0000-0000-0000-000000000001', (select m1 + 7 from _d), (select m1 + 14 from _d), 'praia'),
          2, 'viagem com ida na 2ª segunda e volta na 3ª cancela a 2ª segunda + o avulso');
select is(pg_temp.ativos((select m1 + 7 from _d), (select m1 + 13 from _d)), 0, 'nenhum atendimento ativo da ida até a véspera da volta');
select is(pg_temp.ativos((select m1 from _d), (select m1 from _d)) + pg_temp.ativos((select m1 + 14 from _d), (select m1 + 21 from _d)),
          3, 'fora do período continua, e o dia da volta tem banho');
select is((select count(*)::int from atendimento where cliente_id = 'c7000000-0000-0000-0000-000000000001'
            and situacao = 'cancelado' and motivo_cancelamento = 'Viagem do cliente'), 2, 'motivo "Viagem do cliente"');
select throws_ok($$select registrar_viagem('c7000000-0000-0000-0000-000000000001', (select m1 + 13 from _d), (select m1 + 20 from _d))$$,
                 '23P01', null, 'viagem sobreposta recusada');

-- além do horizonte: a projeção não cria o dia da viagem
select registrar_viagem('c7000000-0000-0000-0000-000000000001', (select m1 + 70 from _d), (select m1 + 71 from _d));
select projetar_agenda((select m1 + 77 from _d));
select is((select count(*)::int from atendimento where cliente_id = 'c7000000-0000-0000-0000-000000000001'
            and data = (select m1 + 70 from _d)), 0, 'projeção pula o dia da viagem');
select is((select count(*)::int from atendimento where cliente_id = 'c7000000-0000-0000-0000-000000000001'
            and data = (select m1 + 77 from _d)), 1, 'e projeta o dia seguinte da agenda');

-- van não lê nem anota
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from viagem_cliente), 0, 'van não lê viagem_cliente');
select throws_ok($$select registrar_viagem('c7000000-0000-0000-0000-000000000001', current_date + 200, current_date + 201)$$,
                 '42501', null, 'van não anota viagem');

-- remover devolve os dias
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(remover_viagem((select id from viagem_cliente where ida = (select m1 + 7 from _d))), 2, 'remover devolve 2 dias');
select is(pg_temp.ativos((select m1 + 7 from _d), (select m1 + 13 from _d)), 2, 'a segunda volta (projetada de novo) e o avulso volta a agendado');
select is((select count(*)::int from atendimento_item ai join atendimento a on a.id = ai.atendimento_id
            where a.cliente_id = 'c7000000-0000-0000-0000-000000000001' and a.data = (select m1 + 7 from _d)), 1,
          'o dia recriado vem com o pet e o serviço da agenda fixa');

select * from finish();
rollback;
