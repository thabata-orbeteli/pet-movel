-- Nenhuma chave estrangeira cruza empresas
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

-- Toda FK simples (fora empresa_id) entre tabelas com empresa_id tem a irmã composta
select is(
  (select array_agg(c.conrelid::regclass::text || '.' || a.attname order by 1)
     from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and array_length(c.conkey, 1) = 1
      and c.connamespace = 'public'::regnamespace
      and a.attname <> 'empresa_id'
      and exists (select 1 from pg_attribute p where p.attrelid = c.confrelid and p.attname = 'empresa_id')
      and exists (select 1 from pg_attribute f where f.attrelid = c.conrelid and f.attname = 'empresa_id')
      and not exists (
        select 1 from pg_constraint c2
        join pg_attribute e on e.attrelid = c2.conrelid and e.attname = 'empresa_id'
        where c2.contype = 'f' and c2.conrelid = c.conrelid and c2.confrelid = c.confrelid
          and c2.conkey = array[c.conkey[1], e.attnum])),
  null,
  'toda FK entre tabelas da empresa obriga o pai a ser da mesma empresa'
);

insert into empresa (id, nome) values ('00000000-0000-0000-0000-000000000002', 'Outra empresa');
insert into cliente (id, empresa_id, nome, cep)
values ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'Cliente da outra', '01001000');

select throws_ok(
  $$insert into contato (empresa_id, cliente_id, nome, whatsapp, paga)
    values ('00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'X', '+5511999990009', true)$$,
  '23503', null, 'contato não aponta para cliente de outra empresa'
);

select throws_ok(
  $$insert into pet (empresa_id, cliente_id, nome, especie_id, porte)
    select '00000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'Rex', e.id, 'P'
    from especie e where e.empresa_id = '00000000-0000-0000-0000-000000000001' and e.nome = 'Cão'$$,
  '23503', null, 'pet não usa espécie de outra empresa'
);

select lives_ok(
  $$insert into contato (empresa_id, cliente_id, nome, whatsapp, paga)
    values ('00000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'Y', '+5511999990010', true)$$,
  'contato da mesma empresa é aceito'
);

select * from finish();
rollback;
