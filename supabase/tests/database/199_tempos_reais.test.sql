-- 20261222000000 · U90: tempos reais e limite sugerido (20 dias ou mais com toques e ponto).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Rex', (select id from especie where nome = 'Cão'), 'P');

-- 22 dias passados na Van 1: turno 8h-16h; 4 banhos de 1 h (8h, 10h, 12h, 13h). Uso 6 h de 8 h; carga 4 → cabe 5,3.
-- dados prontos, sem os gatilhos da finalização
alter table atendimento disable trigger user;
alter table atendimento_item disable trigger user;
alter table escala disable trigger user;
alter table ponto disable trigger user;
create temporary table _d as select (priv.hoje() - g)::date as dia from generate_series(1, 22) g;
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select '00000000-0000-0000-0000-000000000001', d.dia, (select id from van where nome = 'Van 1'), p.id, p.funcao
from _d d cross join (select id, funcao from prestador order by nome limit 2) p;
insert into ponto (empresa_id, prestador_id, data, entrada, saida)
select '00000000-0000-0000-0000-000000000001', e.prestador_id, e.data,
       (e.data + time '08:00') at time zone 'America/Sao_Paulo', (e.data + time '16:00') at time zone 'America/Sao_Paulo'
from escala e;
insert into atendimento (empresa_id, data, van_id, cliente_id, ordem, situacao, hora_no_local, hora_iniciado, hora_finalizado)
select '00000000-0000-0000-0000-000000000001', d.dia, (select id from van where nome = 'Van 1'),
       'c1000000-0000-0000-0000-000000000001', h.o, 'finalizado',
       (d.dia + h.ini) at time zone 'America/Sao_Paulo', (d.dia + h.ini) at time zone 'America/Sao_Paulo',
       (d.dia + h.ini + interval '1 hour') at time zone 'America/Sao_Paulo'
from _d d cross join (values (1, time '08:00'), (2, time '10:00'), (3, time '12:00'), (4, time '13:00')) h(o, ini);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
select '00000000-0000-0000-0000-000000000001', a.id, 'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true
from atendimento a where a.cliente_id = 'c1000000-0000-0000-0000-000000000001';
alter table atendimento enable trigger user;
alter table atendimento_item enable trigger user;
alter table escala enable trigger user;
alter table ponto enable trigger user;
grant select on _d to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _r as select public.tempos_reais(120) as j;
select is((select (j -> 'deslocamento' ->> 'minutos')::int from _r), 60, 'deslocamento real: 1 h entre o Finalizado e a próxima chegada');
select is((select (s ->> 'minutos')::int from _r, jsonb_array_elements(j -> 'servicos') s where s ->> 'servico' = 'Banho' and s ->> 'porte' = 'P'),
          60, 'banho de porte P leva 60 min');
select is((select (v ->> 'dias')::int from _r, jsonb_array_elements(j -> 'vans') v where v ->> 'van' = 'Van 1'), 22, 'Van 1: 22 dias com dados');
select is((select (v ->> 'uso_medio')::int from _r, jsonb_array_elements(j -> 'vans') v where v ->> 'van' = 'Van 1'), 75, 'usou 75% do turno');
select is((select (v ->> 'limite_sugerido')::int from _r, jsonb_array_elements(j -> 'vans') v where v ->> 'van' = 'Van 1'), 5,
          'limite sugerido: 4 ÷ 0,75 = 5,3 → 5');
select is((select (d ->> 'limite_sugerido')::int from _r, jsonb_array_elements(j -> 'duplas') d), 5, 'a dupla do dia também: 5');
select ok((select v ->> 'limite_sugerido' is null from _r, jsonb_array_elements(j -> 'vans') v where v ->> 'van' = 'Van 2'),
          'Van 2 sem dados: sem sugestão');

reset role;
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000009', 'van@teste.local');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
values ('a0000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000001', 'van1', 'Van 1', 'van', (select id from van where nome = 'Van 1'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000009"}';
select throws_ok($$select public.tempos_reais(120)$$, '42501', null, 'a van não lê os tempos');

select * from finish();
rollback;
