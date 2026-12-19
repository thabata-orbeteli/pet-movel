-- T24 · Cancelar, reativar e mover pelo banco, com recusas em português
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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

create temporary table _v as select (select id from van where nome = 'Van 1') as v1, (select id from van where nome = 'Van 2') as v2;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A', '09010000');
-- 1 agendado, 2 em andamento (No local), 3 finalizado, 4 cancelado
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_no_local, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', priv.hoje(), v1,
       'c1000000-0000-0000-0000-000000000001', n, s::situacao_atendimento,
       case when n in (2, 3) then now() end, case when n = 3 then now() end
from _v, (values (1, 'agendado'), (2, 'em_andamento'), (3, 'finalizado'), (4, 'cancelado')) x(n, s);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok($$select cancelar_atendimento('a1000000-0000-0000-0000-000000000002')$$, '22023',
                 'Só dá para cancelar um atendimento que ainda não começou', 'em andamento não cancela');
select throws_ok($$select cancelar_atendimento('a1000000-0000-0000-0000-000000000003')$$, '22023',
                 'Só dá para cancelar um atendimento que ainda não começou', 'finalizado não cancela');
select lives_ok($$select cancelar_atendimento('a1000000-0000-0000-0000-000000000001')$$, 'agendado cancela');
select is((select situacao::text from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'cancelado', 'ficou cancelado');
select lives_ok($$select reativar_atendimento('a1000000-0000-0000-0000-000000000001')$$, 'cancelado reativa');
select throws_ok($$select reativar_atendimento('a1000000-0000-0000-0000-000000000003')$$, '22023',
                 'Só dá para reativar um atendimento cancelado', 'finalizado não reativa');

select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000004', (select v2 from _v), 1)$$, '22023',
                 'Atendimento cancelado não muda de lugar', 'cancelado não move');
select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000003', (select v1 from _v), 1)$$, '22023',
                 'Atendimento finalizado não muda de lugar na mesma van', 'finalizado não reordena na mesma van');
select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000003', (select v2 from _v), 1)$$, '22023',
                 'Diga o motivo para trocar de van um atendimento finalizado', 'finalizado só troca de van com motivo');
select lives_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v2 from _v), 1)$$,
                'já começou e troca de van (R68)');
select lives_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v2 from _v), 1)$$,
                'e reordena na van nova');
select lives_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000001', (select v2 from _v), 1)$$,
                'agendado troca de van');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select cancelar_atendimento('a1000000-0000-0000-0000-000000000002')$$, '42501', null, 'van não cancela');
select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v1 from _v), 2)$$, '42501', null,
                 'van não move');

select * from finish();
rollback;
