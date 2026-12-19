-- S06 · D-115.3: toque da van não gera linha no histórico; histórico guardado por 1 ano
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values
  ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A', '09010000');
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', priv.hoje(), id,
       'c1000000-0000-0000-0000-000000000001'
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';

create temporary table _antes as select coalesce(max(id), 0) as id from log_alteracao;
grant select on _antes to authenticated;

-- toques da van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_evento(gen_random_uuid(), 'a1000000-0000-0000-0000-000000000001', 'no_local', now()), 'aplicado', 'no local');
select is(registrar_evento(gen_random_uuid(), 'a1000000-0000-0000-0000-000000000001', 'iniciado', now()), 'aplicado', 'iniciado');
select is(registrar_evento(gen_random_uuid(), 'a1000000-0000-0000-0000-000000000001', 'avisar_carlos', now(), '{"motivo":"portão"}'),
          'aplicado', 'avisar o Carlos');
reset role;

select is((select count(*)::int from log_alteracao, _antes where log_alteracao.id > _antes.id), 0,
  'toque da van não gera linha no histórico (nem do evento nem das horas/situação do atendimento)');
select is((select count(*)::int from atendimento_evento where atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 3,
  'os toques ficam no atendimento');

-- mudança do Carlos continua no histórico
update atendimento set situacao = 'agendado' where id = 'a1000000-0000-0000-0000-000000000001';
select is((select count(*)::int from log_alteracao, _antes
            where log_alteracao.id > _antes.id and tabela = 'atendimento' and campo = 'situacao'), 1,
  'mudança feita fora de um toque continua no histórico');

-- limpeza de 1 ano
insert into log_alteracao (empresa_id, tabela, registro_id, operacao, quando) values
  ('00000000-0000-0000-0000-000000000001', 'teste', 'b0000000-0000-0000-0000-000000000001', 'INSERT', now() - interval '1 year 1 day'),
  ('00000000-0000-0000-0000-000000000001', 'teste', 'b0000000-0000-0000-0000-000000000002', 'INSERT', now() - interval '1 year' + interval '1 day');
select priv.limpar_historico();
select is((select array_agg(registro_id::text order by registro_id) from log_alteracao where tabela = 'teste'),
          array['b0000000-0000-0000-0000-000000000002'],
  'linha com mais de 1 ano some na limpeza; a mais nova fica');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select priv.limpar_historico()$$, '42501', null, 'ninguém logado roda a limpeza (nem o Carlos)');

select * from finish();
rollback;
