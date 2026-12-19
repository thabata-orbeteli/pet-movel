-- R35 · Comissão acompanha a correção da escala
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Hidratação') as hidra,
  (select id from servico where nome = 'Tosa da raça') as tosa,
  (select id from tipo_comissao where nome = 'Hidratação') as t_hidra,
  (select id from tipo_comissao where nome = 'Tosa da raça') as t_tosa,
  (select id from prestador where nome = 'José Bispo') as bispo,
  (select id from prestador where nome = 'Larissa') as larissa,
  (select id from prestador where nome = 'Leonardo') as leo,
  (select id from prestador where nome = 'Edemir') as edemir;
grant select on _v to authenticated;

-- Larissa com hidratação liberada a R$ 8; Bispo tem tudo (padrão)
insert into prestador_comissao (empresa_id, prestador_id, tipo_comissao_id, valor) select emp, larissa, t_hidra, 8 from _v;
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, priv.hoje(), van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
select emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', s, true
from _v, unnest(array[(select hidra from _v), (select tosa from _v)]) s;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, priv.hoje(), van1, leo, 'motorista'::funcao_prestador from _v union all
select emp, priv.hoje(), van1, bispo, 'tosador' from _v;
select priv.gravar_comissoes('a1000000-0000-0000-0000-000000000001');

create function pg_temp.com() returns text language sql as $$
  select string_agg(t.nome || ':' || coalesce(p.nome, 'pendente') || ':' || c.valor, ', ' order by t.nome)
  from comissao c join tipo_comissao t on t.id = c.tipo_comissao_id left join prestador p on p.id = c.prestador_id
  where c.atendimento_id = 'a1000000-0000-0000-0000-000000000001' $$;

select is(pg_temp.com(), 'Hidratação:José Bispo:5.00, Tosa da raça:José Bispo:25.00', 'antes: comissões do Bispo');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
-- o Carlos define à mão a tosa (fica com o Bispo, R$ 20)
select definir_comissao((select id from comissao where tipo_comissao_id = (select t_tosa from _v)), (select bispo from _v), 20);
-- a van disse que era a Larissa: o Carlos corrige a escala
select salvar_escala(priv.hoje(), (select van1 from _v), 'banho', (select larissa from _v));
reset role;

select is(pg_temp.com(), 'Hidratação:Larissa:8.00, Tosa da raça:José Bispo:20.00',
          'hidratação passa para a Larissa (valor próprio); a definida à mão não muda');
select is((select count(*)::int from aviso where tipo = 'comissoes_refeitas'), 0, 'sem aviso ao Carlos (Thábata 19/12: quem tem a comissão já está cadastrado)');
select ok((select count(*) > 0 from log_alteracao where tabela = 'comissao' and operacao = 'DELETE'), 'a troca fica no registro');

-- trocar o motorista não refaz nada
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_escala(priv.hoje(), (select van1 from _v), 'motorista', (select edemir from _v));
reset role;
select is((select count(*)::int from aviso where tipo = 'comissoes_refeitas'), 0, 'trocar o motorista não refaz comissões');

-- tirar a pessoa de banho e tosa: fica pendente
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_escala(priv.hoje(), (select van1 from _v), 'banho', null);
reset role;
select is(pg_temp.com(), 'Hidratação:pendente:5.00, Tosa da raça:José Bispo:20.00', 'sem ninguém de banho e tosa: pendente');
select is((select count(*)::int from aviso where tipo = 'comissoes_refeitas'), 0, 'continua sem aviso');

-- correção direta do Carlos na comissão conta como definida à mão
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update comissao set valor = 7 where tipo_comissao_id = (select t_hidra from _v);
reset role;
select ok((select definida_pelo_carlos from comissao where tipo_comissao_id = (select t_hidra from _v)), 'update direto do Carlos marca definida à mão');
select ok(not has_function_privilege('authenticated', 'priv.refazer_comissoes(date, uuid)', 'execute'), 'login não executa o refazer');

select * from finish();
rollback;
