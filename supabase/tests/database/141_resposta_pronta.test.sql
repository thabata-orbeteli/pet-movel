-- Respostas prontas (0183): admin cadastra; título repetido ou texto vazio é recusado.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into resposta_pronta (titulo, texto) values ('Horários', 'Temos horário na terça e na quinta.');
select is((select texto from resposta_pronta where titulo = 'Horários'), 'Temos horário na terça e na quinta.', 'admin cadastra a resposta pronta');
select throws_ok($$insert into resposta_pronta (titulo, texto) values ('Horários', 'outro')$$, '23505', null, 'título repetido é recusado');
select throws_ok($$insert into resposta_pronta (titulo, texto) values ('Vazia', '   ')$$, '23514', null, 'texto vazio é recusado');

select * from finish();
rollback;
