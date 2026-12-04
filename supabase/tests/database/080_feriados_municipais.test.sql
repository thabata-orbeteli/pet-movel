-- R83 · Feriados municipais de 2027 de Santo André, São Caetano do Sul e São Bernardo do Campo no cadastro inicial
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(2);

select is((select count(*)::int from feriado where abrangencia = 'municipal' and data between '2027-01-01' and '2027-12-31'), 6,
          'seis feriados municipais em 2027');
select results_eq(
  $$select data, cidade from feriado where abrangencia = 'municipal' order by data, cidade$$,
  $$values ('2027-04-08'::date, 'Santo André'::text), ('2027-05-27', 'Santo André'), ('2027-05-27', 'São Bernardo do Campo'),
           ('2027-05-27', 'São Caetano do Sul'), ('2027-07-28', 'São Caetano do Sul'), ('2027-08-20', 'São Bernardo do Campo')$$,
  'datas e cidades: aniversários de Santo André (08/04), São Caetano do Sul (28/07) e São Bernardo do Campo (20/08) e Corpus Christi (27/05) nas três');

select * from finish();
rollback;
