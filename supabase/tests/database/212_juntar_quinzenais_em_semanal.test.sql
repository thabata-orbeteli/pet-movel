-- U100 · Duas quinzenais (A e C + B e D) no mesmo dia com os mesmos pets viram uma semanal; o resto fica
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

create temporary table _d as
select (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
       (select id from servico where nome = 'Banho') as banho, (select id from especie where nome = 'Cão') as cao,
       -- amanhã; no sábado, segunda: a fixa não aceita domingo
       priv.hoje() + case when extract(isodow from priv.hoje()) = 6 then 2 else 1 end as dia;

insert into cliente (empresa_id, id, nome, cep) values
  ('00000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000001', 'Semanal Duplicado', '01001000'),
  ('00000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000002', 'Pets Diferentes', '01001000');
insert into pet (empresa_id, id, cliente_id, nome, especie_id, porte) values
  ('00000000-0000-0000-0000-000000000001', 'ba000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000001', 'Bidu', (select cao from _d), 'P'),
  ('00000000-0000-0000-0000-000000000001', 'ba000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-000000000002', 'Rex', (select cao from _d), 'P'),
  ('00000000-0000-0000-0000-000000000001', 'ba000000-0000-0000-0000-000000000003', 'ca000000-0000-0000-0000-000000000002', 'Mel', (select cao from _d), 'P');

-- quinzenais do mesmo dia da semana (amanhã), uma A e C e outra B e D, cada uma numa van
insert into recorrencia (empresa_id, id, cliente_id, frequencia, quinzena, dia_semana, van_id, posicao, vigencia_inicio)
select '00000000-0000-0000-0000-000000000001', x.id::uuid, x.cli::uuid, 'quinzenal', x.q::quinzena,
       extract(isodow from (select dia from _d))::int, x.van, 3, priv.hoje() - 30
from (values ('da000000-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-000000000001', 'AC', (select van1 from _d)),
             ('da000000-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-000000000001', 'BD', (select van2 from _d)),
             ('da000000-0000-0000-0000-000000000003', 'ca000000-0000-0000-0000-000000000002', 'AC', (select van1 from _d)),
             ('da000000-0000-0000-0000-000000000004', 'ca000000-0000-0000-0000-000000000002', 'BD', (select van1 from _d))) as x(id, cli, q, van);
insert into recorrencia_item (empresa_id, recorrencia_id, pet_id, servico_id) values
  ('00000000-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-000000000001', 'ba000000-0000-0000-0000-000000000001', (select banho from _d)),
  ('00000000-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-000000000002', 'ba000000-0000-0000-0000-000000000001', (select banho from _d)),
  ('00000000-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-000000000003', 'ba000000-0000-0000-0000-000000000002', (select banho from _d)),
  ('00000000-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-000000000004', 'ba000000-0000-0000-0000-000000000003', (select banho from _d));
select public.projetar_agenda(priv.hoje() + 28);
-- o Carlos mudou à mão o horário do próximo dia
update atendimento set janela_inicio = '09:00', janela_fim = '10:00', alterado_manualmente = true
 where cliente_id = 'ca000000-0000-0000-0000-000000000001' and data = (select dia from _d);
create temporary table _antes as
select count(*) as n from atendimento where cliente_id = 'ca000000-0000-0000-0000-000000000001' and data between priv.hoje() and priv.hoje() + 28;

select is(priv.juntar_quinzenais_em_semanal(), 1, 'só o cliente com os mesmos pets nas duas quinzenais é juntado');
select is((select count(*)::int from recorrencia where cliente_id = 'ca000000-0000-0000-0000-000000000001'
            and frequencia = 'semanal' and vigencia_fim is null), 1, 'nasce uma semanal');
select is((select count(*)::int from recorrencia where cliente_id = 'ca000000-0000-0000-0000-000000000001'
            and frequencia = 'quinzenal' and vigencia_fim = priv.hoje()), 2, 'as duas quinzenais terminam hoje');
select is((select van_id from recorrencia where cliente_id = 'ca000000-0000-0000-0000-000000000001' and frequencia = 'semanal'),
          (select r.van_id from recorrencia r where r.id in ('da000000-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-000000000002')
            and position(public.semana_ciclo((select dia from _d)) in r.quinzena::text) > 0),
          'a van é a da quinzenal que vale no próximo dia');
select is((select count(*) from atendimento where cliente_id = 'ca000000-0000-0000-0000-000000000001' and data between priv.hoje() and priv.hoje() + 28),
          (select n from _antes), 'nenhum dia apagado nem repetido');
select ok((select bool_and(r.frequencia = 'semanal') from atendimento a join recorrencia r on r.id = a.recorrencia_id
            where a.cliente_id = 'ca000000-0000-0000-0000-000000000001' and a.data_projetada >= priv.hoje()),
          'os dias de hoje em diante passam para a semanal');
select is((select janela_inicio from atendimento where cliente_id = 'ca000000-0000-0000-0000-000000000001' and data = (select dia from _d)),
          '09:00'::time, 'o que o Carlos mudou à mão fica');
select is((select count(*)::int from recorrencia where cliente_id = 'ca000000-0000-0000-0000-000000000002' and vigencia_fim is null), 2,
          'pets diferentes: as duas quinzenais ficam (lista "conferir")');

select * from finish();
rollback;
