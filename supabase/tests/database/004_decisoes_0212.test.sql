-- Migration 0004: restrições de endereço, contato, comissões padrão do pet e mês financeiro
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

create temporary table _e as select '00000000-0000-0000-0000-000000000001'::uuid as id;

-- ---------------------------------------------------------------- condomínio
select has_column('condominio', 'cep', 'condomínio tem CEP');
select has_column('condominio', 'rua', 'condomínio tem rua');
select has_column('condominio', 'numero', 'condomínio tem número');
select has_column('condominio', 'bairro', 'condomínio tem bairro');

select throws_ok(
  $$insert into condominio (empresa_id, nome) select id, 'Cond. sem CEP' from _e$$,
  '23514', null, 'condomínio novo sem CEP é recusado'
);

insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
values ('10000000-0000-0000-0000-000000000001', (select id from _e), 'Cond. Teste',
        '09750000', 'Rua A', '100', 'Centro', 'São Bernardo do Campo');

select throws_ok(
  $$insert into condominio (empresa_id, nome, cep) select id, 'Cond. CEP ruim', '09750-000' from _e$$,
  '23514', null, 'CEP do condomínio só aceita 8 dígitos'
);

-- ---------------------------------------------------------------- cliente
select throws_ok(
  $$insert into cliente (empresa_id, nome, rua, numero) select id, 'Casa sem CEP', 'Rua B', '1' from _e$$,
  '23514', null, 'cliente novo de casa sem CEP é recusado'
);

select lives_ok(
  $$insert into cliente (empresa_id, nome, cep, rua, numero) select id, 'Casa com CEP', '09750000', 'Rua B', '1' from _e$$,
  'cliente de casa com CEP é aceito'
);

select lives_ok(
  $$insert into cliente (empresa_id, nome, condominio_id, torre, apto)
    select id, 'Cliente de condomínio', '10000000-0000-0000-0000-000000000001', '1', '12' from _e$$,
  'cliente de condomínio usa o CEP do condomínio'
);

insert into cliente (id, empresa_id, nome, completar_endereco)
values ('20000000-0000-0000-0000-000000000001', (select id from _e), 'Migrado sem CEP', true);

select ok(
  (select completar_endereco from cliente where id = '20000000-0000-0000-0000-000000000001'),
  'cliente migrado sem CEP fica marcado para completar'
);

update cliente set cep = '09750001' where id = '20000000-0000-0000-0000-000000000001';
select ok(
  not (select completar_endereco from cliente where id = '20000000-0000-0000-0000-000000000001'),
  'ao receber CEP, a marca de completar sai sozinha'
);

select throws_ok(
  $$update cliente set cep = null where id = '20000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'não dá para tirar o CEP de um cliente de casa'
);

-- Usuário logado (API) não consegue marcar "completar" para fugir do CEP
set local request.jwt.claims = '{"sub":"99999999-0000-0000-0000-000000000001"}';
select throws_ok(
  $$insert into cliente (empresa_id, nome, completar_endereco) select id, 'Sem CEP pela API', true from _e$$,
  '23514', null, 'pela API, cliente novo não pode ser marcado para completar'
);
select throws_ok(
  $$update cliente set cep = null, completar_endereco = true where id = '20000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'pela API, não dá para tirar o CEP religando a marca'
);
select throws_ok(
  $$insert into condominio (empresa_id, nome, completar_endereco) select id, 'Cond. pela API', true from _e$$,
  '23514', null, 'pela API, condomínio novo não pode ser marcado para completar'
);
reset request.jwt.claims;

-- ---------------------------------------------------------------- contato
select has_column('contato', 'quem_e', 'contato tem "quem é"');
select is(
  enum_range(null::quem_e)::text[],
  array['dono','familiar','funcionaria','portaria','outro'],
  '"quem é" tem dono, familiar, funcionária, portaria e outro'
);

insert into contato (empresa_id, cliente_id, nome, whatsapp, leva_busca, principal_leva_busca, quem_e)
values ((select id from _e), '20000000-0000-0000-0000-000000000001', 'Maria', '+5511999990001', true, true, 'funcionaria');

select throws_ok(
  $$insert into contato (empresa_id, cliente_id, nome, whatsapp, leva_busca, principal_leva_busca)
    select id, '20000000-0000-0000-0000-000000000001', 'João', '+5511999990002', true, true from _e$$,
  '23505', null, 'só um principal de leva e busca por cliente'
);

select throws_ok(
  $$insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, principal_leva_busca)
    select id, '20000000-0000-0000-0000-000000000001', 'Pedro', '+5511999990003', true, true from _e$$,
  '23514', null, 'principal de leva e busca precisa ter o papel de leva e busca'
);

select lives_ok(
  $$insert into contato (empresa_id, cliente_id, nome, whatsapp, leva_busca)
    select id, '20000000-0000-0000-0000-000000000001', 'Ana', '+5511999990004', true from _e$$,
  'segundo contato de leva e busca, não principal, é aceito'
);

-- ---------------------------------------------------------------- pet_comissao_padrao
select hasnt_column('pet', 'comissoes_padrao', 'pet.comissoes_padrao saiu');

insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select '30000000-0000-0000-0000-000000000001', _e.id, '20000000-0000-0000-0000-000000000001', 'Thor', e.id, 'G'
from _e join especie e on e.empresa_id = _e.id and e.nome = 'Cão';

insert into pet_comissao_padrao (empresa_id, pet_id, tipo_comissao_id)
select _e.id, '30000000-0000-0000-0000-000000000001', t.id
from _e join tipo_comissao t on t.empresa_id = _e.id and t.nome = 'G';

select throws_ok(
  $$insert into pet_comissao_padrao (empresa_id, pet_id, tipo_comissao_id)
    select _e.id, '30000000-0000-0000-0000-000000000001', t.id
    from _e join tipo_comissao t on t.empresa_id = _e.id and t.nome = 'G'$$,
  '23505', null, 'a mesma comissão padrão não se repete no pet'
);

-- ---------------------------------------------------------------- mês financeiro
select throws_ok(
  $$insert into mes_financeiro (empresa_id, mes) select id, '2026-12-15' from _e$$,
  '23514', null, 'mês financeiro é sempre o dia 1'
);

insert into mes_financeiro (id, empresa_id, mes)
values ('40000000-0000-0000-0000-000000000001', (select id from _e), '2026-12-01');

select throws_ok(
  $$insert into mes_financeiro (empresa_id, mes) select id, '2026-12-01' from _e$$,
  '23505', null, 'um registro por mês'
);

select throws_ok(
  $$update mes_financeiro set situacao = 'fechado' where id = '40000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'mês fechado precisa de data de fechamento'
);

insert into mes_financeiro_van (empresa_id, mes_financeiro_id, van_id, faturamento_referencia)
select _e.id, '40000000-0000-0000-0000-000000000001', v.id, 30000
from _e join van v on v.empresa_id = _e.id and v.nome = 'Van 1';

select throws_ok(
  $$insert into mes_financeiro_van (empresa_id, mes_financeiro_id, van_id, faturamento_referencia)
    select _e.id, '40000000-0000-0000-0000-000000000001', v.id, 1
    from _e join van v on v.empresa_id = _e.id and v.nome = 'Van 1'$$,
  '23505', null, 'um faturamento de referência por van no mês'
);

select * from finish();
rollback;
