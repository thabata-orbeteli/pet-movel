-- R13 · Pet não aceita raça de outra espécie
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente', '09010000');
insert into raca (id, empresa_id, especie_id, nome, porte_padrao)
select 'f1000000-0000-0000-0000-000000000001', empresa_id, id, 'Raça de teste', 'P' from especie
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Gato';

select throws_ok(
  $$insert into pet (empresa_id, cliente_id, nome, especie_id, raca_id, porte)
    select '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Rex', id,
           'f1000000-0000-0000-0000-000000000001', 'P'
    from especie where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Cão'$$,
  '23503', null, 'cão com raça de gato é recusado'
);
select lives_ok(
  $$insert into pet (empresa_id, cliente_id, nome, especie_id, raca_id, porte)
    select '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Mimi', id,
           'f1000000-0000-0000-0000-000000000001', 'P'
    from especie where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Gato'$$,
  'gato com raça de gato é aceito'
);
select lives_ok(
  $$insert into pet (empresa_id, cliente_id, nome, especie_id, porte)
    select '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'SRD', id, 'M'
    from especie where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Cão'$$,
  'pet sem raça é aceito'
);

select * from finish();
rollback;
