-- T23 · Finalização: idempotente, serviços feitos e a mais, G, valores e comissões, conflitos; valor a receber
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(27);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- R85: base de tempo do teste. De madrugada (antes das 4h de Brasília) os toques "há 30 minutos" cairiam no dia
-- anterior ao do atendimento; então o cenário inteiro vai para ontem às 23:59 (dia() = ontem). No resto do dia, now().
create function pg_temp.base() returns timestamptz language sql stable as $$
  select case when (now() at time zone 'America/Sao_Paulo')::time < time '04:00'
              then (date_trunc('day', now() at time zone 'America/Sao_Paulo') - interval '1 minute') at time zone 'America/Sao_Paulo'
              else now() end $$;
create function pg_temp.dia() returns date language sql stable as
  $$ select (pg_temp.base() at time zone 'America/Sao_Paulo')::date $$;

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

-- ================================================================ cenário (dono do banco)
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra,
  (select id from prestador where nome = 'José Bispo') as bispo, (select id from prestador where nome = 'Leonardo') as leo;
grant select on _v to authenticated;

insert into tabela_preco (id, empresa_id, nome, vigencia_inicio) select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001'::uuid, banho, cao, 'P'::porte, 50 from _v union all
select emp, '7a000000-0000-0000-0000-000000000001', hidra, cao, 'P', 20 from _v;

insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000', f::forma_cobranca
from _v, (values (1, 'Paga no dia', 'na_hora'), (2, 'Plano', 'plano'), (3, 'Outro', 'plano')) x(n, nome, f);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, nome, cao, 'P'
from _v, (values (1, 1, 'Rex'), (2, 1, 'Bob'), (3, 2, 'Tom'), (4, 3, 'Zed')) x(n, c, nome);

insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, created_at)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, pg_temp.dia() + d, van1,
       ('c1000000-0000-0000-0000-00000000000' || c)::uuid, n, pg_temp.base() - interval '2 days'
from _v, (values (1, 1, 0), (2, 2, 0), (3, 1, 0), (4, 2, -1)) x(n, c, d);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid,
       ('be000000-0000-0000-0000-00000000000' || p)::uuid, s
from _v, (values ('11', 1, 1, (select banho from _v)), ('12', 1, 2, (select banho from _v)),
                 ('13', 1, 2, (select hidra from _v)), ('21', 2, 3, (select banho from _v)),
                 ('31', 3, 1, (select banho from _v)), ('41', 4, 3, (select banho from _v))) x(i, a, p, s);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, pg_temp.dia(), van1, leo, 'motorista'::funcao_prestador from _v union all
select emp, pg_temp.dia(), van1, bispo, 'tosador' from _v;

create function pg_temp.ev(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- ================================================================ a van finaliza
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(finalizar_atendimento(pg_temp.ev(1), 'a1000000-0000-0000-0000-000000000001', pg_temp.base() - interval '5 minutes',
            array['17000000-0000-0000-0000-000000000011', '17000000-0000-0000-0000-000000000012']::uuid[],
            jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-000000000001', 'servico_id', (select hidra from _v))),
            array['be000000-0000-0000-0000-000000000001']::uuid[], 'Portaria fechada'),
          'aplicado', 'finalizar devolve só o resultado');
select is(finalizar_atendimento(pg_temp.ev(1), 'a1000000-0000-0000-0000-000000000001', pg_temp.base() - interval '5 minutes',
            '{}', '[]', '{}', null), 'repetido', 'reenvio do mesmo id é repetido');
select is(valor_a_receber('a1000000-0000-0000-0000-000000000001'), 120.00,
          'finalizado: van vê só o total (50 + 50 + hidratação a mais 20)');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(2), 'a1000000-0000-0000-0000-000000000002', pg_temp.base(), '{}',
                     jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-000000000004', 'servico_id', (select banho from _v))))$$,
                 '22023', 'Serviço a mais inválido: pet ou serviço não encontrado', 'serviço a mais em pet de outro cliente falha');
select is(finalizar_atendimento(pg_temp.ev(3), 'a1000000-0000-0000-0000-000000000002', pg_temp.base(),
            array['17000000-0000-0000-0000-000000000021']::uuid[]), 'aplicado', 'finaliza cliente do plano');
select is(valor_a_receber('a1000000-0000-0000-0000-000000000002'), 50.00,
          'cliente do plano também: total para o "Cliente pagou agora" (19/12, sem forma de cobrança)');
select is(valor_a_receber('a1000000-0000-0000-0000-000000000003'), null, 'não finalizado: nada a receber');
-- segundo Finalizado com outro id (outro celular): guardado, nada muda
select is(finalizar_atendimento(pg_temp.ev(4), 'a1000000-0000-0000-0000-000000000001', pg_temp.base(),
            array['17000000-0000-0000-0000-000000000012', '17000000-0000-0000-0000-000000000011']::uuid[], '[]',
            array['be000000-0000-0000-0000-000000000001']::uuid[]), 'repetido',
          'finalizar de novo com outro id e o mesmo conteúdo não refaz');
select is(finalizar_atendimento(pg_temp.ev(8), 'a1000000-0000-0000-0000-000000000001', pg_temp.base(),
            array['17000000-0000-0000-0000-000000000013']::uuid[]), 'conflito',
          'finalizar de novo com outros serviços: não refaz e o Carlos confere');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(9), 'a1000000-0000-0000-0000-000000000003', pg_temp.base(), '{}')$$,
                 '22023', 'Marque pelo menos um serviço feito', 'finalizar sem nenhum serviço feito é recusado');

-- outra van não vê o valor
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(valor_a_receber('a1000000-0000-0000-0000-000000000001'), null, 'outra van: nada');
select throws_ok($$select finalizar_atendimento(pg_temp.ev(5), 'a1000000-0000-0000-0000-000000000003', pg_temp.base())$$,
                 '22023', 'Atendimento não encontrado', 'outra van não finaliza');

reset role;
select is((select count(*)::int from atendimento_evento where id = pg_temp.ev(1)), 1, 'reenvio não duplica o evento');
select is((select array_agg(i.id::text || ':' || i.feito || ':' || i.g || ':' || i.origem order by p.nome, s.nome)
             from atendimento_item i join pet p on p.id = i.pet_id join servico s on s.id = i.servico_id
            where i.atendimento_id = 'a1000000-0000-0000-0000-000000000001')::text like
          '{17000000-0000-0000-0000-000000000012:true:false:agendado,17000000-0000-0000-0000-000000000013:false:false:agendado,17000000-0000-0000-0000-000000000011:true:true:agendado,%:true:true:a_mais}',
          true, 'feitos, não feito, G no pet e serviço a mais');
select ok((select situacao = 'finalizado' and hora_finalizado = pg_temp.base() - interval '5 minutes' and recado_equipe = 'Portaria fechada'
             from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'situação, hora do celular e recado');
select is((select count(*)::int from atendimento_item_valor v join atendimento_item i on i.id = v.atendimento_item_id
            where i.atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 3, 'valores gravados só dos feitos, sem duplicar');
select is((select string_agg(t.nome || ':' || c.valor, ', ' order by t.nome) from comissao c join tipo_comissao t on t.id = c.tipo_comissao_id
            where c.atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 'G:10.00, Hidratação:5.00',
          'comissões gravadas na mesma transação (G e hidratação a mais do Rex)');

-- ================================================================ cruzou com o Carlos
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update atendimento set situacao = 'cancelado' where id = 'a1000000-0000-0000-0000-000000000003';
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(finalizar_atendimento(pg_temp.ev(6), 'a1000000-0000-0000-0000-000000000003', pg_temp.base() - interval '10 minutes',
            array['17000000-0000-0000-0000-000000000031']::uuid[]), 'conflito', 'finalizar cancelado é conflito');
reset role;
select ok((select situacao = 'cancelado' and conflito_conferir from atendimento where id = 'a1000000-0000-0000-0000-000000000003'),
          'cancelado continua cancelado, para conferir');
select ok((select count(*) = 1 from aviso where atendimento_id = 'a1000000-0000-0000-0000-000000000003' and tipo = 'conflito')
          and (select count(*) = 0 from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000031'),
          'aviso criado; nada gravado de valor');

-- Carlos tira um serviço enquanto a van está sem sinal: a finalização com o item antigo entra e avisa
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, created_at)
select 'a1000000-0000-0000-0000-000000000005', emp, pg_temp.dia(), van1, 'c1000000-0000-0000-0000-000000000002', 5, pg_temp.base() - interval '2 days' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select '17000000-0000-0000-0000-000000000051'::uuid, emp, 'a1000000-0000-0000-0000-000000000005'::uuid, 'be000000-0000-0000-0000-000000000003'::uuid, banho from _v union all
select '17000000-0000-0000-0000-000000000052', emp, 'a1000000-0000-0000-0000-000000000005', 'be000000-0000-0000-0000-000000000003', hidra from _v;
reset role;
update atendimento set created_at = pg_temp.base() - interval '2 days' where id = 'a1000000-0000-0000-0000-000000000005';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
delete from atendimento_item where id = '17000000-0000-0000-0000-000000000052';
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(finalizar_atendimento(pg_temp.ev(10), 'a1000000-0000-0000-0000-000000000005', pg_temp.base() - interval '20 minutes',
            array['17000000-0000-0000-0000-000000000051', '17000000-0000-0000-0000-000000000052']::uuid[]), 'conflito',
          'item tirado pelo Carlos depois do toque: finaliza e avisa, sem erro');
reset role;
select ok((select situacao = 'finalizado' and conflito_conferir from atendimento where id = 'a1000000-0000-0000-0000-000000000005'),
          'finalizado e para conferir');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select registrar_evento(pg_temp.ev(11), 'a1000000-0000-0000-0000-000000000002', 'entregue', pg_temp.base());
select throws_ok($$select finalizar_atendimento(pg_temp.ev(11), 'a1000000-0000-0000-0000-000000000002', pg_temp.base(), '{}')$$,
                 '22023', 'Atendimento não encontrado', 'id de outro tipo de toque não vira repetido');

-- ================================================================ Carlos finaliza depois ("esqueceu")
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(finalizar_atendimento(pg_temp.ev(7), 'a1000000-0000-0000-0000-000000000004', pg_temp.base(),
            array['17000000-0000-0000-0000-000000000041']::uuid[]), 'aplicado', 'admin finaliza o dia de ontem');
reset role;
select ok((select situacao = 'finalizado' and plano_alterado_em is null and not conflito_conferir
             from atendimento where id = 'a1000000-0000-0000-0000-000000000004'), 'sem conflito e sem mudança de plano');
select is((select count(*)::int from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000004'), 0,
          'ontem sem escala e só banho: nenhuma comissão');
select ok(not has_function_privilege('anon', 'public.valor_a_receber(uuid)', 'execute'), 'visitante não executa valor_a_receber');

select * from finish();
rollback;
