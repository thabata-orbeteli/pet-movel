-- R58 · Semana negativa (D-074): vales maiores que o ganho → "Pago" com R$ 0 e o negativo entra como desconto
-- na semana seguinte, com aviso; desmarcar o pago desfaz o desconto; repartição por van soma o que foi pago
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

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

-- W = semana passada (toda no passado); S = semana de hoje
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  priv.semana_de(priv.hoje()) - 7 as w,
  priv.semana_de(priv.hoje()) as s;
grant select on _v to authenticated;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001', emp, 'Neg Diarista', 'banhista', 'diaria' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000001', 150, '2026-01-01' from _v;
-- ganho 300 (duas diárias em W) e vale 400
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, w + d, van1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador from _v, (values (1), (2)) x(d);
insert into vale (empresa_id, prestador_id, data, valor, origem)
select emp, 'f1000000-0000-0000-0000-000000000001', w + 1, 400, 'carlos' from _v;

create function pg_temp.p(r jsonb) returns jsonb language sql as
  $$ select x from jsonb_array_elements(r -> 'pessoas') x where x ->> 'nome' = 'Neg Diarista' $$;
create function pg_temp.cong(sem date) returns jsonb language sql as
  $$ select congelado from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000001' and semana = sem $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((select (pg_temp.p(resumo_semana(w)) ->> 'total')::numeric from _v), -100::numeric, 'semana de W fica − 100');
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), -100)$$,
                'semana negativa pode ser marcada paga (conferindo o total que a tela mostrou)');
select ok((select (pg_temp.cong(w) ->> 'total')::numeric = 0 and (pg_temp.cong(w) ->> 'saldo_seguinte')::numeric = -100 from _v),
          'pago R$ 0 e − 100 guardado para a semana seguinte');
select is((select coalesce(sum(value::numeric), 0) from _v, jsonb_each_text(pg_temp.cong(w) -> 'vans')), 0::numeric,
          'repartição por van da semana negativa soma o que foi pago (R$ 0)');
select is((select (pg_temp.p(resumo_semana(s)) ->> 'ajuste_auto')::numeric from _v), -100::numeric,
          'o negativo entra como desconto na semana seguinte');
select is((select pg_temp.p(resumo_semana(s)) -> 'ajuste_semanas' -> 0 from _v),
          (select jsonb_build_object('semana', w, 'valor', -100, 'saldo', -100) from _v), 'marcado como saldo da semana de W');

reset role;
select is((select count(*)::int from aviso where tipo = 'semana_negativa' and van_id is null and resolvido_em is null
           and texto like '%Neg Diarista fechou negativa%− R$ 100,00 entra como desconto%'), 1, 'aviso para o Carlos');
set local role authenticated;

-- desmarcar o pago desfaz o desconto
select lives_ok($$select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 'errei')$$, 'desmarca');
select is((select coalesce((pg_temp.p(resumo_semana(s)) ->> 'ajuste_auto')::numeric, 0) from _v), 0::numeric, 'e o desconto some');
select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v));
reset role;
select is((select count(*)::int from aviso where tipo = 'semana_negativa' and resolvido_em is null), 1,
          'pagar de novo não duplica o aviso aberto');
-- correção depois do pago: vale de 30 em W lançado na Van 2 (o desconto passa a − 130)
insert into vale (empresa_id, prestador_id, data, valor, origem, van_id)
select emp, 'f1000000-0000-0000-0000-000000000001', w + 2, 30, 'carlos', (select id from van where nome = 'Van 2') from _v;
set local role authenticated;
select is((select pg_temp.p(resumo_semana(s)) -> 'ajuste_semanas' -> 0 from _v),
          (select jsonb_build_object('semana', w, 'valor', -130, 'saldo', -100) from _v), 'saldo − 100 e correção − 30');

-- semana seguinte sem nenhum dia: não paga R$ 0 de novo (o saldo continua)
select throws_like($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v))$$,
                   '%sem dias nesta semana: o saldo negativo continua%', 'sem dias: não paga só o saldo');
select is((select marcar_todos_pagos(s) -> 'pagos' from _v), '0'::jsonb, 'marcar todos também não');

-- trabalhou na semana seguinte (domingo, uma diária): 150 − 130 = 20
reset role;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, s - 1, van1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador from _v;
set local role authenticated;
select is((select (pg_temp.p(resumo_semana(s)) ->> 'total')::numeric from _v), 20::numeric, 'ganho 150 − saldo 100 − vale 30 = 20');
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v), 20)$$, 'paga 20');
select is((select coalesce((pg_temp.p(resumo_semana(s + 7)) ->> 'ajuste_auto')::numeric, 0) from _v), 0::numeric,
          'o saldo foi descontado uma vez só');
select is((select pg_temp.cong(s) -> 'vans' from _v),
          (select jsonb_build_object(van1, 50, (select id from van where nome = 'Van 2'), -30) from _v),
          'por van: o saldo sai da Van 1 (onde ficou) e o vale corrigido da Van 2');
select throws_like($$select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 'x')$$,
                   '%desmarque primeiro a mais recente%', 'com a seguinte paga, a negativa não se desmarca');

select * from finish();
rollback;
