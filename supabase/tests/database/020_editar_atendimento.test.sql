-- R24 · "Editar este dia": editar_atendimento (reagendar, van, janela, pets e serviços) numa transação
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);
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

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Cond. A', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-000000000001', 'Cliente Um', 'c0000000-0000-0000-0000-000000000001', '1', '11'),
  ('c1000000-0000-0000-0000-000000000002', 'Cliente Dois', 'c0000000-0000-0000-0000-000000000001', '1', '12');
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Thor', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'Mel', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'Lulu', (select cao from _v), 'P');

-- Cliente Um: semanal às quartas na Van 1. Cliente Dois: semanal às quintas na Van 2.
select criar_recorrencia('c1000000-0000-0000-0000-000000000001',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 3, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje()),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))));
select criar_recorrencia('c1000000-0000-0000-0000-000000000002',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 4, 'van_id', (select van2 from _v), 'vigencia_inicio', priv.hoje()),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v))));

-- X = quarta do Cliente Um daqui a pelo menos 2 dias; Y = a quarta seguinte
create temporary table _x as
select id, data from atendimento
where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data >= priv.hoje() + 2 order by data limit 2;
create temporary table _a as select
  (select id from _x order by data limit 1) as x, (select data from _x order by data limit 1) as dx,
  (select id from _x order by data offset 1 limit 1) as y, (select data from _x order by data offset 1 limit 1) as dy;

-- reagenda X para a quinta (dx + 1), na Van 2, onde já está o Cliente Dois
select lives_ok(
  $$select editar_atendimento((select x from _a), jsonb_build_object('data', (select dx + 1 from _a), 'van_id', (select van2 from _v)))$$,
  'reagenda para outro dia e outra van');
select is((select (data, van_id, data_projetada)::text from atendimento where id = (select x from _a)),
          (select (dx + 1, van2, dx)::text from _a, _v), 'muda data e van e mantém a data projetada');
select ok((select alterado_manualmente from atendimento where id = (select x from _a)), 'marca o dia como alterado');
select ok((select ordem from atendimento where id = (select x from _a)) >
          (select max(ordem) from atendimento where data = (select dx + 1 from _a) and id <> (select x from _a)),
          'entra no fim da lista da van de destino');

select projetar_agenda();
select is((select count(*)::int from atendimento
           where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data = (select dx from _a)), 0,
          'projetar de novo não recria o dia antigo');
select is((select count(*)::int from atendimento
           where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data_projetada = (select dx from _a)), 1,
          'continua um atendimento só daquela quarta');

-- janela e itens
select lives_ok(
  $$select editar_atendimento((select x from _a), '{"janela_inicio": "09:00", "janela_fim": "10:30"}',
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000003', 'servico_id', (select banho from _v)),
                        jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000003', 'servico_id', (select banho from _v))))$$,
  'muda janela, pets e serviços');
select is((select (janela_inicio, janela_fim)::text from atendimento where id = (select x from _a)), '(09:00:00,10:30:00)', 'janela gravada');
select is((select array_agg(p.nome)::text from atendimento_item i join pet p on p.id = i.pet_id where i.atendimento_id = (select x from _a)),
          '{Mel}', 'itens trocados (repetido entra uma vez)');

-- recusas, sem gravar nada
select throws_ok($$select editar_atendimento((select x from _a), jsonb_build_object('data', priv.hoje() - 1))$$,
  '22023', 'Não dá para reagendar para um dia que já passou', 'dia no passado recusado em português');
select throws_ok($$select editar_atendimento((select y from _a), jsonb_build_object('data', (select dx + 1 from _a)))$$,
  '22023', 'O cliente já tem atendimento nesse dia', 'não põe o cliente duas vezes no mesmo dia');
select throws_ok(
  $$select editar_atendimento((select y from _a), '{}',
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v))))$$,
  '22023', 'O pet escolhido não é deste cliente', 'pet de outro cliente recusado');
select throws_ok($$select editar_atendimento((select y from _a), '{"janela_inicio": "10:00"}')$$,
  '22023', null, 'janela pela metade recusada');

update atendimento set situacao = 'cancelado' where id = (select y from _a);
select throws_ok($$select editar_atendimento((select y from _a), jsonb_build_object('data', (select dy + 1 from _a)))$$,
  '22023', 'Só dá para editar um atendimento que ainda não começou', 'só enquanto agendado');
select is((select data from atendimento where id = (select y from _a)), (select dy from _a), 'recusado não muda nada');

-- a van não edita
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select editar_atendimento((select x from _a), '{"janela_inicio": null, "janela_fim": null}')$$,
  null, null, 'a van não edita atendimento');

select * from finish();
rollback;
