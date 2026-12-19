-- 0195 · Cobrança antecipada (Thábata 16/12): só o que já foi feito; agendamentos depois de hoje não bloqueiam.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, origem, situacao) values
  ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', priv.hoje(),
   (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000001', 1, 'manual', 'agendado'),
  ('a1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', priv.hoje() + 3,
   (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000001', 1, 'manual', 'agendado');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok($$select antecipar_fatura('c1000000-0000-0000-0000-000000000001')$$, '22023', null,
                 'com atendimento de hoje ainda aberto, pede para finalizar antes');
reset role;
update atendimento set situacao = 'finalizado', hora_finalizado = now() where id = 'a1000000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$select antecipar_fatura('c1000000-0000-0000-0000-000000000001')$$, 'antecipa a cobrança do mês');
select is((select count(*)::int from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 1, 'cria a fatura do mês');
select is((select bloqueada from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'), false,
          'o agendamento depois de hoje não bloqueia');
select is((select antecipada_ate from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'), priv.hoje(), 'marca até quando');
select lives_ok($$select antecipar_fatura('c1000000-0000-0000-0000-000000000001')$$, 'pode antecipar de novo (mesma fatura)');

select * from finish();
rollback;
