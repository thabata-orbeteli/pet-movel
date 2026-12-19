-- T46 · Recebimento na van: saldo em aberto (só total, só cliente da van), pagamento a conferir,
-- comparação com o saldo, avulso zera a fatura, reenvio não duplica, depois do fechamento do caixa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(38);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho,
  date_trunc('month', priv.hoje())::date as mes_hoje;
grant select on _v to authenticated;

-- A: plano, Van 1 (novembro 100; hoje agendado). B: plano, Van 2 (novembro 70; hoje agendado).
-- C: plano que pagou na hora ("Cliente pagou agora", 19/12), Van 1 (hoje finalizado 60). D: plano, Van 1 (novembro 80; hoje agendado).
insert into cliente (id, empresa_id, nome, cep, forma_cobranca)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000', forma::forma_cobranca
from _v, (values (1, 'Ana', 'plano'), (2, 'Bia', 'plano'), (3, 'Caio', 'plano'), (4, 'Duda', 'plano'),
                (5, 'Edu', 'plano'), (6, 'Fabi', 'plano')) x(n, nome, forma);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet' || n, cao, 'P'
from _v, generate_series(1, 6) n;

create function pg_temp.at(p_n int, p_cli int, p_van uuid, p_data date, p_sit text, p_valor numeric) returns void
language plpgsql as $$
declare v uuid;
begin
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  values (('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-000000000001',
          p_data, p_van, ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_sit::situacao_atendimento,
          case when p_sit = 'finalizado' then now() end);
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  select emp, ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
         ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, banho, case when p_sit = 'finalizado' then true end from _v
  returning id into v;
  if p_valor is not null then
    insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
    values ('00000000-0000-0000-0000-000000000001', v, p_valor, p_valor);
  end if;
end $$;
select pg_temp.at(1, 1, van1, '2026-11-10', 'finalizado', 100) from _v;
select pg_temp.at(2, 2, van2, '2026-11-10', 'finalizado', 70) from _v;
select pg_temp.at(4, 4, van1, '2026-11-10', 'finalizado', 80) from _v;
select pg_temp.at(11, 1, van1, priv.hoje(), 'agendado', null) from _v;
select pg_temp.at(12, 2, van2, priv.hoje(), 'agendado', null) from _v;
select pg_temp.at(13, 3, van1, priv.hoje(), 'finalizado', 60) from _v;
select pg_temp.at(14, 4, van1, priv.hoje(), 'agendado', null) from _v;
-- E: atendida pela Van 1 só há 5 dias. F: Van 2 hoje.
select pg_temp.at(15, 5, van1, priv.hoje() - 5, 'agendado', null) from _v;
select pg_temp.at(16, 6, van2, priv.hoje(), 'agendado', null) from _v;

create function pg_temp.m(n int) returns uuid language sql as
  $$ select ('ee000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.c(n int) returns uuid language sql as
  $$ select ('c1000000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.fat(p_cli int, p_mes date) returns uuid language sql as
  $$ select id from fatura where cliente_id = pg_temp.c(p_cli) and mes = p_mes $$;
create function pg_temp.pag(p_mov int) returns pagamento language sql as
  $$ select * from pagamento where movimento_caixa_id = pg_temp.m(p_mov) $$;

-- ================================================================ admin gera novembro
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');
select is(saldo_em_aberto(pg_temp.c(1)), null, 'admin: saldo_em_aberto é só da van (o Carlos usa saldo_fatura)');

-- ================================================================ Van 1
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(saldo_em_aberto(pg_temp.c(1)), 100::numeric, 'cliente da van: só o total em aberto');
select is(saldo_em_aberto(pg_temp.c(2)), null, 'cliente de outra van: nulo');
select is(saldo_em_aberto(gen_random_uuid()), null, 'cliente que não existe: nulo');
select is(saldo_em_aberto(pg_temp.c(3)), 0::numeric, 'cliente da van sem fatura: 0');

-- valor igual ao em aberto
select is(registrar_recebimento(pg_temp.m(1), pg_temp.c(1), 100, 'fatura', now()),
          '{"resultado": "aplicado"}'::jsonb, 'fatura: valor igual ao em aberto é aplicado');
select is(registrar_recebimento(pg_temp.m(1), pg_temp.c(1), 100, 'fatura', now()),
          '{"resultado": "repetido"}'::jsonb, 'reenvio é repetido');
select is(saldo_em_aberto(pg_temp.c(1)), 0::numeric, 'depois do recebimento o em aberto zera (mesmo a conferir)');
select ok(not exists (select 1 from pagamento) and not exists (select 1 from fatura),
          'van continua sem ler fatura nem pagamento');

-- valor menor
select is(registrar_recebimento(pg_temp.m(2), pg_temp.c(4), 50, 'fatura', now()),
          '{"resultado": "diferente", "esperado": 80.00}'::jsonb, 'valor menor: diferente com o esperado');
-- cliente de outra van: a van não vê o em aberto, então só o Carlos lança (R54)
select is(registrar_recebimento(pg_temp.m(3), pg_temp.c(2), 70, 'fatura', now()),
          '{"resultado": "conferir"}'::jsonb, 'cliente de outra van: a conferir (R61), sem revelar valor');
-- avulso: cliente do plano que pagou agora (sem forma de cobrança desde 19/12)
select is(registrar_recebimento(pg_temp.m(4), pg_temp.c(3), 60, 'avulso', now()),
          '{"resultado": "aplicado"}'::jsonb, 'avulso com o valor do dia: aplicado');

select is(saldo_em_aberto(pg_temp.c(5)), null, 'cliente atendido há 5 dias: nulo');
select is(registrar_recebimento(pg_temp.m(7), pg_temp.c(5), 0.01, 'fatura', now() - interval '5 days'),
          '{"resultado": "conferir"}'::jsonb, 'toque com hora antiga não abre o saldo de quem saiu da janela de hoje');
-- pagamento do dia sem atendimento finalizado hoje: vai para a fatura mais recente, sem criar a do mês
select is(registrar_recebimento(pg_temp.m(6), pg_temp.c(1), 10, 'avulso', now()),
          '{"resultado": "conferir"}'::jsonb, 'pagamento do dia sem atendimento finalizado nesta van hoje: a conferir (R61)');

-- ================================================================ conferência (dono do banco)
reset role;
select is((select count(*)::int from pagamento where movimento_caixa_id = pg_temp.m(1)), 1, 'reenvio não duplica o pagamento');
select ok((select origem = 'van' and conferido_em is null and valor = 100 and fatura_id = pg_temp.fat(1, '2026-11-01')
           and data = priv.hoje() from pg_temp.pag(1)),
          'pagamento da van: a conferir, na fatura mais recente, com o valor e o dia do caixa');
select is((select situacao from fatura where id = pg_temp.fat(1, '2026-11-01')), 'paga_conferir', 'fatura de Ana: paga a conferir');
select ok(exists (select 1 from aviso where tipo = 'recebimento_diferente'
                  and texto like '%Duda%em aberto R$ 80,00, recebido R$ 50,00%'), 'diferença gera aviso ao Carlos');
select ok(exists (select 1 from pagamento where movimento_caixa_id = pg_temp.m(3) and conferido_em is null),
          'cliente de outra van: entra como pagamento a conferir (R61)');
select ok(exists (select 1 from aviso where tipo = 'recebimento_conferir'
                  and texto like '%R$ 70,00 de Bia%não está na lista da van: confira.'), 'com aviso ao Carlos (R61)');
select ok((select fatura_id = pg_temp.fat(3, mes_hoje) from pg_temp.pag(4), _v),
          'avulso de cliente sem fatura: pagamento na fatura do mês, criada');
select ok((select total = 60 and not bloqueada from fatura f, _v where f.id = pg_temp.fat(3, mes_hoje)),
          'fatura criada pela van já vem calculada');
select ok(exists (select 1 from pagamento where movimento_caixa_id = pg_temp.m(6) and conferido_em is null)
          and not exists (select 1 from fatura f, _v where f.cliente_id = pg_temp.c(1) and f.mes = mes_hoje),
          'plano como avulso: a conferir na fatura mais recente, sem fatura nova (R61)');

-- ================================================================ admin confere
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select confirmar_pagamento((pg_temp.pag(1)).id);
select is((select situacao from fatura where id = pg_temp.fat(1, '2026-11-01')), 'paga', 'valor igual confirmado: paga');
select is((select situacao from fatura where id = pg_temp.fat(4, '2026-11-01')), 'paga_conferir', 'valor menor antes de confirmar: paga a conferir');
select confirmar_pagamento((pg_temp.pag(2)).id);
select is((select situacao from fatura where id = pg_temp.fat(4, '2026-11-01')), 'paga_parcial', 'valor menor confirmado: paga parcial');
select is(saldo_fatura(pg_temp.fat(4, '2026-11-01')), 30::numeric, 'sobra 30 em aberto');

select gerar_faturas(mes_hoje) from _v;
select is((select total from fatura f, _v where f.id = pg_temp.fat(3, mes_hoje)), 60::numeric,
          'gerar_faturas completa a fatura criada pela van');
select is(saldo_fatura(pg_temp.fat(3, (select mes_hoje from _v))), 0::numeric, 'quem paga no dia fica com a fatura zerada');
select is((select saldo_anterior from fatura f, _v where f.cliente_id = pg_temp.c(4) and f.mes = mes_hoje), 30::numeric,
          'o que faltou passa para a fatura seguinte');

-- fecha o caixa da Van 1 de hoje
select fechar_caixa((select id from caixa_van, _v where van_id = van1 and data = priv.hoje()), 0);

-- ================================================================ Van 1 depois do fechamento; Van 2
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(saldo_em_aberto(pg_temp.c(4)), 30::numeric, 'o em aberto vem da fatura mais recente, com o saldo antigo');
select is(registrar_recebimento(pg_temp.m(5), pg_temp.c(4), 30, 'fatura', now()),
          '{"resultado": "apos_fechamento"}'::jsonb, 'depois do fechamento do caixa: guardado, sem valor para a van');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(saldo_em_aberto(pg_temp.c(1)), null, 'Van 2 não vê o em aberto de cliente da Van 1');
select is(saldo_em_aberto(pg_temp.c(2)), null, 'recebimento sem teto da Van 1 pendente: nem a Van 2 vê o em aberto até o Carlos conferir (R61)');

-- F: atendimento de novembro finalizado sem fatura gerada: saldo desconhecido
reset role;
select pg_temp.at(17, 6, van2, '2026-11-20', 'finalizado', 40) from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(saldo_em_aberto(pg_temp.c(6)), null, 'mês anterior sem fatura gerada: saldo desconhecido, nulo');
select is(registrar_recebimento(pg_temp.m(8), pg_temp.c(6), 40, 'fatura', now()),
          '{"resultado": "conferir"}'::jsonb, 'fatura antes de gerar o mês: em aberto desconhecido, a conferir (R61)');

reset role;
select ok((select fatura_id = (select id from fatura f, _v where f.cliente_id = pg_temp.c(4) and f.mes = mes_hoje)
           and conferido_em is null from pg_temp.pag(5)),
          'depois do fechamento também vira pagamento a conferir, na fatura mais recente');

select * from finish();
rollback;
