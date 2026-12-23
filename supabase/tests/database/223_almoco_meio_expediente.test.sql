-- Meio expediente: almoço não marcado não desconta (Thábata 23/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

select is((select minutos from horas_do_ponto('2026-12-24 08:00-03', null, null, '2026-12-24 13:00-03', true)), 300, 'sem almoço marcado: nada');
select is((select minutos from horas_do_ponto('2026-12-24 08:00-03', null, null, '2026-12-24 13:00-03')), 270, 'dia comum: 30 min');
select is((select minutos from horas_do_ponto('2026-12-24 08:00-03', '2026-12-24 12:00-03', null, '2026-12-24 13:00-03', true)), 270, 'marcou pela metade: 30 min');
select is((select minutos from horas_do_ponto('2026-12-24 08:00-03', '2026-12-24 12:00-03', '2026-12-24 12:10-03', '2026-12-24 13:00-03', true)), 290, 'marcado vale');
select is((select minutos from horas_do_ponto('2026-12-19 08:00-03', null, null, '2026-12-19 13:00-03', true)), 240, 'semana já paga não muda');

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('b2230000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Hora Teste', 'tosador', 'hora');
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio) values
  ('00000000-0000-0000-0000-000000000001', 'b2230000-0000-0000-0000-000000000001', 20, '2026-01-01');
insert into ponto (empresa_id, prestador_id, data, van_id, entrada, saida) values
  ('00000000-0000-0000-0000-000000000001', 'b2230000-0000-0000-0000-000000000001', '2026-12-24',
   (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1'), '2026-12-24 08:00-03', '2026-12-24 13:00-03');
delete from feriado where data = '2026-12-24';
select is((select minutos from priv.dias_semana('00000000-0000-0000-0000-000000000001', '2026-12-21') where prestador_id = 'b2230000-0000-0000-0000-000000000001' and data = '2026-12-24'),
          270, 'pagamento: dia comum desconta 30 min');
insert into feriado (empresa_id, data, nome, abrangencia, meio_expediente) values
  ('00000000-0000-0000-0000-000000000001', '2026-12-24', 'Véspera de Natal', 'empresa', true);
select is((select row(minutos, valor_horas)::text from priv.dias_semana('00000000-0000-0000-0000-000000000001', '2026-12-21') where prestador_id = 'b2230000-0000-0000-0000-000000000001' and data = '2026-12-24'),
          '(300,100.00)', 'pagamento: meio expediente paga as 5 horas inteiras');
select * from finish();
rollback;
