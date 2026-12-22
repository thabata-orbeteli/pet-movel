-- 0189 · Agenda fixa com dados reais desde uma data passada (Thábata 16/12): posição nova em data passada monta
-- os dias que já foram; encerrar em data passada tira os dias que ninguém mexeu; antes dos dados reais, recusa.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

-- início: 14 dias atrás (se cair no domingo, 13); dados reais desde 15 dias atrás
create temporary table _v as
select x.ini, extract(isodow from x.ini)::int as dia
from (select case when extract(isodow from priv.hoje() - 14) = 7 then priv.hoje() - 13 else priv.hoje() - 14 end as ini) x;
grant select on _v to authenticated;
update empresa set dados_reais_desde = priv.hoje() - 15 where id = '00000000-0000-0000-0000-000000000001';

insert into cliente (id, empresa_id, nome, cep) values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Rex', (select id from especie where nome = 'Cão'), 'M');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create function pg_temp.criar(p_ini date) returns uuid language sql as $$
  select public.criar_recorrencia('c1000000-0000-0000-0000-000000000001',
    jsonb_build_object('frequencia', 'semanal', 'dia_semana', (select dia from _v), 'van_id', (select id from van where nome = 'Van 1'),
                       'vigencia_inicio', p_ini),
    jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-000000000001', 'servico_id', (select id from servico where nome = 'Banho'))))
$$;

select throws_ok($$select pg_temp.criar(priv.hoje() - 16)$$, '22023', null, 'antes dos dados reais: recusada');
select lives_ok($$select pg_temp.criar((select ini from _v))$$, 'posição nova em data passada (depois dos dados reais) é aceita');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001'
            and data >= (select ini from _v) and data < priv.hoje()),
          (select count(*)::int from generate_series((select ini from _v), priv.hoje() - 1, interval '1 day') d
            where extract(isodow from d) = (select dia from _v)),
          'os dias que já foram ficam montados (agendados)');
select ok((select count(*) from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001' and data >= priv.hoje()) > 0,
          'e os próximos também');

select throws_ok($$select public.encerrar_recorrencia((select id from recorrencia limit 1), priv.hoje() - 16)$$, '22023', null,
                 'encerrar antes dos dados reais: recusado');
select lives_ok($$select public.encerrar_recorrencia((select id from recorrencia limit 1), (select ini from _v) + 1)$$,
                'encerrar em data passada (depois dos dados reais) é aceito');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001'), 1,
          'fica só o primeiro dia; os outros, que ninguém mexeu, saem');

-- 0194: "Mudar o dia" (aqui, trocar de van) a partir de um dia que já passou
select lives_ok($$select pg_temp.criar((select ini from _v))$$, 'posição nova de novo');
select lives_ok($$select public.alterar_recorrencia((select id from recorrencia where vigencia_fim is null order by created_at desc limit 1),
                   (select ini from _v) + 7, jsonb_build_object('van_id', (select id from van where nome = 'Van 2')))$$,
                'mudar a partir de um dia passado (depois dos dados reais) é aceito');
select is((select count(*)::int from atendimento a join van v on v.id = a.van_id
           where a.cliente_id = 'c1000000-0000-0000-0000-000000000001' and a.data >= (select ini from _v) + 7 and v.nome = 'Van 2'), 0,
          'U105: mudar a posição não troca a van dos dias (a van vem do dia, não da posição)');

select * from finish();
rollback;
