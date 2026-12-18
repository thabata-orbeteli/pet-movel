-- Cancelar atendimento finalizado (Thábata 18/12/2026): só admin, com motivo; sai da fatura e das comissões;
-- semana já paga avisa; "Reativar" volta para em andamento e finalizar de novo refaz as comissões.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
set constraints all immediate;  -- a fatura se recalcula no fim de cada comando

select plan(14);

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
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra,
  (select id from prestador where nome = 'José Bispo') as bispo,
  priv.hoje() - 1 as dia;
grant select on _v to authenticated;

insert into tabela_preco (id, empresa_id, nome, vigencia_inicio)
select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela 2026', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001', s, cao, 'P', v from _v,
  (values ((select banho from _v), 50), ((select hidra from _v), 20)) x(s, v);
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select 'be000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'Rex', cao, 'P' from _v;

-- finalizado ontem na Van 1 com o Bispo: banho e hidratação (a hidratação dá comissão)
insert into escala (empresa_id, data, van_id, prestador_id, funcao) select emp, dia, van1, bispo, 'tosador' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_no_local, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, dia, van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now(), now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, 'a1000000-0000-0000-0000-000000000001',
       'be000000-0000-0000-0000-000000000001', s, true
from _v, (values ('11', (select banho from _v)), ('12', (select hidra from _v))) x(i, s);
select priv.gravar_valores('a1000000-0000-0000-0000-000000000001'), priv.gravar_comissoes('a1000000-0000-0000-0000-000000000001');

select ok((select count(*) from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000001') > 0,
  'antes: o finalizado tem comissão');

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select cancelar_finalizado('a1000000-0000-0000-0000-000000000001', 'x')$$, '42501', null, 'van não cancela finalizado');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select cancelar_finalizado('a1000000-0000-0000-0000-000000000001', '  ')$$, '22023', 'Diga o motivo do cancelamento',
  'motivo obrigatório');

-- fatura do mês já existe: tem que sair do total
select gerar_faturas(date_trunc('month', (select dia from _v))::date);
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 70::numeric, 'fatura antes: 50 + 20');

select is(cancelar_finalizado('a1000000-0000-0000-0000-000000000001', 'Finalizado por engano'), null, 'cancela sem aviso');
select is((select situacao::text from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'cancelado', 'virou cancelado');
select is((select motivo_cancelamento from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'Finalizado por engano', 'motivo guardado');
select is((select count(*)::int from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 0, 'comissões saíram');
select is((select total from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 0::numeric, 'fatura recalculada sem ele');
select is(cancelar_finalizado('a1000000-0000-0000-0000-000000000001', 'de novo'), null, 'cancelar de novo não faz nada');

-- reativar volta para em andamento (a van já tinha tocado); finalizar de novo refaz as comissões
select reativar_atendimento('a1000000-0000-0000-0000-000000000001');
select is((select situacao::text from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), 'em_andamento', 'reativado: em andamento');
select finalizar_atendimento(gen_random_uuid(), 'a1000000-0000-0000-0000-000000000001', now(),
  array['17000000-0000-0000-0000-000000000011', '17000000-0000-0000-0000-000000000012']::uuid[]);
select ok((select count(*) from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000001') > 0,
  'finalizado de novo: comissões refeitas');

-- semana já paga: cancela e avisa
reset role;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select emp, bispo, priv.semana_de(dia), now(), 'a0000000-0000-0000-0000-000000000001'::uuid, '{}'::jsonb from _v;
set local role authenticated;
select matches(cancelar_finalizado('a1000000-0000-0000-0000-000000000001', 'Não aconteceu'), 'já foi paga', 'semana paga: avisa');

-- agendado não usa esta função
reset role;
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000002', emp, dia, van1, 'c1000000-0000-0000-0000-000000000001' from _v;
set local role authenticated;
select throws_ok($$select cancelar_finalizado('a1000000-0000-0000-0000-000000000002', 'x')$$, '22023', null, 'agendado: usar o Cancelar');

select * from finish();
rollback;
