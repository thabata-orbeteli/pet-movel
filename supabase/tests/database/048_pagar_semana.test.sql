-- T58 · Pagar a semana: congela, pagar duas vezes não duplica, correção depois do pago vira ajuste na semana
-- aberta (uma vez só), desmarcar com motivo e registro, pendências impedem pagar
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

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
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, funcao::funcao_prestador, forma::forma_pagamento
from _v, (values (1, 'Aaa Hora', 'tosador', 'hora'), (2, 'Aab Diaria', 'banhista', 'diaria'), (3, 'Aac Pendente', 'tosador', 'hora')) x(n, nome, funcao, forma);
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, v, '2026-01-01'::date
from _v, (values (1, 20), (2, 150), (3, 20)) x(n, v);
-- Hora: 8 h na segunda de W (09h às 18h − 1 h de almoço marcada: o desconto automático muda conforme a data)
insert into ponto (empresa_id, prestador_id, data, entrada, saida_almoco, volta_almoco, saida)
select emp, 'f1000000-0000-0000-0000-000000000001', w,
       (w::timestamp + interval '9 hours') at time zone 'America/Sao_Paulo',
       (w::timestamp + interval '12 hours') at time zone 'America/Sao_Paulo', (w::timestamp + interval '13 hours') at time zone 'America/Sao_Paulo', (w::timestamp + interval '18 hours') at time zone 'America/Sao_Paulo' from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, w + 1, van1, 'f1000000-0000-0000-0000-000000000002'::uuid, 'banhista'::funcao_prestador from _v union all
select emp, w + 2, van1, 'f1000000-0000-0000-0000-000000000003', 'tosador' from _v;   -- sem ponto: pendente

create function pg_temp.p(r jsonb, n text) returns jsonb language sql as
  $$ select x from jsonb_array_elements(r -> 'pessoas') x where x ->> 'nome' = n $$;

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v))$$, '42501', null, 'van não marca pago');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 150)$$, '22023',
                 'O valor mudou (agora R$ 160,00): confira antes de marcar como pago', 'total diferente do que a tela mostrou');
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 160)$$, 'marca pago');
select ok((select pago_por = 'a0000000-0000-0000-0000-000000000001' and (congelado ->> 'total')::numeric = 160
           from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000001'), 'grava quem pagou e congela 160');
create temporary table _antes as select pago_em from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000001';
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v))$$, 'pagar de novo não dá erro');
select is((select count(*)::int from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000001'), 1, 'e não duplica');
select ok((select s.pago_em = a.pago_em from semana_pagamento s, _antes a where s.prestador_id = 'f1000000-0000-0000-0000-000000000001'),
          'nem muda a hora do pagamento');
select throws_ok($$select definir_extra('f1000000-0000-0000-0000-000000000001', (select w from _v), 10, 'x')$$, '22023',
                 'Semana já paga: desmarque o pago para mudar o extra', 'extra em semana paga recusado');

-- correção do ponto depois do pago: saiu às 19h (mais 1 h = 20)
reset role;
update ponto set saida = saida + interval '1 hour' where prestador_id = 'f1000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((select (pg_temp.p(resumo_semana(w), 'Aaa Hora') ->> 'total')::numeric from _v), 160::numeric,
          'semana paga continua com o valor pago');
select is((select (pg_temp.p(resumo_semana(s), 'Aaa Hora') ->> 'ajuste_auto')::numeric from _v), 20::numeric,
          'a diferença entra como ajuste na semana aberta');
select is((select pg_temp.p(resumo_semana(s), 'Aaa Hora') -> 'ajuste_semanas' -> 0 ->> 'semana' from _v), (select w::text from _v),
          'com a semana de origem');

-- paga a semana aberta: o ajuste vai junto e não aparece de novo
select marcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v));
select is((select (congelado ->> 'ajuste_auto')::numeric from semana_pagamento s, _v
           where prestador_id = 'f1000000-0000-0000-0000-000000000001' and s.semana = _v.s), 20::numeric, 'ajuste pago junto');
select is((select coalesce((pg_temp.p(resumo_semana(s + 7), 'Aaa Hora') ->> 'ajuste_auto')::numeric, 0) from _v), 0::numeric,
          'e não aparece de novo');

-- desmarcar
select throws_ok($$select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select w from _v), 'erro')$$, '22023',
                 'Há semana paga depois desta: desmarque primeiro a mais recente', 'desmarcar antiga com mais nova paga recusado');
select throws_ok($$select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v), ' ')$$, '22023',
                 'Diga o motivo', 'desmarcar exige motivo');
select desmarcar_pago('f1000000-0000-0000-0000-000000000001', (select s from _v), 'Pix não foi');
select ok((select pago_em is null and desmarcado_por = 'a0000000-0000-0000-0000-000000000001' and motivo_desmarcado = 'Pix não foi'
           from semana_pagamento s, _v where prestador_id = 'f1000000-0000-0000-0000-000000000001' and s.semana = _v.s),
          'desmarcar registra quem e por quê');
select is((select (pg_temp.p(resumo_semana(s), 'Aaa Hora') ->> 'ajuste_auto')::numeric from _v), 20::numeric,
          'desmarcado: o ajuste volta a aparecer');

-- pendências
select throws_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000003', (select w from _v))$$, '22023',
                 'Não dá para marcar como pago: tem dia de ponto pendente: corrija o ponto antes de pagar', 'ponto pendente impede pagar');
select is((select marcar_todos_pagos(w) from _v),
          '{"pagos": 1, "pulados": [{"nome": "Aac Pendente", "motivo": "tem dia de ponto pendente: corrija o ponto antes de pagar"}]}'::jsonb,
          'marcar todos: paga quem pode e diz quem ficou');
select ok((select pago_em is not null from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000002'), 'diarista pago');

-- semana paga não muda: valor novo com vigência dentro dela é recusado
reset role;
select throws_like($$insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
                    select emp, 'f1000000-0000-0000-0000-000000000002', 160, w + 1 from _v$$,
                   '%já foi paga: o valor novo vale a partir de%', 'valor retroativo em semana paga recusado');
-- total negativo
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'f1000000-0000-0000-0000-000000000004', emp, 'Aad Negativo', 'banhista', 'diaria' from _v;
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio)
select emp, 'f1000000-0000-0000-0000-000000000004', 150, '2026-01-01' from _v;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, w + 3, (select id from van where nome = 'Van 2'), 'f1000000-0000-0000-0000-000000000004', 'banhista' from _v;
insert into vale (empresa_id, prestador_id, data, valor, origem) select emp, 'f1000000-0000-0000-0000-000000000004', w + 3, 400, 'carlos' from _v;
set local role authenticated;
-- R58 (D-074): o negativo agora paga R$ 0 e vai para a semana seguinte (detalhes no 059_semana_negativa)
select lives_ok($$select marcar_pago('f1000000-0000-0000-0000-000000000004', (select w from _v))$$, 'total negativo paga R$ 0');
select ok((select (congelado ->> 'total')::numeric = 0 and (congelado ->> 'saldo_seguinte')::numeric = -250
           from semana_pagamento where prestador_id = 'f1000000-0000-0000-0000-000000000004'), 'e leva − 250 para a semana seguinte');

select * from finish();
rollback;
