-- R57 · Botão "Problema" na finalização da van (recado_problema)
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- R85: base de tempo do teste. De madrugada (antes das 4h de Brasília) os toques "há 30 minutos" cairiam no dia
-- anterior ao do atendimento; então o cenário inteiro vai para ontem às 23:59 (dia() = ontem). No resto do dia, now().
create function pg_temp.base() returns timestamptz language sql stable as $$
  select case when (now() at time zone 'America/Sao_Paulo')::time < time '04:00'
              then (date_trunc('day', now() at time zone 'America/Sao_Paulo') - interval '1 minute') at time zone 'America/Sao_Paulo'
              else now() end $$;
create function pg_temp.dia() returns date language sql stable as
  $$ select (pg_temp.base() at time zone 'America/Sao_Paulo')::date $$;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van02@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 02', 'Van 2', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 2');

-- ================================================================ cenário (dono do banco)
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra,
  (select id from prestador where nome = 'José Bispo') as bispo, (select id from prestador where nome = 'Leonardo') as leo;
grant select on _v to authenticated;

insert into tabela_preco (id, empresa_id, nome, vigencia_inicio) select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001'::uuid, banho, cao, 'P'::porte, 50 from _v union all
select emp, '7a000000-0000-0000-0000-000000000001', hidra, cao, 'P', 20 from _v;

insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000', f::forma_cobranca
from _v, (values (1, 'Paga No Dia', 'na_hora'), (2, 'Plano', 'plano'), (3, 'Outro', 'plano')) x(n, nome, f);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || c)::uuid, nome, cao, 'P'
from _v, (values (1, 1, 'Rex'), (2, 1, 'Bob'), (3, 2, 'Tom'), (4, 3, 'Zed')) x(n, c, nome);

insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, created_at)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, pg_temp.dia() + d, van1,
       ('c1000000-0000-0000-0000-00000000000' || c)::uuid, n, pg_temp.base() - interval '2 days'
from _v, (values (1, 1, 0), (2, 2, 0), (3, 1, 0), (4, 2, -1)) x(n, c, d);
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid,
       ('be000000-0000-0000-0000-00000000000' || p)::uuid, s
from _v, (values ('11', 1, 1, (select banho from _v)), ('12', 1, 2, (select banho from _v)),
                 ('13', 1, 2, (select hidra from _v)), ('21', 2, 3, (select banho from _v)),
                 ('31', 3, 1, (select banho from _v)), ('41', 4, 3, (select banho from _v))) x(i, a, p, s);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, pg_temp.dia(), van1, leo, 'motorista'::funcao_prestador from _v union all
select emp, pg_temp.dia(), van1, bispo, 'tosador' from _v;

create function pg_temp.ev(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

-- ================================================================ a van finaliza
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is(finalizar_atendimento(pg_temp.ev(1), 'a1000000-0000-0000-0000-000000000001', pg_temp.base() - interval '5 minutes',
            array['17000000-0000-0000-0000-000000000011']::uuid[], '[]', '{}', 'Cão mordeu o banhista', true),
          'aplicado', 'van finaliza com recado marcado como problema');
-- chamada antiga (fila offline de antes da R57): sem p_recado_problema
select is(finalizar_atendimento(pg_temp.ev(2), 'a1000000-0000-0000-0000-000000000002', pg_temp.base() - interval '5 minutes',
            array['17000000-0000-0000-0000-000000000021']::uuid[], '[]', '{}', 'Tudo certo'),
          'aplicado', 'chamada sem o parâmetro novo continua valendo');
-- só o botão, sem texto
select is(finalizar_atendimento(pg_temp.ev(3), 'a1000000-0000-0000-0000-000000000003', pg_temp.base() - interval '5 minutes',
            array['17000000-0000-0000-0000-000000000031']::uuid[], '[]', '{}', '  ', true),
          'aplicado', 'problema sem texto de recado é aceito');
-- outro celular repete a finalização: acrescenta o problema, nunca tira
select is(finalizar_atendimento(pg_temp.ev(4), 'a1000000-0000-0000-0000-000000000002', pg_temp.base(),
            array['17000000-0000-0000-0000-000000000021']::uuid[], '[]', '{}', null, true),
          'repetido', 'repetição de outro celular');
select is(finalizar_atendimento(pg_temp.ev(5), 'a1000000-0000-0000-0000-000000000001', pg_temp.base(),
            array['17000000-0000-0000-0000-000000000011']::uuid[], '[]', '{}', null, false),
          'repetido', 'repetição sem problema');

reset role;
select ok((select recado_problema and recado_equipe = 'Cão mordeu o banhista'
             from atendimento where id = 'a1000000-0000-0000-0000-000000000001'),
          'recado e problema gravados; a repetição sem problema não desmarca');
select ok((select recado_problema and recado_equipe = 'Tudo certo'
             from atendimento where id = 'a1000000-0000-0000-0000-000000000002'),
          'repetição com problema marca o atendimento já finalizado, sem trocar o recado');
select ok((select recado_problema and recado_equipe is null
             from atendimento where id = 'a1000000-0000-0000-0000-000000000003'),
          'problema sem recado fica marcado');
select is((select (dados ->> 'recado_problema')::boolean from atendimento_evento where id = pg_temp.ev(1)), true,
          'o evento guarda o problema');
select ok(not has_function_privilege('anon', 'public.finalizar_atendimento(uuid, uuid, timestamptz, uuid[], jsonb, uuid[], text, boolean)', 'execute')
          and has_function_privilege('authenticated', 'public.finalizar_atendimento(uuid, uuid, timestamptz, uuid[], jsonb, uuid[], text, boolean)', 'execute'),
          'visitante não finaliza; logado sim');

-- Problema também cai no sino (Thábata 04/12), um aviso por atendimento
select is((select count(*)::int from aviso where tipo = 'problema' and atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 1,
          'problema vira aviso no sino (a repetição não duplica)');
select ok((select texto like 'Problema · Van 1 · Paga No Dia em %: Cão mordeu o banhista' from aviso
             where tipo = 'problema' and atendimento_id = 'a1000000-0000-0000-0000-000000000001'),
          'aviso com van, cliente, dia e recado');
select is((select count(*)::int from aviso where tipo = 'problema'), 3,
          'problema marcado na repetição e problema sem texto também avisam; recado comum não');

select * from finish();
rollback;
