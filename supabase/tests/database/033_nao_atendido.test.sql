-- R31 · "Não atendido": admin cancela em andamento com motivo; horas e eventos ficam
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);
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

insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A', '09010000');
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_no_local, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', priv.hoje(), id,
       'c1000000-0000-0000-0000-000000000001', s::situacao_atendimento, now(), case when n = 2 then now() end
from van, (values (1, 'em_andamento'), (2, 'finalizado')) x(n, s)
where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
insert into atendimento_evento (id, empresa_id, atendimento_id, tipo, hora_celular, resultado)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'no_local', now(), 'aplicado');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select marcar_nao_atendido('a1000000-0000-0000-0000-000000000001', 'x')$$, '42501', null, 'van não executa');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select marcar_nao_atendido('a1000000-0000-0000-0000-000000000001', ' ')$$, '22023', 'Diga o motivo', 'sem motivo recusa');
select throws_ok($$select marcar_nao_atendido('a1000000-0000-0000-0000-000000000002', 'x')$$, '22023',
                 'Atendimento finalizado não pode ser cancelado', 'finalizado recusa em português');
select lives_ok($$select marcar_nao_atendido('a1000000-0000-0000-0000-000000000001', 'Cliente não trouxe o pet')$$, 'em andamento vira não atendido');
reset role;
select ok((select situacao = 'cancelado' and hora_no_local is not null and motivo_cancelamento = 'Cliente não trouxe o pet'
             from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'cancelado com motivo; a hora da van fica');
select is((select count(*)::int from atendimento_evento where atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 1, 'evento da van fica');
select ok((select count(*) > 0 from log_alteracao where tabela = 'atendimento' and campo = 'motivo_cancelamento'
             and usuario_id = 'a0000000-0000-0000-0000-000000000001'), 'registro de quem marcou');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select lives_ok($$select reativar_atendimento('a1000000-0000-0000-0000-000000000001')$$, 'reativar o não atendido');
reset role;
select ok((select situacao = 'em_andamento' and motivo_cancelamento is null from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
          'com toque da van, reativar volta para em andamento e tira o motivo');

select * from finish();
rollback;
