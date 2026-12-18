-- Vários extras por pessoa na semana (Thábata 18/12/2026): cada extra com valor e motivo, somados no total da
-- semana; tirar um extra; van única da semana; semana paga recusa; van não lança.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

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
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001') as van1,
  (select id from van where nome = 'Van 2' and empresa_id = '00000000-0000-0000-0000-000000000001') as van2,
  priv.semana_de(priv.hoje()) - 7 as w,
  'f1000000-0000-0000-0000-000000000001'::uuid as p;
grant select on _v to authenticated;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select p, emp, 'Aaa Extra', 'banhista'::funcao_prestador, 'diaria'::forma_pagamento from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, p, 150, '2026-01-01'::date from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, w + 1, van1, p, 'banhista'::funcao_prestador from _v;

create function pg_temp.linha() returns jsonb language sql as
  $$ select x from _v, jsonb_array_elements(resumo_semana(_v.w) -> 'pessoas') x where x ->> 'nome' = 'Aaa Extra' $$;

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select adicionar_extra((select p from _v), (select w from _v), 10, 'x', null)$$, '42501', null, 'van não lança extra');
select is((select count(*)::int from semana_extra), 0, 'van não lê os extras');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select adicionar_extra((select p from _v), (select w from _v), 10, '  ', null)$$, '22023',
                 'Diga o motivo do extra', 'extra sem motivo recusado');
select throws_ok($$select adicionar_extra((select p from _v), (select w from _v), 0, 'x', null)$$, '22023',
                 'Valor inválido (desconto vai como vale)', 'extra zero recusado');
select lives_ok($$select adicionar_extra((select p from _v), (select w from _v), 150, 'Diária de 30/11', (select van2 from _v))$$,
                'primeiro extra');
select lives_ok($$select adicionar_extra((select p from _v), (select w from _v), 25.5, 'Frete do secador', null)$$,
                'segundo extra (sem van: fica a da semana)');
select is((select count(*)::int from semana_extra), 2, 'dois extras na semana');
select is((pg_temp.linha() ->> 'extra')::numeric, 175.5::numeric, 'extra da semana = soma dos dois');
-- os dois extras nascem na mesma transação (mesmo created_at): a ordem entre eles é a do id, que é sorteado
select ok(pg_temp.linha() ->> 'motivo_extra' in ('Diária de 30/11; Frete do secador', 'Frete do secador; Diária de 30/11'),
          'motivos juntos');
select is((pg_temp.linha() ->> 'total')::numeric, 325.5::numeric, 'total = diária + extras');
select is((select van_id from semana_pagamento, _v where prestador_id = _v.p), (select van2 from _v), 'van escolhida fica para a semana');

select lives_ok($$select remover_extra((select id from semana_extra where motivo = 'Frete do secador'))$$, 'tira um extra');
select is((pg_temp.linha() ->> 'extra')::numeric, 150::numeric, 'soma sem o extra tirado');

select lives_ok($$select marcar_pago((select p from _v), (select w from _v), 300)$$, 'paga a semana');
select throws_ok($$select remover_extra((select id from semana_extra limit 1))$$, '22023',
                 'Semana já paga: desmarque o pago para mudar o extra', 'semana paga não tira extra');

-- tirar o último extra (semana em aberto) zera o extra e a van
reset role;
update semana_pagamento set pago_em = null, pago_por = null, congelado = null;
set local role authenticated;
select lives_ok($$select remover_extra((select id from semana_extra limit 1))$$, 'tira o último');
select ok((select extra = 0 and motivo_extra is null and van_id is null from semana_pagamento, _v where prestador_id = _v.p),
          'sem extras: extra 0, sem motivo e sem van');

select * from finish();
rollback;
