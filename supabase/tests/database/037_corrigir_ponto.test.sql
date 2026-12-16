-- R41 · Correção do ponto pelo Carlos, pendentes e ponto de hoje em qualquer van
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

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
  (select id from van where nome = 'Van 1') as van1,
  (select id from prestador where nome = 'José Bispo') as bispo,
  (select id from prestador where nome = 'Larissa') as larissa,
  priv.hoje() - 1 as ontem,
  priv.hoje() - 2 as anteontem,
  priv.hoje() - 3 as d3;
grant select on _v to authenticated;

-- h(dia, 'HH:MI') = hora de Brasília naquele dia
create function pg_temp.h(d date, hm text) returns timestamptz language sql as
  $$ select (d::text || ' ' || hm)::timestamp at time zone 'America/Sao_Paulo' $$;
grant execute on function pg_temp.h(date, text) to authenticated;

-- anteontem: entrou e não saiu; d3: na escala da Van 1 sem ponto nenhum
insert into ponto (empresa_id, prestador_id, data, van_id, entrada)
select '00000000-0000-0000-0000-000000000001', bispo, anteontem, van1, pg_temp.h(anteontem, '08:00') from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', d3, van1, bispo, 'tosador' from _v;
-- datas relativas podem cair no domingo: aqui a empresa trabalha os 7 dias
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}' where id = '00000000-0000-0000-0000-000000000001';

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select corrigir_ponto((select bispo from _v), (select ontem from _v), null, null, null, null, 'x')$$,
                 '42501', null, 'van não corrige o ponto');
select throws_ok($$select * from pontos_pendentes(priv.hoje() - 7, priv.hoje())$$, '42501', null, 'van não lista pendentes');
-- Van 1 bate a entrada de hoje
select is(bater_ponto('ee000000-0000-0000-0000-000000000001', (select bispo from _v), 'entrada', now()), 'aplicado', 'entrada na Van 1');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is((select count(*)::int from ponto_de_hoje() where prestador_id = (select bispo from _v) and entrada is not null), 1,
          'Van 2 vê a entrada batida na Van 1');
select is((select array_agg(a) from unnest((select proargnames from pg_proc where proname = 'ponto_de_hoje')) a
           where a ~ 'valor|preco|comissao'), null, 'ponto de hoje sem nenhum valor');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select array_agg(row(data - priv.hoje(), motivo)::text order by data) from pontos_pendentes(priv.hoje() - 7, priv.hoje())),
          array['(-3,"na escala, sem ponto")', '(-2,"sem saída")'],
          'pendentes: dia sem saída e dia da escala sem ponto; hoje (em andamento) fica fora');

select throws_ok($$select corrigir_ponto((select bispo from _v), (select anteontem from _v), pg_temp.h((select anteontem from _v), '08:00'),
                   null, null, pg_temp.h((select anteontem from _v), '17:00'), '   ')$$, '22023', 'Diga o motivo da correção', 'sem motivo recusa');
select throws_ok($$select corrigir_ponto((select larissa from _v), (select ontem from _v), null, null, null, null, 'x')$$,
                 '22023', 'Esta pessoa não marca ponto', 'quem recebe por diária não tem ponto');
select throws_ok($$select corrigir_ponto((select bispo from _v), (select anteontem from _v), pg_temp.h((select anteontem from _v), '08:00'),
                   null, null, pg_temp.h((select ontem from _v), '17:00'), 'x')$$, '22023', null, 'hora de outro dia recusa');
select throws_ok($$select corrigir_ponto((select bispo from _v), (select anteontem from _v), pg_temp.h((select anteontem from _v), '17:00'),
                   null, null, pg_temp.h((select anteontem from _v), '08:00'), 'x')$$, '22023', 'Confira a ordem: entrada, almoço e saída',
                 'saída antes da entrada recusa em português');
select throws_ok($$select corrigir_ponto((select bispo from _v), (select anteontem from _v), pg_temp.h((select anteontem from _v), '08:00'),
                   pg_temp.h((select anteontem from _v), '12:00'), null, pg_temp.h((select anteontem from _v), '17:00'), 'x')$$, '22023',
                 'Preencha a saída e a volta do almoço, ou nenhuma das duas', 'almoço pela metade recusa');

select lives_ok($$select corrigir_ponto((select bispo from _v), (select anteontem from _v), pg_temp.h((select anteontem from _v), '08:00'),
                  pg_temp.h((select anteontem from _v), '12:00'), pg_temp.h((select anteontem from _v), '13:00'),
                  pg_temp.h((select anteontem from _v), '17:00'), 'esqueceu a saída')$$, 'corrige o dia sem saída');
select is((select row(h.minutos, p.corrigido_por, p.motivo_correcao)::text from ponto p
           cross join lateral horas_do_ponto(p.entrada, p.saida_almoco, p.volta_almoco, p.saida) h
           where p.prestador_id = (select bispo from _v) and p.data = (select anteontem from _v)),
          row(480, 'a0000000-0000-0000-0000-000000000001'::uuid, 'esqueceu a saída')::text, 'corrigido: 8 h, quem e por quê');
select ok(exists (select 1 from log_alteracao where tabela = 'ponto' and operacao = 'UPDATE' and campo = 'saida'),
          'correção fica no registro de alterações');

select ok(corrigir_ponto((select bispo from _v), (select d3 from _v), pg_temp.h((select d3 from _v), '08:00'),
                         null, null, pg_temp.h((select d3 from _v), '17:00'), 'não marcou nada') is not null, 'cria o dia de quem não marcou nada');
select is((select van_id from ponto where prestador_id = (select bispo from _v) and data = (select d3 from _v)), null::uuid,
          'dia criado pelo Carlos sem van');
select is((select count(*)::int from pontos_pendentes(priv.hoje() - 7, priv.hoje())), 0, 'corrigidos saem dos pendentes');

-- sábado de meio período: "não fez almoço" = saída e volta iguais, não desconta
select lives_ok($$select corrigir_ponto((select bispo from _v), (select ontem from _v), pg_temp.h((select ontem from _v), '08:00'),
                  pg_temp.h((select ontem from _v), '12:00'), pg_temp.h((select ontem from _v), '12:00'),
                  pg_temp.h((select ontem from _v), '12:00'), 'meio período, sem almoço')$$, 'sem almoço');
select is((select h.minutos from ponto p cross join lateral horas_do_ponto(p.entrada, p.saida_almoco, p.volta_almoco, p.saida) h
           where p.prestador_id = (select bispo from _v) and p.data = (select ontem from _v)), 240, '"sem almoço" não desconta a 1 h');
select throws_ok($$select corrigir_ponto((select bispo from _v), priv.hoje() + 1, null, null, null, null, 'x')$$, '22023', null,
                 'dia que ainda não chegou recusa');

select throws_ok($$select corrigir_ponto((select bispo from _v), (select ontem from _v), null,
                   pg_temp.h((select ontem from _v), '05:00'), pg_temp.h((select ontem from _v), '06:00'),
                   pg_temp.h((select ontem from _v), '17:00'), 'x')$$, '22023', 'Com almoço, preencha também a entrada e a saída',
                 'almoço sem entrada recusa');
select throws_ok($$select corrigir_ponto((select bispo from _v), priv.hoje(),
                   greatest(now() - interval '1 minute', priv.hoje()::timestamp at time zone 'America/Sao_Paulo'), null, null,
                   -- ainda hoje em Brasília (perto da meia-noite, + 1 hora cairia no dia seguinte)
                   least(now() + interval '1 hour', ((priv.hoje() + 1)::timestamp at time zone 'America/Sao_Paulo') - interval '1 second'),
                   'x')$$, '22023', 'Não dá para marcar uma hora que ainda não chegou', 'hora futura recusa');

-- falta: corrigir sem horas tira dos pendentes
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', priv.hoje() - 4, van1, bispo, 'tosador' from _v;
select lives_ok($$select corrigir_ponto((select bispo from _v), priv.hoje() - 4, null, null, null, null, 'faltou')$$, 'registra a falta');
select is((select count(*)::int from pontos_pendentes(priv.hoje() - 7, priv.hoje())), 0, 'falta registrada sai dos pendentes');

-- van manda marcação de outro dia (mesmo de um dia já corrigido): recusada; só o Carlos lança (R54)
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select throws_ok($$select bater_ponto('ee000000-0000-0000-0000-000000000009', (select bispo from _v), 'saida_almoco',
                      pg_temp.h((select d3 from _v), '18:00'))$$, '22023', 'A van só marca o ponto de hoje; peça ao Carlos para lançar',
                 'marcação de dia passado é recusada');
reset role;
select is((select p.saida_almoco is null from ponto p where p.prestador_id = (select bispo from _v) and p.data = (select d3 from _v)),
          true, 'o dia corrigido fica como o Carlos deixou');

select * from finish();
rollback;
