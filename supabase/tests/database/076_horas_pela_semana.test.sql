-- S01 · D-119: horas de quem recebe por hora pela semana (minutos da semana × valor da hora), como a planilha
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) values
  ('f1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'José Bispo', 'tosador', 'hora'),
  ('f1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Outro Horista', 'tosador', 'hora');
insert into prestador_valor (empresa_id, prestador_id, valor, vigencia_inicio) values
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 19.38, '2026-01-01'),
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 19.99, '2026-01-01'),
  ('00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000002', 21.11, '2026-11-04');

-- ponto com 1 h de almoço: (dia, entrada, saída)
create function pg_temp.ponto(p_pessoa int, p_dia date, p_entrada time, p_saida time) returns void language sql as $$
  insert into ponto (empresa_id, prestador_id, data, entrada, saida_almoco, volta_almoco, saida)
  values ('00000000-0000-0000-0000-000000000001', ('f1000000-0000-0000-0000-00000000000' || p_pessoa)::uuid, p_dia,
          (p_dia + p_entrada) at time zone 'America/Sao_Paulo', (p_dia + time '12:00') at time zone 'America/Sao_Paulo',
          (p_dia + time '13:00') at time zone 'America/Sao_Paulo', (p_dia + p_saida) at time zone 'America/Sao_Paulo')
$$;
-- exemplo da planilha: 7h45, 8h15, 7h25, 6h20, 8h15, 6h00 = 44h00
select pg_temp.ponto(1, '2026-11-02', '08:00', '16:45');
select pg_temp.ponto(1, '2026-11-03', '08:00', '17:15');
select pg_temp.ponto(1, '2026-11-04', '08:00', '16:25');
select pg_temp.ponto(1, '2026-11-05', '09:45', '17:05');
select pg_temp.ponto(1, '2026-11-06', '08:00', '17:15');
select pg_temp.ponto(1, '2026-11-07', '08:00', '15:00');
-- valor da hora muda na quarta: 7h05 + 7h05 a R$ 19,99 e 7h05 a R$ 21,11
select pg_temp.ponto(2, '2026-11-02', '08:00', '16:05');
select pg_temp.ponto(2, '2026-11-03', '08:00', '16:05');
select pg_temp.ponto(2, '2026-11-04', '08:00', '16:05');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select resumo_semana('2026-11-02') as r;
create function pg_temp.p(p_nome text) returns jsonb language sql as
  $$ select x from _r, jsonb_array_elements(r -> 'pessoas') x where x ->> 'nome' = p_nome $$;

select is((pg_temp.p('José Bispo') ->> 'minutos')::int, 2640, '44h00 na semana');
select is((pg_temp.p('José Bispo') ->> 'valor_horas')::numeric, 852.72, '44h00 × R$ 19,38 = R$ 852,72 (antes, por dia: R$ 852,74)');
select is((select sum((d ->> 'valor_horas')::numeric) from jsonb_array_elements(pg_temp.p('José Bispo') -> 'dias') d), 852.72,
  'a soma dos dias dá o valor da semana');
select is((pg_temp.p('José Bispo') ->> 'total')::numeric, 852.72, 'total da semana pelas horas da semana');
select is((pg_temp.p('Outro Horista') ->> 'valor_horas')::numeric, 432.72,
  'valor que muda no meio da semana: 14h10 × R$ 19,99 = R$ 283,19 + 7h05 × R$ 21,11 = R$ 149,53');

-- pagar e conferir que não aparece correção de centavos na semana seguinte
reset role;
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select '00000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', '2026-11-02', now(),
       'a0000000-0000-0000-0000-000000000001', pg_temp.p('José Bispo');
select is((select count(*)::int from priv.ajustes_empresa('00000000-0000-0000-0000-000000000001') a
           where a.prestador_id = 'f1000000-0000-0000-0000-000000000001'), 0, 'semana paga pelas horas da semana: sem correção de centavos');

select * from finish();
rollback;
