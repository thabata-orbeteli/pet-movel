-- 20261222140000/140100 · U93: porte GG e portes por raça (Tata 22/12).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

select ok('GG' = any (enum_range(null::porte)::text[]), 'o porte GG existe');
select is((select porte_padrao::text from raca where nome = 'Chow Chow'), 'G', 'Chow Chow: G (pelo trabalho)');
select is((select porte_padrao::text from raca where nome = 'São Bernardo'), 'GG', 'São Bernardo: GG');
select is((select porte_padrao::text from raca r join especie e on e.id = r.especie_id where e.nome = 'Gato' and r.nome = 'Maine Coon'), 'G', 'gato grande: G');
select is((select porte_padrao::text || '/' || pelagem_padrao from raca where nome = 'Basenji'), 'P/Curta', 'raça nova: Basenji P, pelo curto');
select is((select porte_padrao::text from raca where nome = 'Border Collie'), 'M', 'Border Collie continua M');
select col_type_is('preco_servico', 'porte', 'porte', 'a grade de preços usa o mesmo porte (aceita GG)');

select * from finish();
rollback;
