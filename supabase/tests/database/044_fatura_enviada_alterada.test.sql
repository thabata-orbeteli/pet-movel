-- T48 · Fatura enviada alterada: a fatura acompanha os atendimentos; enviada e mudada → reenviar + aviso
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
-- os recálculos rodam no fim da transação; aqui, no fim de cada comando (o teste nunca confirma)
set constraints all immediate;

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
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000'
from _v, (values (1, 'Ana'), (2, 'Bia')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet' || n, cao, 'P'
from _v, generate_series(1, 2) n;

-- item n do atendimento n; devolve nada
create function pg_temp.at(p_n int, p_cli int, p_data date, p_sit text, p_valor numeric) returns void
language plpgsql as $$
begin
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, van1,
         ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_sit::situacao_atendimento,
         case when p_sit = 'finalizado' then now() end from _v;
  insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
  select ('17000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp,
         ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
         ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, banho, case when p_sit = 'finalizado' then true end from _v;
  if p_valor is not null then
    insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
    values ('00000000-0000-0000-0000-000000000001', ('17000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, p_valor, p_valor);
  end if;
end $$;
create function pg_temp.item(n int) returns uuid language sql as
  $$ select ('17000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.f(p_cli int, p_mes date) returns fatura language sql as
  $$ select * from fatura where cliente_id = ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid and mes = p_mes $$;
-- "Enviei" com os valores que a tela mostra agora
create function pg_temp.enviar(p_cli int, p_mes date) returns void language sql as
  $$ select marcar_enviada(f.id, f.total, f.saldo_anterior) from pg_temp.f(p_cli, p_mes) f $$;
create function pg_temp.abertos() returns int language sql as
  $$ select count(*)::int from aviso where tipo = 'fatura_reenviar' and resolvido_em is null $$;

select pg_temp.at(1, 1, '2026-10-10', 'finalizado', 50);
select pg_temp.at(2, 1, '2026-11-10', 'finalizado', 100);
select pg_temp.at(3, 2, '2026-11-12', 'finalizado', 70);

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select marcar_enviada(gen_random_uuid(), 1, 0)$$, '42501', null, 'van não marca fatura como enviada');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-10-01');
select gerar_faturas('2026-11-01');
select pg_temp.enviar(1, '2026-11-01');
select ok((select enviada_em is not null and total_enviado = 100 and saldo_anterior_enviado = 50 and not reenviar
           from pg_temp.f(1, '2026-11-01')), 'enviar grava total e saldo anterior enviados');

select ajustar_valor_item(pg_temp.item(2), 120, 'Tosa a mais');
select is((pg_temp.f(1, '2026-11-01')).total, 120::numeric, 'ajuste muda o total da fatura na hora');
select ok((pg_temp.f(1, '2026-11-01')).reenviar, 'ajustar valor depois de enviada marca reenviar');
select is(pg_temp.abertos(), 1, 'e avisa o Carlos (aviso ligado à fatura)');
select ok((select texto like '%Ana de 11/2026%enviado R$ 150,00, agora R$ 170,00%' from aviso where tipo = 'fatura_reenviar'
            and fatura_id = (pg_temp.f(1, '2026-11-01')).id),
          'aviso diz o enviado e o novo (total + saldo anterior)');
select ajustar_valor_item(pg_temp.item(2), 130, 'De novo');
select is(pg_temp.abertos(), 1, 'continua marcada: não repete o aviso');
select ok((select texto like '%agora R$ 180,00%' from aviso where tipo = 'fatura_reenviar' and resolvido_em is null),
          'o aviso aberto passa a mostrar o valor atual');

select pg_temp.enviar(1, '2026-11-01');
select ok(not (pg_temp.f(1, '2026-11-01')).reenviar and (pg_temp.f(1, '2026-11-01')).total_enviado = 130,
          'reenviar limpa a marca');
select is(pg_temp.abertos(), 0, 'reenviar resolve o aviso');

-- ida e volta: volta a bater e o aviso some sozinho
select ajustar_valor_item(pg_temp.item(2), 140, 'Ida');
select ajustar_valor_item(pg_temp.item(2), 130, 'Volta');
select ok(not (pg_temp.f(1, '2026-11-01')).reenviar and pg_temp.abertos() = 0, 'ida e volta: sem marca e sem aviso aberto');

-- fatura não enviada: acompanha sem avisar
select ajustar_valor_item(pg_temp.item(3), 80, 'Ajuste');
select ok((select total = 80 and not reenviar from pg_temp.f(2, '2026-11-01')), 'não enviada: total muda e não marca');
select is(pg_temp.abertos(), 0, 'não enviada: sem aviso');

-- correção no mês anterior muda o saldo anterior da enviada
select ajustar_valor_item(pg_temp.item(1), 60, 'Corrigido');
select is((pg_temp.f(1, '2026-11-01')).saldo_anterior, 60::numeric, 'saldo anterior acompanha a correção do mês anterior');
select ok((pg_temp.f(1, '2026-11-01')).reenviar, 'saldo anterior diferente do enviado também marca reenviar');
select pg_temp.enviar(1, '2026-11-01');

-- atendimento novo no mês (pelo dono do banco, como faria um "esqueceu" finalizado depois)
reset role;
select pg_temp.at(4, 1, '2026-11-20', 'agendado', null);
select ok((select bloqueada and reenviar = false from pg_temp.f(1, '2026-11-01')),
          'atendimento agendado novo bloqueia a fatura (total igual: não marca)');
update atendimento set situacao = 'finalizado', hora_finalizado = now() where id = 'a1000000-0000-0000-0000-000000000004';
update atendimento_item set feito = true where id = pg_temp.item(4);
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
values ('00000000-0000-0000-0000-000000000001', pg_temp.item(4), 40, 40);
select ok((select total = 170 and not bloqueada and reenviar from pg_temp.f(1, '2026-11-01')),
          'atendimento novo finalizado entra no total e marca reenviar');

-- cancelar tira do total
update atendimento set situacao = 'cancelado', hora_finalizado = null, motivo_cancelamento = 'teste' where id = 'a1000000-0000-0000-0000-000000000004';
select is((pg_temp.f(1, '2026-11-01')).total, 130::numeric, 'cancelado sai do total');

select pg_temp.at(5, 2, '2026-11-25', 'agendado', null);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select pg_temp.enviar(2, '2026-11-01')$$, '22023',
                 'Fatura bloqueada: confira os atendimentos do mês antes de enviar', 'fatura bloqueada não se marca enviada');
select is((select count(*)::int from fatura), 3, 'nenhuma fatura nova criada pelo recálculo');

-- "Enviei" com o valor que a tela mostrou, mas a fatura já mudou: fica marcada na hora
select ajustar_valor_item(pg_temp.item(3), 90, 'Mudou');
reset role;
update atendimento set situacao = 'cancelado', motivo_cancelamento = 'teste' where id = 'a1000000-0000-0000-0000-000000000005';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select marcar_enviada((pg_temp.f(2, '2026-11-01')).id, 80, 0);
select ok((pg_temp.f(2, '2026-11-01')).reenviar and (pg_temp.f(2, '2026-11-01')).total_enviado = 80,
          'enviado com valor velho: grava o que foi enviado e já marca reenviar');

-- trocar um serviço por outro de mesmo valor (na transação toda): nada a avisar
set constraints all deferred;
select ajustar_valor_item(pg_temp.item(3), 10, 'Troca: sai');
select ajustar_valor_item(pg_temp.item(3), 80, 'Troca: entra');
set constraints all immediate;  -- "confirmou"
select ok(not (pg_temp.f(2, '2026-11-01')).reenviar and pg_temp.abertos() = 0,
          'mudança que termina igual ao enviado não deixa aviso com valor intermediário');

select * from finish();
rollback;
