-- Semanal adiantado (Tata 20/12): pet atendido antes do dia fixo na mesma semana sai do dia fixo; sem pet, o dia fixo
-- é cancelado com o motivo; o atendimento novo fica marcado (card laranja)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as v1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Banho') as banho;

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Ana', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'c1000000-0000-0000-0000-000000000001', nome, cao, 'P'
from _v, (values (1, 'Rex'), (2, 'Mel')) x(n, nome);
insert into recorrencia (id, empresa_id, cliente_id, frequencia, dia_semana, van_id, vigencia_inicio)
select 'ec000000-0000-0000-0000-000000000001', emp, 'c1000000-0000-0000-0000-000000000001', 'semanal', 4, v1, '2026-12-01' from _v;

-- dia fixo: quinta 24/12 (Rex e Mel) e quinta 31/12 (Rex)
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem, recorrencia_id, data_projetada)
select ('af000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, v1, 'c1000000-0000-0000-0000-000000000001', 'projetado',
       'ec000000-0000-0000-0000-000000000001', d::date
from _v, (values (1, '2026-12-24'), (2, '2026-12-31')) x(n, d);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, a::uuid, p::uuid, banho from _v,
  (values ('af000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001'),
          ('af000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000002'),
          ('af000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000001')) x(a, p);

-- terça 22/12: avulso só do Rex
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-12-22', v1, 'c1000000-0000-0000-0000-000000000001', 'manual' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho from _v;

select is((select array_agg(p.nome order by p.nome) from atendimento_item i join pet p on p.id = i.pet_id
           where i.atendimento_id = 'af000000-0000-0000-0000-000000000001'), array['Mel'], 'Rex saiu da quinta 24/12; Mel fica');
select is((select situacao::text from atendimento where id = 'af000000-0000-0000-0000-000000000001'), 'agendado', 'quinta continua com a Mel');
select is((select adiantou_semanal from atendimento where id = 'a1000000-0000-0000-0000-000000000001'), true, 'o avulso fica marcado (laranja)');
select is((select count(*)::int from atendimento_item where atendimento_id = 'af000000-0000-0000-0000-000000000002'), 1,
          'semana seguinte não muda');

-- quarta 23/12: encaixe da Mel → a quinta fica sem pet e é cancelada
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000002', emp, '2026-12-23', v1, 'c1000000-0000-0000-0000-000000000001', 'encaixe' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'a1000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000002', banho from _v;
select is((select situacao::text || ' · ' || motivo_cancelamento from atendimento where id = 'af000000-0000-0000-0000-000000000001'),
          'cancelado · Adiantado para 23/12', 'sem pet, o dia fixo é cancelado com o motivo');

-- avulso DEPOIS do dia fixo (sábado 2/1 para a quinta 31/12) não mexe
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000003', emp, '2027-01-02', v1, 'c1000000-0000-0000-0000-000000000001', 'manual' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'a1000000-0000-0000-0000-000000000003', 'be000000-0000-0000-0000-000000000001', banho from _v;
select is((select count(*)::int from atendimento_item where atendimento_id = 'af000000-0000-0000-0000-000000000002'), 1,
          'atendido depois do dia fixo: o dia fixo fica');
select is((select adiantou_semanal from atendimento where id = 'a1000000-0000-0000-0000-000000000003'), false, 'e não fica laranja');

-- quinzenal também (Tata 20/12)
update recorrencia set frequencia = 'quinzenal', quinzena = 'AC' where id = 'ec000000-0000-0000-0000-000000000001';
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'af000000-0000-0000-0000-000000000002', 'be000000-0000-0000-0000-000000000002', banho from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, origem)
select 'a1000000-0000-0000-0000-000000000004', emp, '2026-12-29', v1, 'c1000000-0000-0000-0000-000000000001', 'manual' from _v;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select emp, 'a1000000-0000-0000-0000-000000000004', 'be000000-0000-0000-0000-000000000002', banho from _v;
select is((select count(*)::int from atendimento_item where atendimento_id = 'af000000-0000-0000-0000-000000000002'), 1,
          'quinzenal adiantado: a Mel sai da quinta 31/12, o Rex fica');

select * from finish();
rollback;
