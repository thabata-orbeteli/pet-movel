-- 0190–0192 · Ajustes do teste do Carlos (Thábata 16/12): nomes com maiúscula, WhatsApp de fora, dias de trabalho,
-- administrador que trabalha na van (sem custo) e juntar clientes repetidos.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

-- ---------------------------------------------------------------- 0190
select is(priv.nome_bonito('MARIA DA SILVA'), 'Maria da Silva', 'nome em maiúsculas vira Primeira Maiúscula, "da" minúsculo');
select is(priv.nome_bonito('joão ÁVILA t4'), 'João Ávila T4', 'acento certo e palavra com número em maiúsculas');
select is((select nome from servico where nome like 'Banho%' order by ordem limit 1) is not null, true, 'serviço de banho existe');
select lives_ok($$insert into prestador (empresa_id, nome, funcao, forma_pagamento, whatsapp)
                  values ('00000000-0000-0000-0000-000000000001', 'Fora', 'banhista', 'diaria', '+13055550100')$$,
                'WhatsApp de fora do Brasil é aceito');
select throws_ok($$insert into prestador (empresa_id, nome, funcao, forma_pagamento, whatsapp)
                  values ('00000000-0000-0000-0000-000000000001', 'Errado', 'banhista', 'diaria', '+551199')$$,
                 '23514', null, 'número brasileiro curto continua recusado');
select is((select dias_trabalho from empresa where id = '00000000-0000-0000-0000-000000000001'), '{1,2,3,4,5,6}'::smallint[],
          'empresa trabalha de segunda a sábado (padrão)');
-- datas relativas a hoje (hoje + 7, + 14) podem cair em domingo: daqui em diante todo dia é de trabalho
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}' where id = '00000000-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------- dados para o resto
insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
values ('d1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Domo Home', '09710000', 'Rua A', '1', 'Centro', 'São Bernardo do Campo');
insert into cliente (id, empresa_id, nome, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'thais', '09010000'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'THAIS', '09010000');
update cliente set condominio_id = 'd1000000-0000-0000-0000-000000000001', torre = 'T4', apto = '101'
where id in ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte) values
  ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Pet 1', (select id from especie where nome = 'Cão'), 'M'),
  ('be000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'pet 1', (select id from especie where nome = 'Cão'), 'M'),
  ('be000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'Mel', (select id from especie where nome = 'Cão'), 'P');
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, agenda, principal_paga, principal_agenda) values
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Thais', '+5511988881234', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'Thais', '+5511988881234', true, true, true, true),
  ('00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'Marido', '+5511977771234', true, false, false, false);
select is((select nome from cliente where id = 'c1000000-0000-0000-0000-000000000002'), 'Thais', 'nome do cliente ganha maiúscula ao salvar');

-- mesmo dia nos dois: o do repetido foi finalizado, o de quem fica é projetado intocado
insert into atendimento (id, empresa_id, data, data_projetada, van_id, cliente_id, ordem, origem) values
  ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', priv.hoje() + 7, priv.hoje() + 7,
   (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000001', 1, 'projetado'),
  ('a1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', priv.hoje() + 7, null,
   (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000002', 2, 'manual'),
  ('a1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', priv.hoje() + 14, null,
   (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000002', 2, 'manual');
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, origem) values
  ('00000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000002', (select id from servico order by ordem limit 1), 'agendado');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- ---------------------------------------------------------------- clientes_parecidos
select is((select count(*)::int from clientes_parecidos('Thaís', 'd1000000-0000-0000-0000-000000000001', 't4', '101', null, null, null)), 2,
          'cadastro novo com o mesmo nome e unidade acha os dois');
select is((select count(*)::int from clientes_parecidos('Outra Pessoa', null, null, null, null, null, '{+5511977771234}')), 1,
          'acha pelo WhatsApp de um contato');
select is((select count(*)::int from clientes_parecidos('Thais', 'd1000000-0000-0000-0000-000000000001', 'T4', '102', null, null, null)), 0,
          'outro apto não é repetido');

-- ---------------------------------------------------------------- juntar_clientes
select throws_ok($$select juntar_clientes('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001')$$,
                 '22023', null, 'não junta o cliente com ele mesmo');
select lives_ok($$select juntar_clientes('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002')$$,
                'junta os dois');
select is((select count(*)::int from cliente where nome = 'Thais'), 1, 'fica um cliente só');
select is((select array_agg(nome order by nome) from pet where cliente_id = 'c1000000-0000-0000-0000-000000000001'),
          '{Mel,"Pet 1"}'::text[], 'pet de mesmo nome vira um só; o outro pet vem junto');
select is((select pet_id from atendimento_item where atendimento_id = 'a1000000-0000-0000-0000-000000000002'),
          'be000000-0000-0000-0000-000000000001'::uuid, 'o serviço do atendimento passa para o pet que ficou');
select is((select count(*)::int from contato where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 2,
          'contato de mesmo WhatsApp não repete; o outro vem junto');
select is((select count(*)::int from contato where cliente_id = 'c1000000-0000-0000-0000-000000000001' and principal_paga), 1,
          'continua um só principal');
select is((select array_agg(id order by data) from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001'),
          '{a1000000-0000-0000-0000-000000000002,a1000000-0000-0000-0000-000000000003}'::uuid[],
          'no dia repetido sai o projetado que ninguém mexeu; os outros dias vêm junto');

-- ---------------------------------------------------------------- 0191: administrador na van
select lives_ok($$select definir_trabalho_admin('a0000000-0000-0000-0000-000000000001', '{motorista,banhista}')$$,
                'admin marca que pode ser motorista e banhista');
select is((select (ativo, sem_custo, funcoes) from prestador where usuario_id = 'a0000000-0000-0000-0000-000000000001'),
          (true, true, '{banhista,motorista}'::funcao_prestador[]), 'vira prestador ativo, sem custo, com as funções');
select lives_ok($$select definir_trabalho_admin('a0000000-0000-0000-0000-000000000001', '{}')$$, 'desmarca tudo');
select is((select ativo from prestador where usuario_id = 'a0000000-0000-0000-0000-000000000001'), false,
          'sem função, sai da escala (inativo)');

select * from finish();
rollback;
