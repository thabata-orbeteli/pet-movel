-- 20261220200000 · Mudar a agenda fixa (quinzenal -> semanal) leva também o dia já mexido na Agenda para a posição nova
-- (caso Claudia, Tata 20/12): o card passa a mostrar "semanal", e o que o Carlos ajustou (van) fica.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Claudia', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Rex', (select id from especie where nome = 'Cão'), 'M');

-- segunda-feira daqui a 2 a 3 semanas, e a quinzena que cai nela
create temporary table _v as
select x.dia, case when public.semana_ciclo(x.dia) in ('A', 'C') then 'AC' else 'BD' end as quinzena
from (select (date_trunc('week', priv.hoje())::date + 14) as dia) x;
grant select on _v to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lives_ok($$select public.criar_recorrencia('c1000000-0000-0000-0000-000000000001',
    jsonb_build_object('frequencia', 'quinzenal', 'quinzena', (select quinzena from _v), 'dia_semana', 1,
                       'van_id', (select id from van where nome = 'Van 1'), 'vigencia_inicio', priv.hoje()),
    jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-000000000001', 'servico_id', (select id from servico where nome = 'Banho'))))$$,
  'quinzenal criada');

-- o Carlos troca a van do dia na Agenda (dia mexido)
update atendimento set van_id = (select id from van where nome = 'Van 2')
where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data = (select dia from _v);
select ok((select alterado_manualmente from atendimento
           where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data = (select dia from _v)), 'o dia ficou mexido');

select lives_ok($$select public.alterar_recorrencia((select id from recorrencia where cliente_id = 'c1000000-0000-0000-0000-000000000001'),
                   (select dia from _v), '{"frequencia": "semanal"}'::jsonb)$$, 'muda para semanal a partir do dia');

select is((select r.frequencia::text from atendimento a join recorrencia r on r.id = a.recorrencia_id
           where a.cliente_id = 'c1000000-0000-0000-0000-000000000001' and a.data = (select dia from _v)),
          'semanal', 'o dia mexido agora é da posição semanal');
select is((select v.nome from atendimento a join van v on v.id = a.van_id
           where a.cliente_id = 'c1000000-0000-0000-0000-000000000001' and a.data = (select dia from _v)),
          'Van 2', 'e a van que o Carlos escolheu continua');

select * from finish();
rollback;
