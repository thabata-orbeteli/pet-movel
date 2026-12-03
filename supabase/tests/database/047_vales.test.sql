-- T57 · Vales: da van pelo caixa (domingo → semana seguinte, reenvio não duplica), do Carlos com registro,
-- apagar com motivo; van não lê vale
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);
set constraints all immediate;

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

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
values ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Aaa Vale', 'banhista', 'diaria');

-- o domingo mais recente (até hoje) e a hora dele em Brasília
create temporary table _d as select
  (priv.hoje() - extract(dow from priv.hoje())::int) as domingo,
  ((priv.hoje() - extract(dow from priv.hoje())::int)::timestamp + interval '15 hours') at time zone 'America/Sao_Paulo' as hora;
grant select on _d to authenticated;
create temporary table _p as select (select id from prestador where nome = 'Larissa') as larissa;
grant select on _p to authenticated;

create function pg_temp.vales(p_dia date) returns numeric language sql as $$
  select coalesce((select (x ->> 'vales')::numeric from jsonb_array_elements(resumo_semana(p_dia) -> 'pessoas') x
                   where x ->> 'nome' = 'Aaa Vale'), 0) $$;

-- vale do caixa no domingo (a van só lança no próprio dia desde a R54: gravado direto no caixa do domingo)
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em)
select '00000000-0000-0000-0000-000000000001', (select id from van where nome = 'Van 1'), domingo, 0, least(hora, now()) from _d
on conflict (van_id, data) do nothing;
insert into movimento_caixa (id, empresa_id, caixa_van_id, tipo, valor, prestador_id, hora_celular, usuario_id)
select 'ee000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', c.id, 'vale', 40,
       'f1000000-0000-0000-0000-000000000001', least(d.hora, now()), 'a0000000-0000-0000-0000-000000000002'
from _d d join caixa_van c on c.data = d.domingo;
-- Larissa na escala da Van 1 hoje
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', priv.hoje(), (select id from van where nome = 'Van 1'),
       (select larissa from _p), 'banhista';

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(registrar_vale('ee000000-0000-0000-0000-000000000002', (select larissa from _p), 100, now()),
          'aplicado', 'van lança vale de R$ 100 no dia para quem está na escala');
select is(registrar_vale('ee000000-0000-0000-0000-000000000002', (select larissa from _p), 100, now()),
          'repetido', 'reenvio');
select throws_ok($$select registrar_vale('ee000000-0000-0000-0000-000000000003', (select larissa from _p), 100.01, now())$$,
                 '22023', 'A van lança até R$ 100 de vale por pessoa no dia; acima disso, peça ao Carlos', 'vale de R$ 100,01 pela van é recusado (R54)');
select throws_ok($$select registrar_vale('ee000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 10, now())$$,
                 '22023', 'Esta pessoa não está na escala da van hoje; peça ao Carlos para lançar', 'vale para quem está fora da escala é recusado (R54)');
select throws_ok($$select registrar_vale('ee000000-0000-0000-0000-000000000003', (select larissa from _p), 10,
                   now() - interval '1 day')$$,
                 '22023', 'A van só lança vale no dia; peça ao Carlos para lançar', 'vale de ontem pela van é recusado (R54)');
select is((select count(*)::int from vale), 0, 'van não lê vale');
select throws_ok($$select lancar_vale('f1000000-0000-0000-0000-000000000001', priv.hoje(), 10)$$, '42501', null, 'van não lança vale');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is((select count(*)::int from vale where origem = 'caixa' and prestador_id = (select larissa from _p)), 1,
          'reenvio não duplica o vale');
select ok((select data = (select domingo from _d) from vale where origem = 'caixa' and prestador_id = 'f1000000-0000-0000-0000-000000000001'),
          'vale no dia do caixa');
select is((select pg_temp.vales(domingo - 1) from _d), 0::numeric, 'domingo não conta na semana que termina no sábado anterior');
select is((select pg_temp.vales(domingo + 1) from _d), 40::numeric, 'domingo conta na semana seguinte');

select ok(lancar_vale('f1000000-0000-0000-0000-000000000001', (select domingo from _d), 25, 'adiantamento') is not null, 'Carlos lança vale');
select is((select pg_temp.vales(domingo + 1) from _d), 65::numeric, 'vale do Carlos no domingo também vai para a semana seguinte, somado ao da van');
select throws_ok($$select lancar_vale('f1000000-0000-0000-0000-000000000001', priv.hoje() - 400, 10)$$, '22023',
                 'Data do vale antiga demais (mais de 60 dias): confira o ano', 'ano errado recusado');
select throws_ok($$update movimento_caixa set valor = 400 where id = 'ee000000-0000-0000-0000-000000000001'$$, '22023', null,
                 'movimento de vale não muda de valor por fora');
select throws_ok($$delete from movimento_caixa where id = 'ee000000-0000-0000-0000-000000000001'$$, '22023', null,
                 'movimento de vale não se apaga');
select ok((select lancado_por = 'a0000000-0000-0000-0000-000000000001' and obs = 'adiantamento' from vale where origem = 'carlos'),
          'vale do Carlos com registro de quem lançou');
select throws_ok($$select apagar_vale((select id from vale where origem = 'carlos'), ' ')$$, '22023', 'Diga o motivo', 'apagar pede motivo');
select apagar_vale((select id from vale where origem = 'carlos'), 'lançado em dobro');
select is((select pg_temp.vales(domingo + 1) from _d), 40::numeric, 'vale apagado não desconta (e continua guardado)');

select * from finish();
rollback;
