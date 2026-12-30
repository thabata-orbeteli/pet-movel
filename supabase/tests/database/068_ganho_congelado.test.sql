-- S03 (D-099.1, D-100, D-121) · Resultado pelo ganho congelado no "Pago": vales fora (apagado ou atrasado não
-- mexe no resultado); correção de ganho de semana paga entra na semana seguinte, na van da semana de origem;
-- trocar a escala depois do pago não muda a van
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin', null);

-- W = semana passada (toda no passado); S = semana de hoje (domingo s − 1 já passou)
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  priv.semana_de(priv.hoje()) - 7 as w,
  priv.semana_de(priv.hoje()) as s;
grant select on _v to authenticated;

-- 1 Apaga · 2 Atrasado · 3 Escala · 4 Sem pago; diária de 100
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, 'banhista', 'diaria'
from _v, (values (1, 'Apaga'), (2, 'Atrasado'), (3, 'Escala'), (4, 'Esquecido')) x(n, nome);
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 100, '2026-01-01' from _v, generate_series(1, 4) n;
create function pg_temp.escala(p_n int, p_data date, p_van uuid) returns void language sql as $$
  insert into escala (empresa_id, data, van_id, prestador_id, funcao)
  values ('00000000-0000-0000-0000-000000000001', p_data, p_van, ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, 'banhista') $$;
select pg_temp.escala(1, w + 1, van1), pg_temp.escala(1, w + 2, van1), pg_temp.escala(1, s - 1, van1) from _v;
select pg_temp.escala(2, w + 1, van3), pg_temp.escala(2, w + 2, van3), pg_temp.escala(2, s - 1, van3) from _v;
select pg_temp.escala(3, w + 3, van2) from _v;
select pg_temp.escala(4, w + 1, van2), pg_temp.escala(4, s - 1, van2) from _v;
insert into vale (id, empresa_id, prestador_id, data, valor, origem, van_id)
select 'fa000000-0000-0000-0000-000000000001'::uuid, emp, 'f1000000-0000-0000-0000-000000000001'::uuid, w + 1, 30::numeric, 'carlos'::text, van2 from _v union all
select 'fa000000-0000-0000-0000-000000000003', emp, 'f1000000-0000-0000-0000-000000000003', w + 3, 20, 'carlos', null from _v;

-- ganho congelado de uma pessoa por van em todas as semanas pagas dela
create function pg_temp.custo(p_n int) returns table (van text, valor numeric) language sql as $$
  select vn.nome, sum((v.value #>> '{}')::numeric)
  from semana_pagamento s, jsonb_each(s.congelado -> 'vans_ganho') v join van vn on vn.id = (v.key)::uuid
  where s.prestador_id = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid and s.pago_em is not null
  group by vn.nome having sum((v.value #>> '{}')::numeric) <> 0 order by vn.nome
$$;
create function pg_temp.aj(p_n int) returns jsonb language sql as $$
  select s.congelado -> 'ajuste_semanas' from semana_pagamento s, _v
  where s.prestador_id = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid and s.semana = _v.s
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- ================================================================ 1: vale apagado depois do pago
select marcar_pago('f1000000-0000-0000-0000-000000000001', w, 170) from _v;
select apagar_vale('fa000000-0000-0000-0000-000000000001', 'pessoa errada');
select marcar_pago('f1000000-0000-0000-0000-000000000001', s, 130) from _v;
reset role;
select is(pg_temp.aj(1), (select jsonb_build_array(jsonb_build_object('semana', w, 'valor', 30)) from _v),
          'vale apagado: correção de + 30 sem parte de ganho');
select results_eq($$select * from pg_temp.custo(1)$$, $$values ('Van 1'::text, 300::numeric)$$,
                  'vale apagado depois do pago: custo = ganho (300); o vale não entra');

-- ================================================================ 2: vale lançado numa semana já paga
set local role authenticated;
select marcar_pago('f1000000-0000-0000-0000-000000000002', w, 200) from _v;
select lancar_vale('f1000000-0000-0000-0000-000000000002', w + 1, 30, 'atrasado', van2) from _v;
select marcar_pago('f1000000-0000-0000-0000-000000000002', s, 70) from _v;
reset role;
select results_eq($$select * from pg_temp.custo(2)$$, $$values ('Van 3'::text, 300::numeric)$$,
                  'vale lançado depois do pago: custo = ganho (300), só na Van 3');

-- ================================================================ 3: escala trocada depois do pago
set local role authenticated;
select marcar_pago('f1000000-0000-0000-0000-000000000003', w, 80) from _v;
reset role;
select is((select congelado -> 'vans_ganho' from semana_pagamento s, _v
           where prestador_id = 'f1000000-0000-0000-0000-000000000003' and s.semana = _v.w),
          (select jsonb_build_object(van2, 100) from _v), 'ganho congelado na van do dia (Van 2), sem o vale');
update escala set van_id = (select van1 from _v)
where prestador_id = 'f1000000-0000-0000-0000-000000000003' and data = (select w + 3 from _v);
select results_eq($$select * from pg_temp.custo(3)$$, $$values ('Van 2'::text, 100::numeric)$$,
                  'trocar a escala depois do pago não muda a van');

-- ================================================================ 4: dia esquecido numa semana já paga
set local role authenticated;
select marcar_pago('f1000000-0000-0000-0000-000000000004', w, 100) from _v;
reset role;
select pg_temp.escala(4, w + 2, van2) from _v;
set local role authenticated;
select marcar_pago('f1000000-0000-0000-0000-000000000004', s, 200) from _v;
reset role;
select is(pg_temp.aj(4), (select jsonb_build_array(jsonb_build_object('semana', w, 'valor', 100, 'ganho', 100)) from _v),
          'dia esquecido: correção de + 100, toda de ganho');
select results_eq($$select * from pg_temp.custo(4)$$, $$values ('Van 2'::text, 300::numeric)$$,
                  'a correção de ganho entra no "Pago" seguinte: 100 + 100 + 100 na Van 2');
-- com gente na escala do sábado, vale o mês do sábado (sem ninguém, o do pagamento: teste 232)
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000005', emp, 'Sábado', 'banhista', 'diaria' from _v;
select pg_temp.escala(5, s + 5, van1) from _v;
select is((select sum(valor) from priv.ganho_van('00000000-0000-0000-0000-000000000001', (select s + 5 from _v))
           where van_id = (select van2 from _v)) >= 200, true, 'ganho_van soma o congelado no mês do sábado');

-- ================================================================ resultado sem vales
set local role authenticated;
select ok(not (resultado_mes((select s - 1 from _v)) ? 'vales_sem_pagamento'), 'resultado_mes não fala mais de vales');
select ok(not (resultado_mes((select s - 1 from _v)) -> 'total' ? 'vales'), 'nem no total');

select * from finish();
rollback;
