-- U94 · Nome do pet pela raça (regra do banco igual à da tela)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

select is(priv.nome_curto_raca('Poodle Toy (Micro)'), 'Poodle Toy', 'nome curto tira o parêntese');
select is(priv.nome_curto_raca('Pug'), 'Pug', 'raça sem parêntese fica igual');
select ok(priv.nome_pet_generico('Pet 3', '00000000-0000-0000-0000-000000000001'), '"Pet 3" é genérico');
select ok(priv.nome_pet_generico(' SRD ', '00000000-0000-0000-0000-000000000001'), '"SRD" é genérico');
select ok(priv.nome_pet_generico('Schinauzer', '00000000-0000-0000-0000-000000000001'), 'nome do Pet Control é genérico');
select ok(priv.nome_pet_generico('salsicha', '00000000-0000-0000-0000-000000000001'), 'nome popular do parêntese é genérico');
select ok(priv.nome_pet_generico('poodle toy', '00000000-0000-0000-0000-000000000001'), 'nome de raça do app é genérico');
select ok(not priv.nome_pet_generico('Jack', '00000000-0000-0000-0000-000000000001')
          and not priv.nome_pet_generico('Thor', '00000000-0000-0000-0000-000000000001'), 'nome de verdade não é genérico (nem 1ª palavra de raça)');

select * from finish();
rollback;
