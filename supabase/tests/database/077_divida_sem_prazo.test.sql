-- S02 · D-093.6: a dívida da semana negativa não some depois de 6 meses; correções antigas continuam com 6 meses
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Devedora', 'banhista', 'diaria'),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Corrigido', 'banhista', 'diaria');

-- semanas pagas há uns 7 meses (30 semanas): uma negativa (− R$ 100 levados) e uma com correção (base 50, hoje 0)
create temporary table _s as select priv.semana_de(priv.hoje()) - 210 as velha, priv.semana_de(priv.hoje()) as atual;
grant select on _s to authenticated;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select '00000000-0000-0000-0000-000000000001'::uuid, 'f1000000-0000-0000-0000-000000000001'::uuid, velha, now() - interval '210 days',
       'a0000000-0000-0000-0000-000000000001'::uuid, '{"base":-100,"total":0,"saldo_seguinte":-100,"dias":[]}'::jsonb from _s
union all
select '00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', velha, now() - interval '210 days',
       'a0000000-0000-0000-0000-000000000001', '{"base":50,"total":50,"dias":[]}'::jsonb from _s;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create function pg_temp.p(p_nome text) returns jsonb language sql as
  $$ select x from _s, jsonb_array_elements(resumo_semana(atual) -> 'pessoas') x where x ->> 'nome' = p_nome $$;

select is(pg_temp.p('Devedora') -> 'ajuste_semanas',
          (select jsonb_build_array(jsonb_build_object('semana', velha, 'valor', -100, 'saldo', -100)) from _s),
  'semana negativa de 7 meses atrás ainda desconta na semana aberta');
select is((pg_temp.p('Devedora') ->> 'total')::numeric, -100.00, 'o total da semana aberta leva a dívida');
select is(pg_temp.p('Corrigido'), null, 'correção de semana paga há mais de 6 meses continua fora');

-- levada a dívida (a semana atual paga com o ajuste), ela não volta
reset role;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select '00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', atual - 7, now(),
       'a0000000-0000-0000-0000-000000000001',
       jsonb_build_object('base', 0, 'total', 0, 'dias', '[]'::jsonb,
                          'ajuste_semanas', jsonb_build_array(jsonb_build_object('semana', velha, 'valor', -100, 'saldo', -100)))
from _s;
select is((select count(*)::int from priv.ajustes_empresa('00000000-0000-0000-0000-000000000001') a
           where a.prestador_id = 'f1000000-0000-0000-0000-000000000001'
             and a.lista @> (select jsonb_build_array(jsonb_build_object('semana', velha)) from _s)), 0,
  'dívida já levada não volta');
select is((select count(*)::int from priv.ajustes_empresa('00000000-0000-0000-0000-000000000001') a
           where a.prestador_id = 'f1000000-0000-0000-0000-000000000002'), 0, 'correção antiga sem saldo: nada');

select * from finish();
rollback;
