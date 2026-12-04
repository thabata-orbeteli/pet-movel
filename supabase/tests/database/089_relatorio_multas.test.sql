-- Relatório "Multas × motorista" (U11): multas do mês pela data da infração (Brasília), com quem estava na
-- escala daquela van naquele dia; sem escala = "ninguém na escala"; só o Carlos
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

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
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1') as v1,
  (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2') as v2;

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select ('f1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, funcao::funcao_prestador, 'diaria'
from _v, (values (1, 'Angela', 'banhista'), (2, 'Rui', 'motorista'), (3, 'Zeca', 'motorista'), (4, 'José', 'tosador')) x(n, nome, funcao);
-- 10/11: Van 1 = Angela + Rui; Van 2 = José + Zeca
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-10', case when n in (1, 2) then v1 else v2 end, ('f1000000-0000-0000-0000-00000000000' || n)::uuid, f::funcao_prestador
from _v, (values (1, 'banhista'), (2, 'motorista'), (3, 'motorista'), (4, 'tosador')) x(n, f);
-- 30/11: Van 2 = Rui sozinho (sem profissional)
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-11-30', v2, 'f1000000-0000-0000-0000-000000000002', 'motorista' from _v;

insert into multa_van (id, empresa_id, van_id, data_hora, local, descricao, valor, vencimento, pago_em)
select id::uuid, emp, case when van = 1 then v1 else v2 end, dh::timestamptz, loc, 'Auto ' || n, valor, venc::date, pago::date
from _v, (values
  (1, 'b0000000-0000-0000-0000-000000000001', 1, '2026-11-10 09:15:00-03', 'Av. Kennedy', 130.16, '2099-12-20', null),
  (2, 'b0000000-0000-0000-0000-000000000002', 2, '2026-11-10 14:00:00-03', 'Rua Alegre', 195.23, '2026-11-25', null),
  (3, 'b0000000-0000-0000-0000-000000000003', 1, '2026-11-12 08:00:00-03', 'Rua Sem Escala', 88.38, '2026-11-20', '2026-11-19'),
  (4, 'b0000000-0000-0000-0000-000000000004', 2, '2026-11-30 23:30:00-03', 'Virada (UTC já é dezembro)', 50.00, '2027-01-10', null),
  (5, 'b0000000-0000-0000-0000-000000000005', 1, '2026-10-31 22:00:00-03', 'Outubro (UTC já é novembro)', 50.00, '2026-12-10', null)
) x(n, id, van, dh, loc, valor, venc, pago);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select relatorio_multas('2026-11-01') as r;
create function pg_temp.m(p_n int) returns jsonb language sql as
  $$ select x from _r, jsonb_array_elements(r) x where x ->> 'id' = 'b0000000-0000-0000-0000-00000000000' || p_n $$;

select is((select array_agg(x ->> 'descricao' order by o) from _r, jsonb_array_elements(r) with ordinality e(x, o)),
          array['Auto 1', 'Auto 2', 'Auto 3', 'Auto 4'], 'multas do mês pela data da infração em Brasília, em ordem');
select is((select pg_temp.m(1) - 'id' - 'van_id' - 'data_hora'),
          '{"van": "Van 1", "local": "Av. Kennedy", "descricao": "Auto 1", "valor": 130.16, "vencimento": "2099-12-20",
            "pago_em": null, "situacao": "em_aberto", "motorista": "Rui", "profissional": "Angela"}'::jsonb,
          'Van 1 em 10/11: Rui dirigia, Angela na van');
select is((select pg_temp.m(2) ->> 'motorista') || ' / ' || (select pg_temp.m(2) ->> 'profissional'), 'Zeca / José',
          'Van 2 no mesmo dia: a escala da outra van');
select is((select pg_temp.m(2) ->> 'situacao'), 'vencida', 'não paga e vencimento passou: vencida');
select is((select pg_temp.m(3) ->> 'motorista') || ' / ' || (select pg_temp.m(3) ->> 'profissional') || ' / ' || (select pg_temp.m(3) ->> 'situacao'),
          'ninguém na escala / ninguém na escala / paga', 'sem escala no dia: ninguém na escala; paga');
select is((select pg_temp.m(4) ->> 'motorista') || ' / ' || (select pg_temp.m(4) ->> 'profissional'), 'Rui / ninguém na escala',
          '23:30 de 30/11 em Brasília: escala de 30/11');
select is((select jsonb_array_length(relatorio_multas('2026-09-01'))), 0, 'mês sem multas: vazio');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_multas('2026-11-01')$$, '42501', null, 'van não executa');
reset role;
set local role anon;
select throws_ok($$select relatorio_multas('2026-11-01')$$, '42501', null, 'anon não executa');

select * from finish();
rollback;
