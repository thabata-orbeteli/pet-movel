-- preco_vigente em 2 níveis (pet → tabela; 130002), vigência e reajuste
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- Cenário: Shih Tzu (P), cliente com 2 pets (Thor e Lulu), serviço Banho
create temporary table _ids (chave text primary key, id uuid);
insert into _ids
select 'banho', id from servico where nome = 'Banho' union all
select 'cao', id from especie where nome = 'Cão' union all
select 'shih', id from raca where nome = 'Shih Tzu';

select is((select count(*)::int from _ids), 3, 'seed tem Banho, Cão e Shih Tzu');

insert into cliente (id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', 'Priscila', '09010000');
insert into pet (id, cliente_id, nome, especie_id, raca_id, porte)
select 'b0000000-0000-0000-0000-000000000001'::uuid, 'c1000000-0000-0000-0000-000000000001'::uuid, 'Thor',
       (select id from _ids where chave = 'cao'), (select id from _ids where chave = 'shih'), 'P'::porte
union all
select 'b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 'Lulu',
       (select id from _ids where chave = 'cao'), (select id from _ids where chave = 'shih'), 'P';

create function pg_temp.preco(p_pet text, p_data date) returns numeric language sql as $$
  select public.preco_vigente(p_pet::uuid, (select id from _ids where chave = 'banho'), p_data)
$$;

insert into tabela_preco (id, nome, vigencia_inicio) values ('d0000000-0000-0000-0000-000000000001', 'Tabela 2026', '2026-01-01');
insert into preco_servico (tabela_preco_id, servico_id, especie_id, porte, valor)
select 'd0000000-0000-0000-0000-000000000001', (select id from _ids where chave = 'banho'), (select id from _ids where chave = 'cao'), p, v
from (values ('P'::porte, 85.00), ('M', 100.00), ('G', 130.00)) x(p, v);

select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', '2026-12-02'), 85.00, '4. tabela por espécie e porte');
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', '2025-12-31'), null::numeric, 'antes da primeira tabela não há preço');

-- 130002: dois níveis só (preço do pet → tabela); preço de raça e preço do cliente saíram
select throws_ok($$insert into preco_raca (raca_id, servico_id, valor, vigencia_inicio)
  values ((select id from _ids where chave = 'shih'), (select id from _ids where chave = 'banho'), 90, '2026-06-01')$$,
  '23514', null, 'preço de raça não é mais aceito');
select throws_ok($$insert into preco_cliente (cliente_id, servico_id, valor)
  values ('c1000000-0000-0000-0000-000000000001', (select id from _ids where chave = 'banho'), 75)$$,
  '23514', null, 'preço do cliente (sem pet) não é mais aceito');
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', '2026-05-31'), 85.00, 'sem preço do pet: tabela');

insert into preco_cliente (cliente_id, pet_id, servico_id, valor)
values ('c1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', (select id from _ids where chave = 'banho'), 70);
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', '2026-12-02'), 70.00, '1. preço do pet vence a tabela');
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000002', '2026-12-02'), 85.00, 'o outro pet continua com a tabela');
update preco_cliente set desde = '2026-12-10';
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', '2026-12-09'), 85.00, 'antes do "desde" do preço do pet: tabela');
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', '2026-12-10'), 70.00, 'a partir do "desde": preço do pet');

-- Reajuste de 10% daqui a 30 dias (datas relativas: o teste não vence)
create temporary table _d as select current_date + 30 as inicio;
delete from preco_cliente;
select throws_ok($$select criar_reajuste('Atrasado', current_date - 1, 10)$$, '22023', null,
  'reajuste com data no passado é recusado quando já existe tabela');
select lives_ok($$select criar_reajuste('Reajuste', (select inicio from _d), 10)$$, 'admin cria reajuste');
select is(
  (select array_agg(valor order by valor) from preco_servico ps join tabela_preco tp on tp.id = ps.tabela_preco_id
    where tp.vigencia_inicio = (select inicio from _d)),
  array[93.50, 110.00, 143.00]::numeric[], 'tabela nova copiada com +10%'
);
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', (select inicio + 1 from _d)), 93.50, 'na data, vale a tabela nova');
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', (select inicio - 1 from _d)), 85.00, 'até a data, vale a tabela antiga');

-- Preço apagado na tabela nova não volta da tabela antiga
delete from preco_servico ps using tabela_preco tp
 where tp.id = ps.tabela_preco_id and tp.vigencia_inicio = (select inicio from _d) and ps.porte = 'P';
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', (select inicio + 31 from _d)), null::numeric,
  'sem preço na tabela vigente = sem preço (não usa a tabela antiga)');
select is(pg_temp.preco('b0000000-0000-0000-0000-000000000001', (select inicio - 1 from _d)), 85.00,
  'na data da tabela antiga, vale a antiga');

reset role;
select * from finish();
rollback;
