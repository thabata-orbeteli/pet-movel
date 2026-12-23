-- Cancelado só no próprio dia, e clientes vindo menos ou mais que o costume (Thábata 23/12)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}', dados_reais_desde = null;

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

insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001', nome, '09010000'
from (values (1, 'Ana'), (2, 'Bia'), (3, 'Cris'), (4, 'Duda'), (5, 'Edu'), (6, 'Fabi')) x(n, nome);

create function pg_temp.at(p_cli int, p_data date, p_sit text) returns uuid language sql as $$
  insert into atendimento (empresa_id, data, van_id, cliente_id, ordem, situacao, hora_finalizado)
  select '00000000-0000-0000-0000-000000000001', p_data, v.id, ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, 1,
         p_sit::situacao_atendimento, case when p_sit = 'finalizado' then (p_data + time '11:00') at time zone 'America/Sao_Paulo' end
  from van v where v.empresa_id = '00000000-0000-0000-0000-000000000001' and v.nome = 'Van 1'
  returning id;
$$;

-- 1. Cancelado no dia x tirado antes
create temporary table _c as
select pg_temp.at(1, priv.hoje() + 1, 'agendado') as amanha, pg_temp.at(1, priv.hoje(), 'agendado') as hoje,
       pg_temp.at(1, priv.hoje() - 1, 'agendado') as ontem;
select ok((select cancelado_no_dia is null from atendimento where id = (select hoje from _c)), 'agendado não tem marca');
update atendimento set situacao = 'cancelado' where id in (select unnest(array[amanha, hoje, ontem]) from _c);
select is((select cancelado_no_dia from atendimento where id = (select amanha from _c)), false, 'tirado na véspera não é cancelado');
select is((select cancelado_no_dia from atendimento where id = (select hoje from _c)), true, 'no próprio dia é cancelado');
select is((select cancelado_no_dia from atendimento where id = (select ontem from _c)), true, 'marcado depois do dia também');
select is((select count(*)::int from log_alteracao l where l.tabela = 'atendimento' and l.registro_id = (select hoje from _c)
             and l.campo = 'situacao' and l.valor_novo = '"cancelado"'::jsonb), 1, 'o histórico registra o cancelamento');
-- antigos, sem o registro da situação: ordem mexida hoje não faz o cancelado de anteontem virar "no dia"
insert into log_alteracao (tabela, registro_id, operacao, campo, valor_novo, quando) values
  ('atendimento', 'dd000000-0000-0000-0000-000000000001', 'UPDATE', 'alterado_manualmente', 'true', now() - interval '2 days'),
  ('atendimento', 'dd000000-0000-0000-0000-000000000001', 'UPDATE', 'ordem', '3', now());
select is(priv.quando_cancelou('dd000000-0000-0000-0000-000000000001', now()), now() - interval '2 days', 'última mudança foi só a ordem');
select is(priv.quando_cancelou('dd000000-0000-0000-0000-000000000001', now() - interval '1 day'), now() - interval '1 day',
          'última mudança sem registro foi o cancelamento');
update atendimento set motivo_cancelamento = 'x', cancelado_no_dia = true where id = (select amanha from _c);
select is((select cancelado_no_dia from atendimento where id = (select amanha from _c)), false, 'a marca não muda depois');
update atendimento set situacao = 'agendado', motivo_cancelamento = null where id = (select amanha from _c);
select ok((select cancelado_no_dia is null from atendimento where id = (select amanha from _c)), 'reativado perde a marca');
delete from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000001';

-- 2. Ritmo: base em setembro/2025 (meses fechados)
select pg_temp.at(1, d::date, 'finalizado') from unnest(array['2025-08-05','2025-08-12','2025-08-19','2025-08-26',
  '2025-09-02','2025-09-09','2025-09-16','2025-09-23', '2025-10-07','2025-10-14','2025-10-21','2025-10-28',
  '2025-11-04','2025-11-11']) d;                                                        -- Ana: 4 por mês → 2
select pg_temp.at(1, '2025-11-04', 'finalizado');                                       -- dois no mesmo dia = 1 vez
select pg_temp.at(2, d::date, 'finalizado') from unnest(array['2025-08-06','2025-09-10','2025-10-08',
  '2025-11-05','2025-11-12','2025-11-19']) d;                                           -- Bia: 1 → 3
select pg_temp.at(3, d::date, 'finalizado') from unnest(array['2025-08-01','2025-08-15','2025-09-05','2025-09-19',
  '2025-10-03','2025-10-17','2025-11-01','2025-11-15','2025-11-29']) d;                  -- Cris: quinzenal, 2 → 3 (calendário)
select pg_temp.at(4, d::date, 'finalizado') from unnest(array['2025-08-04','2025-09-01','2025-10-06']) d;  -- Duda: 1 → 0
select pg_temp.at(5, d::date, 'finalizado') from unnest(array['2025-10-02','2025-10-09','2025-10-16','2025-11-06']) d; -- Edu: só 1 mês
select pg_temp.at(6, d::date, 'finalizado') from unnest(array['2025-08-04','2025-09-01','2025-10-06']) d;  -- Fabi: inativa
update cliente set ativo = false where nome = 'Fabi';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select relatorio_clientes_ritmo('2025-11-10') as r;
select is((select jsonb_agg(x ->> 'nome' || ' ' || (x ->> 'n') || ' de ' || (x ->> 'media')::numeric::int) from _r, jsonb_array_elements(r -> 'menos') x),
          '["Ana 2 de 4", "Duda 0 de 1"]'::jsonb, 'vindo menos, do que mais caiu; inativo e histórico curto ficam fora');
select is((select jsonb_agg(x ->> 'nome' || ' ' || (x ->> 'n') || ' de ' || (x ->> 'media')::numeric::int) from _r, jsonb_array_elements(r -> 'mais') x),
          '["Bia 3 de 1"]'::jsonb, 'vindo mais; quinzenal com 3 no mês é só calendário');
select is(relatorio_clientes_ritmo('2025-09-01') -> 'menos', '[]'::jsonb, 'sem 2 meses de histórico não compara');
select is(relatorio_clientes_ritmo('2025-09-01') ->> 'pronto_em', '2025-10-01', 'e diz a partir de quando');
reset role;

-- 3. Mês atual: conta o que está marcado; sem agenda fixa só entra em "menos" com o mês fechado
delete from atendimento where cliente_id is not null;
select pg_temp.at(c, (date_trunc('month', priv.hoje()) - make_interval(months => m) + make_interval(days => d))::date, 'finalizado')
from generate_series(1, 2) c, generate_series(1, 3) m, unnest(array[2, 9, 16, 23]) d;
insert into recorrencia (empresa_id, cliente_id, frequencia, dia_semana, van_id, vigencia_inicio)
select '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'semanal', 1, id, priv.hoje() - 100
from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001';
select pg_temp.at(1, priv.hoje(), 'agendado');
set local role authenticated;
select is((select jsonb_agg(x ->> 'nome' || ' ' || (x ->> 'n')) from jsonb_array_elements(relatorio_clientes_ritmo(priv.hoje()) -> 'menos') x),
          '["Ana 1"]'::jsonb, 'mês atual: conta o marcado; avulso (Bia) espera o mês fechar');
select is(relatorio_clientes_ritmo(priv.hoje()) -> 'atual', 'true'::jsonb, 'marca que o mês não fechou');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select relatorio_clientes_ritmo('2025-11-01')$$, '42501', null, 'van não chama');
reset role;
select ok(not has_function_privilege('anon', 'public.relatorio_clientes_ritmo(date)', 'execute'), 'anônimo não chama');

select * from finish();
rollback;
