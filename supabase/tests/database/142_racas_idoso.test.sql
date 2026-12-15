-- U66 · Raças com nome oficial e variações de tamanho; pet idoso
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

select is((select count(*)::int from raca r join especie e on e.id = r.especie_id
            where r.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão'
              and r.nome in ('Poodle Toy (Micro)', 'Poodle Anão (Mini)', 'Poodle Médio', 'Poodle Gigante (Standard)')),
          4, 'Poodle tem os quatro tamanhos');
select is((select porte_padrao::text from raca where empresa_id = '00000000-0000-0000-0000-000000000001'
            and nome = 'Collie Pelo Longo'), 'G', 'Collie Pelo Longo entra como G');
select is((select count(*)::int from raca r join especie e on e.id = r.especie_id
            where r.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Gato'
              and r.nome = 'Exótico de Pelo Curto (Exótico)'), 1, 'gato Exótico na lista');

insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000142', '00000000-0000-0000-0000-000000000001', 'Cliente', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'a1000000-0000-0000-0000-000000000142', empresa_id, 'c1000000-0000-0000-0000-000000000142', 'Rex', id, 'M'
from especie where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Cão';
select is((select idoso from pet where id = 'a1000000-0000-0000-0000-000000000142'), false, 'pet novo não nasce idoso');

select * from finish();
rollback;
