-- Conta da empresa paga por Pix a um prestador: soma na nota dele, sem mexer no resto (Tata 02/01)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', nome, 'banhista', 'diaria'
from (values (1, 'Vale na virada'), (2, 'Só vale'), (3, 'Sem nota')) x(n, nome);
delete from escala where data in ('2026-12-26', '2027-01-02');

create function pg_temp.paga(p_n int, p_semana date, p_em timestamptz, p_valor numeric, p_total numeric) returns void language sql as $$
  insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, p_semana, p_em,
          'a0000000-0000-0000-0000-000000000001', jsonb_build_object('valor_diarias', 0, 'valor_horas', 0, 'comissoes', 0, 'vales', 0, 'extra', p_valor, 'ajuste', 0, 'total', p_total)) $$;
update prestador set emite_nf = false where id = 'f1000000-0000-0000-0000-000000000003';
create function pg_temp.vale(p_n int, p_data date, p_valor numeric, p_descontar date) returns void language sql as $$
  insert into vale (empresa_id, prestador_id, data, valor, origem, descontar_em)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, p_data, p_valor, 'carlos', p_descontar) $$;
create function pg_temp.nota(p_n int, p_mes date) returns numeric language sql as
  $$ select (x ->> 'total')::numeric from jsonb_array_elements(nf_do_mes(p_mes) -> 'pessoas') x
     where (x ->> 'prestador_id')::uuid = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into lancamento_financeiro (id, empresa_id, tipo, data, mes, descricao, valor, divisao, pago_em, categoria_id)
select ('f2000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', 'despesa', '2026-12-10', '2026-12-01', 'Conta ' || n, v, 'todas', p,
       (select id from categoria_gasto where codigo is distinct from 'das' and ativa limit 1)
from (values (1, 80, '2026-12-10'::date), (2, 45, '2026-12-11'::date)) x(n, v, p);
set local role authenticated;
select is((select (x ->> 'sem_nf')::boolean from jsonb_array_elements(pagamentos_contador('2026-12-01') -> 'linhas') x where x ->> 'descricao' = 'Conta 1'), true, 'antes: sem NF');
reset role;
select pg_temp.paga(1, '2026-11-30', '2026-12-05 10:00-03', 300, 300);
set local role authenticated;
select lives_ok($$ select definir_prestador_nota('f2000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001') $$, 'escolhe o prestador');
select is(pg_temp.nota(1, '2026-12-01'), 380::numeric, 'nota: semana 300 + conta 80');
select is((select (x ->> 'contas')::numeric from jsonb_array_elements(nf_do_mes('2026-12-01') -> 'pessoas') x), 80::numeric, 'a conta vem separada');
select is(pg_temp.nota(1, '2027-01-01'), null::numeric, 'só no mês em que foi paga');
select is((select x ->> 'nf' from jsonb_array_elements(pagamentos_contador('2026-12-01') -> 'linhas') x where x ->> 'descricao' = 'Conta 1'), 'Na nota de Vale na virada', 'contador: a nota é a do prestador');
select is((select congelado ->> 'total' from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000001'), '300', 'o pagamento da semana não muda');
select is((select valor from lancamento_financeiro where id = 'f2000000-0000-0000-0000-000000000001'), 80::numeric, 'a despesa não muda');
select definir_prestador_nota('f2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000002');
select is(pg_temp.nota(2, '2026-12-01'), 45::numeric, 'sem semana paga, só a conta: aparece na lista');
select throws_ok($$ select definir_prestador_nota('f2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000003') $$, '22023', 'Escolha um prestador que emite nota', 'quem não emite nota é recusado');
select definir_prestador_nota('f2000000-0000-0000-0000-000000000002', null);
select is(pg_temp.nota(2, '2026-12-01'), null::numeric, 'tirar o prestador tira da nota');
reset role;
update lancamento_financeiro set apagado_em = now(), motivo_apagado = 'teste', apagado_por = 'a0000000-0000-0000-0000-000000000001' where id = 'f2000000-0000-0000-0000-000000000001';
select is(pg_temp.nota(1, '2026-12-01'), 300::numeric, 'despesa apagada sai da nota');

-- a equipe da van não define nem lê
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
values ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'vanteste', 'Van', 'van', (select id from van limit 1));
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
set local role authenticated;
select throws_ok($$ select definir_prestador_nota('f2000000-0000-0000-0000-000000000002', null) $$, '42501', null, 'van não define');
select is((select count(*) from lancamento_financeiro), 0::bigint, 'van não lê despesa');
select * from finish();
rollback;
