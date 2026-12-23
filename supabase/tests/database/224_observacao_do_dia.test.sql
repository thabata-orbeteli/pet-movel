-- Observação só do dia (Thábata 23/12): grava no atendimento, não no cadastro; a van lê a dela e não escreve
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'), ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where nome = 'Van 1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
insert into cliente (id, nome, cep, recado_equipe) values ('c8000000-0000-0000-0000-000000000001', 'Ana', '09010000', 'Interfone 12');
insert into pet (id, cliente_id, especie_id, nome, porte)
select 'b8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', (select id from especie where nome = 'Cão'), 'Rex', 'P';

create temporary table _i as select jsonb_build_array(jsonb_build_object('pet_id', 'b8000000-0000-0000-0000-000000000001',
  'servico_id', (select id from servico where nome = 'Banho'))) as itens;
create temporary table _a as select criar_atendimento(jsonb_build_object('data', (now() at time zone 'America/Sao_Paulo')::date,
  'van_id', (select id from van where nome = 'Van 1'), 'cliente_id', 'c8000000-0000-0000-0000-000000000001',
  'observacao_dia', '  Entregar para a vizinha  '), (select itens from _i)) as id;

select is((select observacao_dia from atendimento where id = (select id from _a)), 'Entregar para a vizinha', 'grava no atendimento, sem espaços');
select is((select recado_equipe from cliente where nome = 'Ana'), 'Interfone 12', 'a observação fixa do cadastro não muda');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select observacao_dia from atendimento where id = (select id from _a)), 'Entregar para a vizinha', 'a van lê a do atendimento dela');
update atendimento set observacao_dia = 'x' where id = (select id from _a);
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select observacao_dia from atendimento where id = (select id from _a)), 'Entregar para a vizinha', 'a van não muda');

select lives_ok($$select editar_atendimento((select id from _a), '{"janela_inicio": "08:00", "janela_fim": "10:00"}')$$, 'editar outra coisa');
select is((select observacao_dia from atendimento where id = (select id from _a)), 'Entregar para a vizinha', 'sem a chave, a observação fica');
select lives_ok($$select editar_atendimento((select id from _a), '{"observacao_dia": "Chegar cedo"}')$$, 'editar a observação');
select is((select observacao_dia from atendimento where id = (select id from _a)), 'Chegar cedo', 'editada');
select editar_atendimento((select id from _a), '{"observacao_dia": " "}');
select is((select observacao_dia from atendimento where id = (select id from _a)), null, 'em branco apaga');

select * from finish();
rollback;
