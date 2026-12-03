-- T66 · Despesas do mês: lançamento com divisão entre as vans
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(29);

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
  (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1) as cat;
grant select on _v to authenticated;

create function pg_temp.rateio(p_id uuid) returns table (van text, valor numeric) language sql as $$
  select vn.nome, r.valor from lancamento_rateio r join van vn on vn.id = r.van_id where r.lancamento_id = p_id order by vn.nome $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- ================================================================ divisões
create temporary table _l (nome text, id uuid);
insert into _l select 'tres', salvar_lancamento(null, '2026-12-02', '2026-12-15', cat, 'Contador', 100, 'todas') from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'tres'))$$,
                  $$values ('Van 1'::text, 33.34::numeric), ('Van 2', 33.33), ('Van 3', 33.33)$$,
                  'R$ 100 pelas 3 vans = 33,34 + 33,33 + 33,33');
select is((select mes from lancamento_financeiro where id = (select id from _l where nome = 'tres')), '2026-12-01'::date,
          'mês de referência guardado no dia 1');
select is((select lancado_por from lancamento_financeiro where id = (select id from _l where nome = 'tres')),
          'a0000000-0000-0000-0000-000000000001'::uuid, 'guarda quem lançou');

insert into _l select 'duas', salvar_lancamento(null, '2026-12-03', '2026-12-01', cat, null, 100.01, 'duas', array[van3, van2]) from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'duas'))$$,
                  $$values ('Van 2'::text, 50.01::numeric), ('Van 3', 50.00)$$,
                  'duas vans igualmente (centavo na primeira em ordem de nome)');

insert into _l select 'uma', salvar_lancamento(null, '2026-12-03', '2026-12-01', cat, 'Pneu', 480, 'uma', array[van2]) from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'uma'))$$,
                  $$values ('Van 2'::text, 480::numeric)$$, 'uma van leva tudo');

insert into _l select 'por_van', salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, 'Seguro', 300, 'por_van',
                                                  array[van1, van2, van3], array[150, 100, 50]::numeric[]) from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'por_van'))$$,
                  $$values ('Van 1'::text, 150::numeric), ('Van 2', 100), ('Van 3', 50)$$, 'valor específico por van');

select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 300, 'por_van',
                                            array[van1, van2], array[150, 100]::numeric[]) from _v$$,
                 '22023', 'Os valores por van somam R$ 250,00, diferente do total R$ 300,00',
                 'valores por van que não somam o total são recusados');
select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 100, 'duas', array[van1, van1]) from _v$$,
                 '22023', 'Escolha vans diferentes desta empresa', 'duas vans repetidas recusadas');
select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 100, 'uma', null) from _v$$,
                 '22023', 'Escolha uma van', 'uma van sem van recusada');

insert into _l select 'cent', salvar_lancamento(null, '2026-12-05', '2026-12-01', cat, null, 100.01, 'todas') from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'cent'))$$,
                  $$values ('Van 1'::text, 33.35::numeric), ('Van 2', 33.33), ('Van 3', 33.33)$$,
                  'R$ 100,01 pelas 3: a sobra inteira na primeira van');
select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 'NaN', 'todas') from _v$$,
                 '22023', 'Valor inválido', 'NaN recusado');
select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 123456789012, 'todas') from _v$$,
                 '22023', 'Valor inválido', 'valor grande demais recusado em português');
select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 10, 'por_van', array[van1, van2], array['NaN', 5]::numeric[]) from _v$$,
                 '22023', 'Diga o valor de cada van', 'NaN por van recusado');
select throws_ok($$select salvar_lancamento(null, '1900-01-01', '2099-12-01', cat, null, 10, 'todas') from _v$$,
                 '22023', 'Confira a data e o mês de referência', 'ano digitado errado recusado');

-- 'todas' ao editar fica com as vans de quando foi lançado
reset role;
update van set ativa = false where nome = 'Van 3';
set local role authenticated;
select salvar_lancamento((select id from _l where nome = 'tres'), '2026-12-02', '2026-12-01', cat, 'Contador (nota 12)', 100, 'todas') from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'tres'))$$,
                  $$values ('Van 1'::text, 33.34::numeric), ('Van 2', 33.33), ('Van 3', 33.33)$$,
                  'editar a descrição não tira a van desativada depois');
reset role;
update van set ativa = true where nome = 'Van 3';
update categoria_gasto set ativa = false where id = (select cat from _v);
set local role authenticated;
select throws_ok($$select salvar_lancamento(null, '2026-12-04', '2026-12-01', cat, null, 10, 'todas') from _v$$,
                 '22023', 'Escolha a categoria', 'categoria inativa recusada em lançamento novo');
select lives_ok($$select salvar_lancamento((select id from _l where nome = 'cent'), '2026-12-05', '2026-12-01', cat, 'x', 100.01, 'todas') from _v$$,
                'editar lançamento com a categoria que já tinha continua');
reset role;
update categoria_gasto set ativa = true where id = (select cat from _v);
set local role authenticated;

-- editar refaz o rateio
select salvar_lancamento((select id from _l where nome = 'uma'), '2026-12-03', '2026-12-01', cat, 'Pneu', 480, 'duas', array[van1, van2]) from _v;
select results_eq($$select * from pg_temp.rateio((select id from _l where nome = 'uma'))$$,
                  $$values ('Van 1'::text, 240::numeric), ('Van 2', 240)$$, 'editar a divisão refaz o rateio');
select ok(exists (select 1 from log_alteracao where tabela = 'lancamento_financeiro' and registro_id = (select id from _l where nome = 'uma')
                  and operacao = 'UPDATE' and usuario_id = 'a0000000-0000-0000-0000-000000000001'),
          'alteração fica no registro com quem fez');

-- ================================================================ apagar (marca, não some)
select throws_ok($$select apagar_lancamento((select id from _l where nome = 'por_van'), ' ')$$, '22023', 'Diga o motivo',
                 'apagar sem motivo recusado');
select apagar_lancamento((select id from _l where nome = 'por_van'), 'lançado duas vezes');
select ok((select apagado_em is not null and motivo_apagado = 'lançado duas vezes' from lancamento_financeiro
           where id = (select id from _l where nome = 'por_van')), 'apagar marca com motivo e a linha continua');
select throws_ok($$select apagar_lancamento((select id from _l where nome = 'por_van'), 'de novo')$$, 'P0002',
                 'Lançamento não encontrado ou já apagado', 'apagar duas vezes recusado');

-- ================================================================ mês fechado
reset role;
insert into mes_financeiro (empresa_id, mes, situacao, fechado_em)
values ('00000000-0000-0000-0000-000000000001', '2026-11-01', 'fechado', now());
set local role authenticated;
select throws_ok($$select salvar_lancamento(null, '2026-11-20', '2026-11-01', cat, null, 10, 'todas') from _v$$,
                 '22023', 'O mês 11/2026 está fechado: reabra o mês para alterar', 'mês fechado recusa lançamento novo');
select throws_ok($$select salvar_lancamento((select id from _l where nome = 'tres'), '2026-12-02', '2026-11-01', cat, null, 100, 'todas') from _v$$,
                 '22023', 'O mês 11/2026 está fechado: reabra o mês para alterar', 'não dá para mover para mês fechado');
reset role;
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, valor, divisao)
select 'df000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', '2026-11-10', '2026-11-01', cat, 5, 'todas' from _v;
set local role authenticated;
select throws_ok($$select salvar_lancamento('df000000-0000-0000-0000-000000000009', '2026-12-10', '2026-12-01', cat, null, 5, 'todas') from _v$$,
                 '22023', 'O mês 11/2026 está fechado: reabra o mês para alterar', 'não dá para tirar de mês fechado');
select throws_ok($$select apagar_lancamento('df000000-0000-0000-0000-000000000009', 'errado')$$,
                 '22023', 'O mês 11/2026 está fechado: reabra o mês para alterar', 'não dá para apagar em mês fechado');
select reabrir_mes('2026-11-01', 'conta esquecida');
select lives_ok($$select salvar_lancamento(null, '2026-11-20', '2026-11-01', cat, null, 10, 'todas') from _v$$,
                'reabrir libera');

-- ================================================================ van e anon
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select salvar_lancamento(null, '2026-12-02', '2026-12-01', cat, null, 10, 'todas') from _v$$,
                 '42501', null, 'van não lança despesa');
reset role;
set local role anon;
select throws_ok($$select apagar_lancamento(gen_random_uuid(), 'x')$$, '42501', null, 'anon não executa');

select * from finish();
rollback;
