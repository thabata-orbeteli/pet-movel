-- R26 · Cliente com duas posições no mesmo dia: mesmo resultado projetando junto ou separado
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from servico where nome = 'Banho') as banho,
  (select id from servico where nome = 'Tosa da raça') as tosa,
  (select id from especie where nome = 'Cão') as cao,
  priv.hoje() + 27 as ate;
select ok((select tosa from _v) is not null, 'cenário: serviço de tosa existe no seed');

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Cond. A', '09010000');
-- A: duas posições criadas juntas; B: a de banho primeiro; C: a de tosa primeiro
insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-00000000000a', 'Junto', 'c0000000-0000-0000-0000-000000000001', '1', '1'),
  ('c1000000-0000-0000-0000-00000000000b', 'Banho antes', 'c0000000-0000-0000-0000-000000000001', '1', '2'),
  ('c1000000-0000-0000-0000-00000000000c', 'Tosa antes', 'c0000000-0000-0000-0000-000000000001', '1', '3');
insert into pet (id, cliente_id, nome, especie_id, porte)
select ('b0000000-0000-0000-0000-00000000000' || x)::uuid, ('c1000000-0000-0000-0000-00000000000' || x)::uuid, 'Thor', (select cao from _v), 'P'
from unnest(array['a', 'b', 'c']) x;

-- posição "banho": semanal, terça, 2º da lista; posição "tosa": semanal, terça, 5º da lista
create function pg_temp.posicao(p_cliente text, p_tipo text) returns uuid language sql as $$
  with r as (
    insert into recorrencia (cliente_id, frequencia, dia_semana, van_id, posicao, vigencia_inicio)
    values (('c1000000-0000-0000-0000-00000000000' || p_cliente)::uuid, 'semanal', 2, (select van1 from _v),
            case p_tipo when 'banho' then 2 else 5 end, priv.hoje())
    returning id
  ), i as (
    insert into recorrencia_item (recorrencia_id, pet_id, servico_id)
    select r.id, ('b0000000-0000-0000-0000-00000000000' || p_cliente)::uuid,
           case p_tipo when 'banho' then (select banho from _v) else (select tosa from _v) end
    from r returning recorrencia_id
  ) select recorrencia_id from i
$$;
-- resultado de um cliente: cada dia com a van e os pets/serviços
create function pg_temp.resultado(p_cliente text) returns text language sql as $$
  select string_agg(format('%s %s [%s]', a.data, v.nome,
           (select string_agg(p.nome || '/' || s.nome, ', ' order by s.nome) from atendimento_item i
              join pet p on p.id = i.pet_id join servico s on s.id = i.servico_id where i.atendimento_id = a.id)),
         '; ' order by a.data)
  from atendimento a join van v on v.id = a.van_id
  where a.cliente_id = ('c1000000-0000-0000-0000-00000000000' || p_cliente)::uuid
$$;

create temporary table _r (cliente text, tipo text, id uuid);
insert into _r values ('a', 'banho', pg_temp.posicao('a', 'banho')), ('a', 'tosa', pg_temp.posicao('a', 'tosa'));
select projetar_agenda((select ate from _v));

insert into _r values ('b', 'banho', pg_temp.posicao('b', 'banho'));
select projetar_agenda((select ate from _v), (select id from _r where cliente = 'b'));
insert into _r values ('b', 'tosa', pg_temp.posicao('b', 'tosa'));
select projetar_agenda((select ate from _v), (select id from _r where cliente = 'b' and tipo = 'tosa'));

insert into _r values ('c', 'tosa', pg_temp.posicao('c', 'tosa'));
select projetar_agenda((select ate from _v), (select id from _r where cliente = 'c'));
insert into _r values ('c', 'banho', pg_temp.posicao('c', 'banho'));
select projetar_agenda((select ate from _v), (select id from _r where cliente = 'c' and tipo = 'banho'));

select ok(pg_temp.resultado('a') like '%Thor/Banho, Thor/Tosa da raça%', 'junto: um atendimento por dia com banho e tosa');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-00000000000a'),
          (select count(distinct data)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-00000000000a'),
          'junto: nenhum dia com dois atendimentos');
select is(pg_temp.resultado('b'), pg_temp.resultado('a'), 'separado (banho antes) = junto');
select is(pg_temp.resultado('c'), pg_temp.resultado('a'), 'separado (tosa antes) = junto');
select is((select ordem from atendimento where cliente_id = 'c1000000-0000-0000-0000-00000000000a' order by data limit 1), 2,
          'van e ordem vêm da posição com menor número na lista');

-- rodar de novo não duplica nem perde itens
create temporary table _antes as select pg_temp.resultado('a') as a, (select count(*) from atendimento_item) as itens;
select projetar_agenda((select ate from _v));
select projetar_agenda((select ate from _v), (select id from _r where cliente = 'a' and tipo = 'tosa'));
select is((pg_temp.resultado('a'), (select count(*) from atendimento_item))::text, (select (a, itens)::text from _antes),
          'projetar de novo não duplica nem perde');

-- encerrar a posição de tosa: os dias ficam, só com banho
select encerrar_recorrencia((select id from _r where cliente = 'a' and tipo = 'tosa'), priv.hoje());
select ok(pg_temp.resultado('a') not like '%Tosa%' and pg_temp.resultado('a') like '%Thor/Banho%'
          and (select count(*) from atendimento where cliente_id = 'c1000000-0000-0000-0000-00000000000a') > 0,
          'encerrar uma das posições tira só os itens dela');

-- encerrar a posição "dona" do dia (banho em B): o dia continua, com a tosa
select encerrar_recorrencia((select id from _r where cliente = 'b' and tipo = 'banho'), priv.hoje());
select ok(pg_temp.resultado('b') not like '%Banho%' and pg_temp.resultado('b') like '%Thor/Tosa%',
          'encerrar a posição dona do dia mantém o dia com a outra posição');
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-00000000000b'),
          (select count(distinct data)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-00000000000b'),
          'continua um atendimento por dia');

select * from finish();
rollback;
