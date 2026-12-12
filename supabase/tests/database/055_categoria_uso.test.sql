-- T67 · Categorias das despesas do mês: onde aparece (van, mês, as duas) e a categoria fixa DAS
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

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

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from categoria_gasto where rotulo = 'Vans › Combustível') as gasolina,
  (select id from categoria_gasto where nome = 'Contador') as contador,
  (select id from categoria_gasto where codigo = 'das') as das;
grant select on _v to authenticated;

-- ================================================================ seed
select is((select uso from categoria_gasto where id = (select das from _v)), 'mes', 'DAS existe, fixa e só do mês');
select is((select uso from categoria_gasto where id = (select gasolina from _v)), 'ambos', 'categorias antigas aparecem nas duas');

-- ================================================================ Van 1
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is((select count(*) from categoria_gasto where uso = 'mes')::int, 0, 'a van não lê categoria só do mês');
select ok(exists (select 1 from categoria_gasto where rotulo = 'Vans › Combustível'), 'a van lê as categorias do caixa');
select ok(abrir_caixa(100, now()) is not null, 'abre o caixa');
select throws_ok($$select registrar_gasto('ee000000-0000-0000-0000-000000000001', 10, (select contador from _v), now())$$,
  '22023', 'Escolha a categoria do gasto', 'registrar_gasto recusa categoria só do mês');
select throws_ok($$select registrar_gasto('ee000000-0000-0000-0000-000000000002', 10, gen_random_uuid(), now())$$,
  '22023', 'Escolha a categoria do gasto', 'categoria inexistente dá a mesma mensagem');
select is(registrar_gasto('ee000000-0000-0000-0000-000000000003', 10, (select gasolina from _v), now()), 'aplicado',
  'categoria das duas vale no caixa');
-- sem política de escrita para a van, o update não acha linha
do $$ begin update categoria_gasto set uso = 'van' where rotulo = 'Vans › Combustível'; exception when insufficient_privilege then null; end $$;
select is((select uso from categoria_gasto where rotulo = 'Vans › Combustível'), 'ambos', 'a van não muda categoria');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select ok(exists (select 1 from categoria_gasto where codigo = 'das'), 'o admin lê as categorias do mês');
select ok(salvar_lancamento(null, priv.hoje(), priv.hoje(), (select contador from _v), 'Contador', 300, 'todas') is not null,
  'despesa do mês com categoria do mês');
select ok(salvar_lancamento(null, priv.hoje(), priv.hoje(), (select gasolina from _v), null, 50, 'uma', array[(select van1 from _v)]) is not null,
  'despesa do mês com categoria das duas');
update categoria_gasto set uso = 'van' where nome = 'Diversos';
select throws_ok($$select salvar_lancamento(null, priv.hoje(), priv.hoje(), (select id from categoria_gasto where nome = 'Diversos'), null, 50, 'todas')$$,
  '22023', 'Escolha a categoria', 'salvar_lancamento recusa categoria só da van');
select throws_ok($$update categoria_gasto set ativa = false where codigo = 'das'$$, '22023', 'A categoria DAS é fixa e não pode ser mudada',
  'DAS não desativa');
select throws_ok($$update categoria_gasto set nome = 'Imposto' where codigo = 'das'$$, '22023', 'A categoria DAS é fixa e não pode ser mudada',
  'DAS não muda de nome');
select throws_ok($$delete from categoria_gasto where codigo = 'das'$$, '22023', 'A categoria DAS é fixa e não pode ser apagada',
  'DAS não se apaga');

select * from finish();
rollback;
