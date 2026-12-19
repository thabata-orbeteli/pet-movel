-- R25 · criar_atendimento, encaixar_pedido e salvar_escala numa transação; pedido encaixado tem destino
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);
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
  (select id from especie where nome = 'Cão') as cao,
  priv.hoje() + 3 as dia;

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Cond. A', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-000000000001', 'Cliente Um', 'c0000000-0000-0000-0000-000000000001', '1', '11'),
  ('c1000000-0000-0000-0000-000000000002', 'Cliente Dois', 'c0000000-0000-0000-0000-000000000001', '1', '12');
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Thor', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'Lulu', (select cao from _v), 'P');
insert into prestador (id, nome, funcao, forma_pagamento) values
  ('f0000000-0000-0000-0000-000000000001', 'Rubens', 'motorista', 'diaria'),
  ('f0000000-0000-0000-0000-000000000002', 'Leonardo', 'tosador', 'diaria'),
  ('f0000000-0000-0000-0000-000000000003', 'Angélica', 'banhista', 'diaria');

-- ================================================================ criar_atendimento
create temporary table _a (id uuid);
insert into _a select criar_atendimento(
  jsonb_build_object('data', (select dia from _v), 'van_id', (select van1 from _v), 'cliente_id', 'c1000000-0000-0000-0000-000000000001'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v)),
                    jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))));
select is((select (origem, ordem)::text from atendimento where id = (select id from _a)), '(manual,1)', 'avulso manual no fim da lista');
select is((select count(*)::int from atendimento_item where atendimento_id = (select id from _a)), 1, 'item repetido entra uma vez');
create temporary table _b as select criar_atendimento(
  jsonb_build_object('data', (select dia from _v), 'van_id', (select van1 from _v), 'cliente_id', 'c1000000-0000-0000-0000-000000000002'),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v)))) as id;
select is((select ordem from atendimento where id = (select id from _b)), 2, 'o segundo entra depois do primeiro');

select throws_ok(
  $$select criar_atendimento(
      jsonb_build_object('data', (select dia from _v), 'van_id', (select van2 from _v), 'cliente_id', 'c1000000-0000-0000-0000-000000000001'),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000002', 'servico_id', (select banho from _v))))$$,
  '22023', 'O pet escolhido não é deste cliente', 'pet de outro cliente recusado');
select throws_ok(
  $$select criar_atendimento(
      jsonb_build_object('data', (select dia from _v), 'van_id', (select van2 from _v), 'cliente_id', 'c1000000-0000-0000-0000-000000000001'),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', gen_random_uuid())))$$,
  '23503', null, 'falha no meio (serviço inexistente)');
select is((select count(*)::int from atendimento where van_id = (select van2 from _v)), 0, 'a falha no meio não deixa atendimento vazio');
select throws_ok(
  $$select criar_atendimento(jsonb_build_object('data', (select dia from _v), 'van_id', (select van2 from _v),
      'cliente_id', 'c1000000-0000-0000-0000-000000000001'), '[]')$$,
  '22023', 'Escolha pelo menos um pet e um serviço', 'sem itens recusado');

-- ================================================================ encaixar_pedido
insert into pedido_encaixe (id, cliente_id, pedido) values
  ('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'banho semana que vem'),
  ('d1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'quer ser fixo'),
  ('d1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 'vai falhar');

select ok(encaixar_pedido('d1000000-0000-0000-0000-000000000001', 'unica',
  jsonb_build_object('data', (select dia from _v), 'van_id', (select van2 from _v)),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))
  is not null, 'encaixa só uma vez');
select is((select (p.situacao, a.origem, a.cliente_id)::text from pedido_encaixe p join atendimento a on a.id = p.atendimento_id
           where p.id = 'd1000000-0000-0000-0000-000000000001'),
          '(encaixado,encaixe,c1000000-0000-0000-0000-000000000001)', 'pedido encaixado aponta para o atendimento do cliente');

select ok(encaixar_pedido('d1000000-0000-0000-0000-000000000002', 'fixo',
  jsonb_build_object('frequencia', 'semanal', 'dia_semana', 2, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje()),
  jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))
  is not null, 'encaixa como fixo');
select ok((select p.situacao = 'encaixado' and r.cliente_id = p.cliente_id
           and exists (select 1 from atendimento a where a.recorrencia_id = r.id)
           from pedido_encaixe p join recorrencia r on r.id = p.recorrencia_id
           where p.id = 'd1000000-0000-0000-0000-000000000002'), 'fixo vira posição projetada e o pedido aponta para ela');

select throws_ok(
  $$select encaixar_pedido('d1000000-0000-0000-0000-000000000001', 'unica',
      jsonb_build_object('data', (select dia from _v), 'van_id', (select van2 from _v)),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))$$,
  '22023', 'Este pedido já foi encaixado ou cancelado', 'não encaixa duas vezes');

select throws_ok(
  $$select encaixar_pedido('d1000000-0000-0000-0000-000000000003', 'fixo',
      jsonb_build_object('frequencia', 'semanal', 'dia_semana', 5, 'van_id', (select van1 from _v), 'vigencia_inicio', priv.hoje() - 1),
      jsonb_build_array(jsonb_build_object('pet_id', 'b0000000-0000-0000-0000-000000000001', 'servico_id', (select banho from _v))))$$,
  '22023', 'A data de início não pode ser no passado', 'fixo com data no passado recusado');
select is((select situacao::text from pedido_encaixe where id = 'd1000000-0000-0000-0000-000000000003'), 'aberto',
          'a falha deixa o pedido aberto');
select is((select count(*)::int from recorrencia where dia_semana = 5), 0, 'e nenhuma posição pela metade');

select throws_ok($$update pedido_encaixe set situacao = 'encaixado' where id = 'd1000000-0000-0000-0000-000000000003'$$,
  '23514', null, 'encaixado sem atendimento nem posição é recusado');
select throws_ok($$update pedido_encaixe set situacao = 'cancelado' where id = 'd1000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'cancelado não pode apontar para atendimento');

-- ================================================================ salvar_escala
select lives_ok($$select salvar_escala((select dia from _v), (select van1 from _v), 'motorista', 'f0000000-0000-0000-0000-000000000001')$$,
  'põe o motorista');
select lives_ok($$select salvar_escala((select dia from _v), (select van1 from _v), 'banho', 'f0000000-0000-0000-0000-000000000002')$$,
  'põe a pessoa de banho e tosa');
update escala set confirmado_em = now() where data = (select dia from _v);
select is((select array_agg((p.nome, e.funcao)::text order by p.nome) from escala e join prestador p on p.id = e.prestador_id
           where e.data = (select dia from _v) and e.van_id = (select van1 from _v))::text,
          '{"(Leonardo,tosador)","(Rubens,motorista)"}', 'escala com função de cada um');

-- Leonardo vai para a Van 2: sai da Van 1; Angélica entra no lugar dele na Van 1 e a confirmação cai
select salvar_escala((select dia from _v), (select van2 from _v), 'banho', 'f0000000-0000-0000-0000-000000000002');
select salvar_escala((select dia from _v), (select van1 from _v), 'banho', 'f0000000-0000-0000-0000-000000000003');
select is((select array_agg((p.nome, v.nome, e.confirmado_em is null)::text order by p.nome)
           from escala e join prestador p on p.id = e.prestador_id join van v on v.id = e.van_id
           where e.data = (select dia from _v))::text,
          '{"(Angélica,\"Van 1\",t)","(Leonardo,\"Van 2\",t)","(Rubens,\"Van 1\",t)"}',
          'a pessoa sai da outra van; trocar apaga a confirmação; a van inteira perde a confirmação (T20)');

-- motorista no lugar de banho vira banhista; tirar a pessoa
select salvar_escala((select dia from _v), (select van2 from _v), 'banho', 'f0000000-0000-0000-0000-000000000001');
select is((select funcao::text from escala where data = (select dia from _v) and prestador_id = 'f0000000-0000-0000-0000-000000000001'),
          'banhista', 'motorista no lugar de banho e tosa entra como banhista');
select salvar_escala((select dia from _v), (select van1 from _v), 'banho', null);
select is((select count(*)::int from escala where data = (select dia from _v) and van_id = (select van1 from _v)), 0,
          'tirar a pessoa apaga o lugar (o motorista tinha ido para a Van 2)');

-- a van não grava por estas funções
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select salvar_escala((select dia from _v), (select van1 from _v), 'motorista', 'f0000000-0000-0000-0000-000000000001')$$,
  null, null, 'a van não mexe na escala');

select * from finish();
rollback;
