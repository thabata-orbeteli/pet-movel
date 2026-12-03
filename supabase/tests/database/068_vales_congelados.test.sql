-- R63 · Vales no resultado congelados no "Pago": vale apagado ou lançado depois do pago conta uma vez,
-- e apagar vale ou trocar escala depois do pago não muda a van do vale
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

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
from _v, (values (1, 'Apaga'), (2, 'Atrasado'), (3, 'Escala'), (4, 'Sem pago')) x(n, nome);
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, 100, '2026-01-01' from _v, generate_series(1, 4) n;
create function pg_temp.escala(p_n int, p_data date, p_van uuid) returns void language sql as $$
  insert into escala (empresa_id, data, van_id, prestador_id, funcao)
  values ('00000000-0000-0000-0000-000000000001', p_data, p_van, ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, 'banhista') $$;
select pg_temp.escala(1, w + 1, van1), pg_temp.escala(1, w + 2, van1), pg_temp.escala(1, s - 1, van1) from _v;
select pg_temp.escala(2, w + 1, van3), pg_temp.escala(2, w + 2, van3), pg_temp.escala(2, s - 1, van3) from _v;
select pg_temp.escala(3, w + 3, van2) from _v;
insert into vale (id, empresa_id, prestador_id, data, valor, origem, van_id)
select 'fa000000-0000-0000-0000-000000000001'::uuid, emp, 'f1000000-0000-0000-0000-000000000001'::uuid, w + 1, 30::numeric, 'carlos'::text, van2 from _v union all
select 'fa000000-0000-0000-0000-000000000003', emp, 'f1000000-0000-0000-0000-000000000003', w + 3, 20, 'carlos', null from _v union all
select 'fa000000-0000-0000-0000-000000000004', emp, 'f1000000-0000-0000-0000-000000000004', s - 1, 15, 'carlos', van1 from _v;

-- custo de uma pessoa por van nas semanas W e S: pago (repartição congelada) + vales congelados
create function pg_temp.custo(p_n int) returns table (van text, valor numeric) language sql as $$
  with meses as (select distinct date_trunc('month', x + 5)::date as m from _v, unnest(array[w, s]) x),
  so as (  -- só a pessoa: semanas dela
    select s.semana from semana_pagamento s where s.prestador_id = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid
  ),
  t as (
    select p.van_id, p.valor from so, lateral priv.partes_pago('00000000-0000-0000-0000-000000000001',
      ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, so.semana) p
    union all
    select v.van_id, v.valor from so, lateral priv.vales_congelados('00000000-0000-0000-0000-000000000001',
      ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid, so.semana) v
    union all
    select (v.key)::uuid, (v.value #>> '{}')::numeric
    from semana_pagamento s, jsonb_each(coalesce(s.congelado -> 'vales_ajuste', '{}'::jsonb)) a, jsonb_each(a.value) v
    where s.prestador_id = ('f1000000-0000-0000-0000-00000000000' || p_n)::uuid and s.pago_em is not null
  )
  select vn.nome, sum(t.valor) from t join van vn on vn.id = t.van_id group by vn.nome having sum(t.valor) <> 0 order by vn.nome
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- ================================================================ 1: vale apagado depois do pago
select marcar_pago('f1000000-0000-0000-0000-000000000001', w, 170) from _v;
select apagar_vale('fa000000-0000-0000-0000-000000000001', 'pessoa errada');
select marcar_pago('f1000000-0000-0000-0000-000000000001', s, 130) from _v;
reset role;
select is((select congelado -> 'vales_ajuste' from semana_pagamento s, _v
           where prestador_id = 'f1000000-0000-0000-0000-000000000001' and s.semana = _v.s),
          (select jsonb_build_object(w::text, jsonb_build_object(van2, -30)) from _v),
          'a semana seguinte guarda a parte de vale do ajuste (− 30 na Van 2)');
select results_eq($$select * from pg_temp.custo(1)$$, $$values ('Van 1'::text, 300::numeric)$$,
                  'vale apagado depois do pago: custo = ganho (300), sem contar o vale duas vezes');

-- ================================================================ 2: vale lançado numa semana já paga
set local role authenticated;
select marcar_pago('f1000000-0000-0000-0000-000000000002', w, 200) from _v;
select lancar_vale('f1000000-0000-0000-0000-000000000002', w + 1, 30, 'atrasado', van2) from _v;
select marcar_pago('f1000000-0000-0000-0000-000000000002', s, 70) from _v;
reset role;
select results_eq($$select * from pg_temp.custo(2)$$, $$values ('Van 3'::text, 300::numeric)$$,
                  'vale lançado depois do pago: custo = ganho (300); a Van 2 paga − 30 e o vale de 30 se anulam');
select is((select (congelado #>> array['vales_ajuste', (select w::text from _v), (select van2::text from _v)])::numeric
           from semana_pagamento s, _v where prestador_id = 'f1000000-0000-0000-0000-000000000002' and s.semana = _v.s),
          30::numeric, 'o vale atrasado entra uma vez, na semana que descontou');

-- ================================================================ 3: escala trocada e vale apagado depois do pago
set local role authenticated;
select marcar_pago('f1000000-0000-0000-0000-000000000003', w, 80) from _v;
reset role;
select is((select congelado -> 'vans_vales' from semana_pagamento s, _v
           where prestador_id = 'f1000000-0000-0000-0000-000000000003' and s.semana = _v.w),
          (select jsonb_build_object(van2, 20) from _v), 'vale sem van fica na van do dia (Van 2), congelado');
update escala set van_id = (select van1 from _v)
where prestador_id = 'f1000000-0000-0000-0000-000000000003' and data = (select w + 3 from _v);
select results_eq($$select * from pg_temp.custo(3)$$, $$values ('Van 2'::text, 100::numeric)$$,
                  'trocar a escala depois do pago não muda a van do vale nem do pago');
select is((select sum(valor) from priv.vales_congelados('00000000-0000-0000-0000-000000000001',
             'f1000000-0000-0000-0000-000000000003', (select w from _v))), 20::numeric,
          'vales congelados da semana continuam 20');

-- ================================================================ 4: vale de semana sem pago
-- a semana de hoje ainda não terminou: não avisa; um vale na semana passada (encerrada, sem pago) avisa no mês do sábado
select is(priv.vales_sem_pagamento('00000000-0000-0000-0000-000000000001', (select s + 5 from _v)), 0::numeric,
          'vale da semana em andamento não é aviso');
insert into vale (empresa_id, prestador_id, data, valor, origem, van_id)
select emp, 'f1000000-0000-0000-0000-000000000004', w + 1, 15, 'carlos', van1 from _v;
select is(priv.vales_sem_pagamento('00000000-0000-0000-0000-000000000001', (select w + 5 from _v)), 15::numeric,
          'vale de semana encerrada e não paga aparece à parte, no mês do sábado');
set local role authenticated;
select ok(resultado_mes((select s - 1 from _v)) ? 'vales_sem_pagamento', 'resultado_mes devolve vales_sem_pagamento');

-- semana paga antes da R63 (sem vans_vales): repartida com os dados de agora
reset role;
alter table semana_pagamento disable trigger congelar_vans_vales;
update semana_pagamento set congelado = congelado - 'vans_vales' - 'vales_ajuste'
where prestador_id = 'f1000000-0000-0000-0000-000000000003';
select is((select sum(valor) from priv.vales_congelados('00000000-0000-0000-0000-000000000001',
             'f1000000-0000-0000-0000-000000000003', (select w from _v))), 20::numeric,
          'sem vales congelados (semana antiga), soma os vales da semana');

select * from finish();
rollback;
