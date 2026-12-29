-- Vale descontado na semana seguinte, escolhido em cada vale (Thábata 29/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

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

-- w = semana passada; s = semana de hoje. Ganho 350 em cada uma.
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as van1,
  priv.semana_de(priv.hoje()) - 7 as w, priv.semana_de(priv.hoje()) as s;
grant select on _v to authenticated;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000001', emp, 'Vale Diarista', 'banhista', 'diaria' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000001', 350, '2026-01-01' from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, x.d, van1, 'f1000000-0000-0000-0000-000000000001'::uuid, 'banhista'::funcao_prestador
from _v, lateral (values (w + 1), (s - 1)) x(d);

create function pg_temp.total(sem date) returns numeric language sql as
  $$ select (x ->> 'total')::numeric from jsonb_array_elements(resumo_semana(sem) -> 'pessoas') x where x ->> 'nome' = 'Vale Diarista' $$;
create temporary table _ids (n int, id uuid);
grant all on _ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into _ids select 1, lancar_vale('f1000000-0000-0000-0000-000000000001', (select w + 1 from _v), 150, null, (select van1 from _v));
select is((select pg_temp.total(w) from _v), 200::numeric, 'sem escolher: desconta na própria semana');
select lives_ok($$select adiar_vale((select id from _ids where n = 1), true)$$, 'passa para a semana seguinte');
select is((select pg_temp.total(w) from _v), 350::numeric, 'a semana do vale paga o direito inteiro');
select is((select pg_temp.total(s) from _v), 200::numeric, 'e os 150 descontam na seguinte');
select is((select data from vale where id = (select id from _ids where n = 1)), (select w + 1 from _v), 'o dia do vale não muda');
select lives_ok($$select adiar_vale((select id from _ids where n = 1), false)$$, 'volta para a semana dele');
select is((select array[pg_temp.total(w), pg_temp.total(s)] from _v), array[200, 350]::numeric[], 'as duas semanas voltam');

insert into _ids select 2, lancar_vale('f1000000-0000-0000-0000-000000000001', (select w + 2 from _v), 50, null, (select van1 from _v), true);
select is((select array[pg_temp.total(w), pg_temp.total(s)] from _v), array[200, 300]::numeric[], 'lançado já para a semana seguinte');

-- semana paga: congela sem o vale adiado e trava a escolha
select adiar_vale((select id from _ids where n = 1), true);
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 350)$$, 'paga 350');
select is((select pg_temp.total(s) from _v), 150::numeric, 'a seguinte desconta 150 + 50, uma vez só');
select throws_like($$select adiar_vale((select id from _ids where n = 1), false)$$, '%Semana já paga%', 'com a semana paga, não muda');
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v), 150)$$, 'paga a seguinte');
select is((select coalesce(pg_temp.total(s + 7), 0) from _v), 0::numeric, 'nada sobra para depois');

-- adiado maior que o direito da seguinte: vira saldo negativo como qualquer vale
select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v), 'teste');
select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 'teste');
insert into _ids select 3, lancar_vale('f1000000-0000-0000-0000-000000000001', (select w + 3 from _v), 400, null, (select van1 from _v), true);
select is((select pg_temp.total(s) from _v), -250::numeric, 'maior que o direito: a seguinte fica negativa');
select apagar_vale((select id from _ids where n = 3), 'errado');
select is((select pg_temp.total(s) from _v), 150::numeric, 'apagar o vale adiado tira o desconto');
select throws_ok($$select adiar_vale((select id from _ids where n = 3), true)$$, 'P0002', null, 'vale apagado não muda');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select adiar_vale((select id from _ids where n = 1), true)$$, '42501', null, 'a van não muda a semana do vale');
reset role;
select throws_ok($$update vale set descontar_em = data + 30 where id = (select id from _ids where n = 1)$$, '23514', null, 'só a semana seguinte');

-- virada do mês (datas fixas): direito de 350 e vale de 150 em 29/10, descontado em 02/11, no giro e no relatório
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000002', emp, 'Virada', 'banhista', 'diaria' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000002', 350, '2026-01-01' from _v;
create temporary table _g as select priv.giro_prestadores(emp, '2026-11-01') as antes from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-10-29', van1, 'f1000000-0000-0000-0000-000000000002', 'banhista' from _v;
insert into vale (id, empresa_id, prestador_id, data, valor, origem)
select 'f2000000-0000-0000-0000-000000000001', emp, 'f1000000-0000-0000-0000-000000000002', '2026-10-29', 150, 'carlos' from _v;
select is((select priv.giro_prestadores(emp, '2026-11-01') - antes from _v, _g), 200::numeric, 'giro de outubro: 350 − 150');
update vale set descontar_em = '2026-11-02' where id = 'f2000000-0000-0000-0000-000000000001';
select is((select priv.giro_prestadores(emp, '2026-11-01') - antes from _v, _g), 200::numeric, 'adiado: o giro de outubro não muda, o dinheiro já saiu');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create function pg_temp.vales_mes(m date) returns numeric language sql as
  $$ select (x ->> 'vales')::numeric from jsonb_array_elements(relatorio_prestadores_mes(m) -> 'pessoas') x where x ->> 'nome' = 'Virada' $$;
select is(pg_temp.vales_mes('2026-10-01'), 150::numeric, 'relatório do mês: o vale fica no mês em que saiu');
select is(coalesce(pg_temp.vales_mes('2026-11-01'), 0), 0::numeric, 'e não aparece no mês seguinte');
reset role;

select * from finish();
rollback;
