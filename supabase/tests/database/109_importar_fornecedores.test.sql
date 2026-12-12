-- D-159 · Fornecedores por planilha: cria os novos, completa CNPJ e categoria vazios (por nome ou CNPJ), não troca o
-- que já tem, recusa categoria que não existe e CNPJ inválido, só o administrador
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
insert into fornecedor (empresa_id, nome, cnpj) values
  ('00000000-0000-0000-0000-000000000001', 'Loja Exemplo Pecas', null),
  ('00000000-0000-0000-0000-000000000001', 'Posto Exemplo', '11222333000144');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is(importar_fornecedores('[
  {"nome": "Oficina Exemplo", "cnpj": "12.345.678/0001-99", "categoria": "vans > manutenção"},
  {"nome": "LOJA EXEMPLO PECAS", "cnpj": "98.765.432/0001-10", "categoria": "Vans › Manutenção"},
  {"nome": "Posto com outro nome", "cnpj": "11222333000144", "categoria": "Vans › Combustível"},
  {"nome": "Posto Exemplo", "cnpj": "55666777000188"}
]'::jsonb), '{"novos": 1, "atualizados": 2, "iguais": 1}'::jsonb, 'um novo, dois completados, um igual');
select is((select cnpj from fornecedor where nome = 'Oficina Exemplo'), '12345678000199', 'novo com CNPJ');
select is((select c.rotulo from fornecedor f join categoria_gasto c on c.id = f.categoria_id where f.nome = 'Oficina Exemplo'),
          'Vans › Manutenção', 'categoria por "grupo > nome", sem diferença de maiúsculas');
select is((select cnpj from fornecedor where nome = 'Loja Exemplo Pecas'), '98765432000110', 'mesmo nome: CNPJ vazio completado');
select is((select c.nome from fornecedor f join categoria_gasto c on c.id = f.categoria_id where f.nome = 'Posto Exemplo'),
          'Combustível', 'mesmo CNPJ: categoria completada, nome não muda');
select is((select cnpj from fornecedor where nome = 'Posto Exemplo'), '11222333000144', 'CNPJ que já tinha não muda');
select throws_ok($$select importar_fornecedores('[{"nome": "X", "categoria": "Não existe"}]'::jsonb)$$,
  '22023', 'Categoria não encontrada: Não existe (X)', 'categoria que não existe é recusada');
select throws_ok($$select importar_fornecedores('[{"nome": "W", "categoria": "Manutenção"}]'::jsonb)$$,
  '22023', 'Categoria não encontrada: Manutenção (W)', 'nome que existe em mais de um grupo precisa do grupo');
select lives_ok($$select importar_fornecedores('[{"nome": "V", "categoria": "contador"}]'::jsonb)$$, 'nome que não se repete vale sozinho');
select throws_ok($$select importar_fornecedores('[{"nome": "Y", "cnpj": "123"}]'::jsonb)$$,
  '22023', 'CNPJ ou CPF inválido: Y', 'CNPJ inválido é recusado');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select importar_fornecedores('[{"nome": "Z"}]'::jsonb)$$, '42501', 'Sem permissão', 'van não importa');

select * from finish();
rollback;
