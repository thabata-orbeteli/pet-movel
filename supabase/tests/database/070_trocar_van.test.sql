-- R68 · Trocar de van sem limite (D-034): "No local"/"Iniciado" e finalizado (com motivo) vão para outra van;
-- os toques ficam; a van nova passa a ver e a antiga não; no finalizado as comissões automáticas são refeitas
-- pela escala da van nova (as definidas à mão ficam) e o motivo fica registrado
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as v1,
  (select id from van where nome = 'Van 2') as v2,
  (select id from especie where nome = 'Cão') as cao,
  (select id from tipo_comissao where nome = 'Hidratação') as th,
  (select servico_id from tipo_comissao where nome = 'Hidratação') as hid;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;
-- banhista A na Van 1 e B na Van 2, as duas com hidratação liberada
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, 'banhista', 'diaria'
from _v, (values (1, 'Banhista A'), (2, 'Banhista B')) x(n, nome);
insert into prestador_comissao (empresa_id, prestador_id, tipo_comissao_id)
select emp, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, th from _v, generate_series(1, 2) n;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, priv.hoje(), v1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador from _v union all
select emp, priv.hoje(), v2, 'f1000000-0000-0000-0000-000000000002', 'banhista' from _v;

-- 1: iniciado na Van 1; 2: finalizado na Van 1 com hidratação feita
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_no_local, hora_iniciado, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001'::uuid, emp, priv.hoje(), v1, 'c1000000-0000-0000-0000-000000000001'::uuid, 1,
       'em_andamento'::situacao_atendimento, now() - interval '1 hour', now() - interval '50 minutes', null::timestamptz from _v union all
select 'a1000000-0000-0000-0000-000000000002', emp, priv.hoje(), v1, 'c1000000-0000-0000-0000-000000000001', 2,
       'finalizado', now() - interval '3 hours', now() - interval '170 minutes', now() - interval '2 hours' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
select emp, 'a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000001', hid, true from _v;
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select emp, i.id, 50, 50 from _v, atendimento_item i where i.atendimento_id = 'a1000000-0000-0000-0000-000000000002';
select priv.gravar_comissoes('a1000000-0000-0000-0000-000000000002');
select is((select prestador_id from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000002'),
          'f1000000-0000-0000-0000-000000000001'::uuid, 'antes: comissão da banhista da Van 1');

create function pg_temp.como(p_usuario text) returns void language sql as $$
  select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-0000-0000-00000000000%s","session_id":"e0000000-0000-0000-0000-00000000000%s"}', p_usuario, p_usuario), true)
$$;
set local role authenticated;

-- ================================================================ iniciado
select pg_temp.como('1');
select lives_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000001', (select v2 from _v), 1)$$,
                'mover "Iniciado" da Van 1 para a Van 2 é aceito');
select ok((select van_id = (select v2 from _v) and hora_no_local is not null and hora_iniciado is not null
           from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'está na Van 2 com os toques guardados');
select pg_temp.como('2');
select is((select count(*)::int from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 0,
          'a Van 1 não lê mais o atendimento');
select pg_temp.como('3');
select is((select count(*)::int from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 1,
          'a Van 2 passa a ler');
select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000001', (select v1 from _v), 1)$$, '42501', null,
                 'a van não troca de van');

-- ================================================================ finalizado
select pg_temp.como('1');
select throws_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v2 from _v), 1, '  ')$$, '22023',
                 'Diga o motivo para trocar de van um atendimento finalizado', 'finalizado sem motivo: recusado');
select lives_ok($$select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v2 from _v), 1, 'van quebrou')$$,
                'finalizado com motivo troca de van');
select is((select prestador_id from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000002'),
          'f1000000-0000-0000-0000-000000000002'::uuid, 'comissão refeita pela escala da Van 2');
select is((select motivo from atendimento_correcao where atendimento_id = 'a1000000-0000-0000-0000-000000000002'),
          'Trocou de van (Van 1 → Van 2): van quebrou', 'o motivo fica registrado');

-- comissão definida à mão fica ao voltar para a Van 1
select definir_comissao((select id from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000002'),
                        'f1000000-0000-0000-0000-000000000002', 7);
select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v1 from _v), 1, 'era na Van 1 mesmo');
select ok((select prestador_id = 'f1000000-0000-0000-0000-000000000002' and valor = 7
           from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000002'), 'a definida à mão fica');
reset role;
select is((select count(*)::int from aviso where tipo = 'comissao_conferir' and atendimento_id = 'a1000000-0000-0000-0000-000000000002'
           and texto like '%trocou de van%definida à mão (Hidratação)%'), 1, 'e o Carlos é avisado para conferir');
-- recebido no caixa da Van 1 e trocado para a Van 2: aviso para não cobrar de novo
insert into caixa_van (id, empresa_id, van_id, data) select 'cc000000-0000-0000-0000-000000000001', emp, v1, priv.hoje() from _v;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, cliente_id, recebimento_de, hora_celular)
select gen_random_uuid(), emp, 'cc000000-0000-0000-0000-000000000001', 'recebimento', 50,
       'c1000000-0000-0000-0000-000000000001', 'avulso', now() from _v;
set local role authenticated;
select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v2 from _v), 1, 'de novo');
reset role;
select is((select count(*)::int from aviso where tipo = 'recebimento_outra_van' and atendimento_id = 'a1000000-0000-0000-0000-000000000002'
           and texto like '%já tem recebimento no caixa da Van 1%'), 1, 'recebido na van antiga: aviso ao Carlos');
set local role authenticated;
select pg_temp.como('1');
select mover_atendimento('a1000000-0000-0000-0000-000000000002', (select v1 from _v), 1, 'volta');
reset role;
select results_eq($$select f.valor from _v, priv.faturamento_van(emp, priv.hoje()) f where f.van_id in (v1, v2) order by f.van_id = v2$$,
                  $$values (50::numeric), (0)$$, 'o faturamento por van acompanha (voltou para a Van 1)');

select * from finish();
rollback;
