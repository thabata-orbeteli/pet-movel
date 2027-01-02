-- R87 · NF do mês por prestador: semanas pagas com sábado no mês (valores congelados), semana + todas as comissões
-- (com o G) + extra + parte de ganho das correções (S03, D-121) + ajuste à mão (U01, D-123), sem vales; só o admin
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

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

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'José Bispo', 'tosador', 'hora'),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Angela', 'banhista', 'diaria');

-- semana paga com o objeto congelado (o que `resumo_semana` devolveu no pagamento)
create function pg_temp.paga(p_pessoa int, p_semana date, p_congelado jsonb, p_pago boolean default true) returns void language sql as $$
  insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_pessoa)::uuid, p_semana,
          case when p_pago then now() end, case when p_pago then 'a0000000-0000-0000-0000-000000000001'::uuid end,
          case when p_pago then p_congelado end)
$$;

-- José Bispo, novembro (sábados 07, 14, 21 e 28/11): horas R$ 3.687,05; tosas R$ 2.460,00; G de novembro R$ 90,00
select pg_temp.paga(1, '2026-11-02', '{"valor_diarias":0,"valor_horas":852.72,"comissoes":560,"comissoes_g":0,"vales":560,"extra":0,"ajuste":0,"ajuste_semanas":[]}');
select pg_temp.paga(1, '2026-11-09', '{"valor_diarias":0,"valor_horas":900,"comissoes":600,"vales":300,"extra":0,"ajuste":0}');
select pg_temp.paga(1, '2026-11-16', '{"valor_diarias":0,"valor_horas":950,"comissoes":650,"comissoes_g":0,"vales":0,"extra":0,"ajuste":0,"ajuste_semanas":[]}');
select pg_temp.paga(1, '2026-11-23', '{"valor_diarias":0,"valor_horas":984.33,"comissoes":650,"comissoes_g":90,"vales":700,"extra":0,"ajuste":-10,"ajuste_semanas":[{"semana":"2026-11-16","valor":-5}]}');
-- semana de 30/11 a 05/12 ainda não paga: não entra em dezembro
select pg_temp.paga(1, '2026-11-30', null, false);
-- Angela: extra entra; saldo negativo levado (R58) não é acerto
select pg_temp.paga(2, '2026-11-02', '{"valor_diarias":450,"valor_horas":0,"comissoes":40,"comissoes_g":0,"vales":80,"extra":20,"ajuste":0,"ajuste_semanas":[{"semana":"2026-10-26","valor":-30,"saldo":-30},{"semana":"2026-10-19","valor":-5,"ganho":10}]}');
-- sábado 31/10 → outubro; sábado 05/12 → dezembro
select pg_temp.paga(2, '2026-10-26', '{"valor_diarias":999,"valor_horas":0,"comissoes":0,"vales":0,"extra":0,"ajuste":0}');
select pg_temp.paga(2, '2026-11-30', '{"valor_diarias":300,"valor_horas":0,"comissoes":15,"vales":0,"extra":0,"ajuste":0}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _n as select nf_do_mes('2026-11-01') as r, nf_do_mes('2026-12-01') as d, nf_do_mes('2026-10-15') as o;
create function pg_temp.p(p_r jsonb, p_nome text) returns jsonb language sql as
  $$ select x from jsonb_array_elements(p_r -> 'pessoas') x where x ->> 'nome' = p_nome $$;

select is((select (pg_temp.p(r, 'José Bispo') ->> 'semana')::numeric from _n), 3687.05, 'Bispo: horas das 4 semanas pagas de novembro');
select is((select (pg_temp.p(r, 'José Bispo') ->> 'comissoes')::numeric from _n), 2550.00, 'Bispo: todas as comissões, com o G');
select is((select (pg_temp.p(r, 'José Bispo') ->> 'total')::numeric from _n), 6227.05,
  'Bispo: NF de novembro = R$ 3.687,05 + R$ 2.460,00 + G R$ 90,00 − ajuste R$ 10,00, sem descontar vales');
select is((select pg_temp.p(r, 'José Bispo') -> 'ajuste' from _n), '-10'::jsonb, 'ajuste à mão do Carlos entra no total (D-123); correção sem parte de ganho não entra');
select is((select pg_temp.p(r, 'Angela') - 'prestador_id' from _n),
  '{"nome":"Angela","funcao":"banhista","forma_pagamento":"diaria","semana":450,"comissoes":40,"extra":20,"correcoes":10,"ajuste":0,"ferias": 0, "vale_adiantado": 0, "vale_anterior": 0,"contas":0,"total":520,"semanas_pagas":["2026-11-02"]}'::jsonb,
  'Angela: diárias + comissões + extra + R$ 10 de ganho da correção (o vale da correção e o saldo negativo levado ficam fora); outubro e dezembro fora');
select is((select r -> 'semanas' from _n),
  '[{"semana":"2026-11-02","pagas":2},{"semana":"2026-11-09","pagas":1},{"semana":"2026-11-16","pagas":1},{"semana":"2026-11-23","pagas":1}]'::jsonb,
  'semanas com sábado em novembro e quantas pessoas pagas em cada');
select is((select jsonb_path_query_array(d, '$.pessoas[*].nome') from _n), '["Angela"]'::jsonb,
  'dezembro: a semana de 30/11 a 05/12 paga entra; a não paga não');
select is((select (pg_temp.p(d, 'Angela') ->> 'total')::numeric from _n), 315.00, 'dezembro: Angela R$ 300,00 + R$ 15,00');
select is((select (pg_temp.p(o, 'Angela') ->> 'semana')::numeric from _n), 999.00, 'qualquer dia do mês serve: outubro pelo sábado 31/10');

-- resultado: o ajuste à mão entra no ganho por van, com o extra (van da semana: sem escala, a primeira van)
reset role;
create temporary table _van as select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';
select is((select congelado -> 'vans_ganho' from semana_pagamento, _van
           where prestador_id = 'f1000000-0000-0000-0000-000000000001' and semana = '2026-11-23'),
          (select jsonb_build_object(id, -10) from _van), 'Bispo 23/11: o ajuste − R$ 10 congelado no ganho por van');
select is((select congelado -> 'ganho_com_ajuste' from semana_pagamento
           where prestador_id = 'f1000000-0000-0000-0000-000000000001' and semana = '2026-11-23'), 'true'::jsonb,
          'semana paga agora marca que o ganho já leva o ajuste');
-- semana congelada antes da 0092 (vans_ganho sem o ajuste): o ajuste soma na leitura
select pg_temp.paga(2, '2026-12-07', '{"valor_diarias":0,"valor_horas":0,"comissoes":0,"vales":0,"extra":0,"ajuste":7,"vans_ganho":{}}');
select is((select sum(valor) from priv.ganho_van('00000000-0000-0000-0000-000000000001', '2026-12-01') g, _van where g.van_id = _van.id),
          7::numeric, 'semana antiga sem a marca: ajuste de R$ 7 somado na van da semana');
select is((select sum(valor) from priv.ganho_van('00000000-0000-0000-0000-000000000001', '2026-11-01')), 20::numeric,
          'novembro: extra 20 + correção de ganho 10 − ajuste 10, o ajuste contado uma vez só');
-- semana paga sem vans_ganho (anterior à 0082): refeita na leitura, já com o ajuste, sem somar duas vezes
alter table semana_pagamento disable trigger congelar_ganho;
update semana_pagamento set congelado = congelado - 'vans_ganho'
where prestador_id = 'f1000000-0000-0000-0000-000000000002' and semana = '2026-12-07';
alter table semana_pagamento enable trigger congelar_ganho;
select is((select sum(valor) from priv.ganho_van('00000000-0000-0000-0000-000000000001', '2026-12-01') g, _van where g.van_id = _van.id),
          7::numeric, 'semana sem vans_ganho: o ajuste entra uma vez, refeito pelo partes_ganho');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- reserva de férias usada (Thábata 30/12): soma na nota do mês do sábado da semana em que foi paga
reset role;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('f1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Só Férias', 'tosador', 'diaria');
insert into reserva (id, empresa_id, prestador_id, saldo_inicial, valor_mensal, mes_inicio)
select ('f2000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001',
       ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 5000, 100, '2026-11-01' from unnest(array[1, 3]) n;
insert into reserva_movimento (empresa_id, reserva_id, tipo, valor, mes, data, vans)
select '00000000-0000-0000-0000-000000000001', ('f2000000-0000-0000-0000-00000000000' || x.n)::uuid, x.tipo, x.valor,
       date_trunc('month', x.data)::date, x.data, x.vans
from (values (1, 'usado', 1000.50, date '2026-11-10', null::jsonb), (1, 'usado', 200, '2026-11-28', null),
             (1, 'usado', 70, '2026-11-29', null),            -- domingo: semana do sábado 05/12, dezembro
             (1, 'guardado', 100, '2026-11-01', '{}'),        -- guardar não é pagar
             (3, 'usado', 800, '2026-11-30', null)) x(n, tipo, valor, data, vans);
set local role authenticated;
create temporary table _f as select nf_do_mes('2026-11-01') as r, nf_do_mes('2026-12-01') as d;
select is((select (pg_temp.p(r, 'José Bispo') ->> 'ferias')::numeric from _f), 1200.50, 'férias usadas em novembro, sem o guardado');
select is((select (pg_temp.p(r, 'José Bispo') ->> 'total')::numeric from _f), 7427.55, 'nota = R$ 6.227,05 + férias R$ 1.200,50');
select is((select (pg_temp.p(d, 'José Bispo') ->> 'total')::numeric from _f), 70.00, 'férias de domingo 29/11 entram em dezembro, com a semana');
select is((select pg_temp.p(d, 'Só Férias') - 'prestador_id' from _f),
  '{"nome":"Só Férias","funcao":"tosador","forma_pagamento":"diaria","semana":0,"comissoes":0,"extra":0,"correcoes":0,"ajuste":0,"ferias": 800, "vale_adiantado": 0, "vale_anterior": 0,"contas":0,"total":800,"semanas_pagas":[]}'::jsonb,
  'quem só recebeu férias no mês aparece com a nota das férias');

-- a van não lê
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select nf_do_mes('2026-11-01')$$, '42501', null, 'van não executa');
reset role;
set local role anon;
select throws_ok($$select nf_do_mes('2026-11-01')$$, '42501', null, 'anon não executa');

select * from finish();
rollback;
