-- U50 · Meta sem digitar todo mês: mês sem nada digitado usa a retirada padrão dos sócios ativos e, sem mês fechado,
-- o último custo digitado em mês anterior; o valor digitado no mês ganha
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

delete from socio where empresa_id = '00000000-0000-0000-0000-000000000001';
insert into socio (empresa_id, nome, retirada_padrao, ativo) values
  ('00000000-0000-0000-0000-000000000001', 'Sócio A', 1500, true),
  ('00000000-0000-0000-0000-000000000001', 'Sócio B', 500, true),
  ('00000000-0000-0000-0000-000000000001', 'Sócio C', 9000, false);
-- outubro: custo digitado 90; novembro: custo digitado 110 (o mais recente vale); fevereiro: retirada e custo digitados
insert into meta_mes (empresa_id, mes, custo_dia_util) values
  ('00000000-0000-0000-0000-000000000001', '2026-10-01', 90),
  ('00000000-0000-0000-0000-000000000001', '2026-11-01', 110);
insert into meta_mes (empresa_id, mes, custo_dia_util, retirada_prevista) values
  ('00000000-0000-0000-0000-000000000001', '2027-02-01', 70, 300);
delete from mes_financeiro where empresa_id = '00000000-0000-0000-0000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _d as select meta_mes_acompanhamento('2026-12-01', '2026-12-09') as r;
create temporary table _f as select meta_mes_acompanhamento('2027-02-01', '2027-02-09') as r;

select is((select (r ->> 'retirada_sugerida')::numeric from _d), 2000.00, 'retirada sugerida = soma dos sócios ativos');
select is((select (r ->> 'retirada_usada', r ->> 'retirada_origem', r ->> 'retirada_prevista') from _d),
          ('2000.00'::text, 'socios'::text, null::text), 'mês sem nada digitado usa a retirada dos sócios');
select is((select (r ->> 'custo_dia_util', r ->> 'custo_origem', r ->> 'custo_sugerido') from _d),
          ('110.00'::text, 'mes_anterior'::text, null::text), 'sem mês fechado, o último custo digitado em mês anterior');
select is((select (r ->> 'meta_calculada')::numeric from _d), 110 * 26 + 2000.00, 'meta = 110 × 26 dias úteis + 2000');
select is((select (r ->> 'retirada_usada', r ->> 'retirada_origem') from _f), ('300.00'::text, 'digitada'::text),
          'retirada digitada no mês ganha dos sócios');
select is((select (r ->> 'custo_dia_util', r ->> 'custo_origem') from _f), ('70.00'::text, 'digitado'::text),
          'custo digitado no mês ganha do mês anterior');
select is((select (r ->> 'meta_calculada')::numeric - 70 * (r ->> 'dias_uteis')::numeric from _f), 300.00,
          'meta de fevereiro com os valores digitados');
reset role;

update socio set ativo = false where empresa_id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((select meta_mes_acompanhamento('2026-12-01', '2026-12-09') -> 'retirada_origem'), 'null'::jsonb,
          'sem sócio ativo: sem retirada sugerida');
reset role;

select * from finish();
rollback;
