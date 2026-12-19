-- T43 · Fatura: total por cliente, cancelado fora, saldo anterior, idempotência, bloqueio, sem preço, permissões
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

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
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra;
grant select on _v to authenticated;

insert into cliente (id, empresa_id, nome, cep)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000' from _v,
  (values (1, 'Cliente X'), (2, 'Cliente Y'), (3, 'Cliente Z'), (4, 'Cliente W')) x(n, nome);
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 4) n;

-- atendimento(id, cliente, data, situação) e item(atendimento, serviço, feito, valor gravado)
create function pg_temp.at(p_id text, p_cli int, p_data date, p_sit situacao_atendimento) returns void language sql as $$
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || p_id)::uuid, emp, p_data, van1, ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_sit,
         case when p_sit = 'finalizado' then now() end from _v $$;
create function pg_temp.it(p_at text, p_cli int, p_serv uuid, p_feito boolean, p_valor numeric, p_gravar boolean default true) returns void language plpgsql as $$
declare v uuid;
begin
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  values ('00000000-0000-0000-0000-000000000001', ('a1000000-0000-0000-0000-0000000000' || p_at)::uuid,
          ('be000000-0000-0000-0000-00000000000' || p_cli)::uuid, p_serv, p_feito) returning id into v;
  if p_gravar then
    insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
    values ('00000000-0000-0000-0000-000000000001', v, p_valor, p_valor);
  end if;
end $$;

-- X em novembro: finalizado (banho 50; hidratação desmarcada 20) e um cancelado (50)
select pg_temp.at('11', 1, '2026-11-10', 'finalizado');
select pg_temp.it('11', 1, (select banho from _v), true, 50), pg_temp.it('11', 1, (select hidra from _v), false, 20);
select pg_temp.at('12', 1, '2026-11-20', 'cancelado');
select pg_temp.it('12', 1, (select banho from _v), null, null, false);
-- Z em novembro: finalizado 40
select pg_temp.at('31', 3, '2026-11-05', 'finalizado');
select pg_temp.it('31', 3, (select banho from _v), true, 40);
-- X em dezembro: finalizado 50 + 30; Y em dezembro: finalizado com serviço sem preço e um agendado
select pg_temp.at('13', 1, '2026-12-01', 'finalizado');
select pg_temp.it('13', 1, (select banho from _v), true, 50), pg_temp.it('13', 1, (select hidra from _v), true, 30);
select pg_temp.at('21', 2, '2026-12-02', 'finalizado');
select pg_temp.it('21', 2, (select banho from _v), true, 60), pg_temp.it('21', 2, (select hidra from _v), true, null);
select pg_temp.at('22', 2, '2026-12-20', 'agendado');
select pg_temp.it('22', 2, (select banho from _v), null, null, false);
-- W em dezembro: só cancelado (não tem fatura)
select pg_temp.at('41', 4, '2026-12-03', 'cancelado');

create function pg_temp.f(p_cli int, p_mes date) returns fatura language sql as $$
  select * from fatura where cliente_id = ('c1000000-0000-0000-0000-00000000000' || p_cli)::uuid and mes = p_mes $$;

-- ================================================================ van e visitante
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select gerar_faturas('2026-11-01')$$, '42501', null, 'van não gera faturas');
reset role;
set local role anon;
select throws_ok($$select gerar_faturas('2026-11-01')$$, '42501', null, 'visitante sem login não gera faturas');
reset role;

-- ================================================================ admin
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select is(gerar_faturas('2026-11-15'), 2, 'novembro: X e Z (o mês vale pelo dia 1)');
select is((pg_temp.f(1, '2026-11-01')).total, 50::numeric, 'X em novembro: só o serviço feito do finalizado; cancelado fora');
select is((pg_temp.f(3, '2026-11-01')).total, 40::numeric, 'Z em novembro: 40');
select matches((pg_temp.f(1, '2026-11-01')).token, '^[0-9a-f]{64}$', 'token aleatório com 64 caracteres');
select throws_ok($$update fatura set token = repeat('a', 64), total = 1$$, '42501', null, 'admin não muda token nem total à mão');
select throws_ok($$insert into pagamento (fatura_id, valor, data, origem) select id, 9999, '2026-12-01', 'carlos' from fatura limit 1$$,
                 '42501', null, 'admin não insere pagamento direto (só pelas funções, T44)');
select throws_ok($$select gerar_faturas((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date)$$,
                 '22023', 'Não dá para gerar faturas de um mês que ainda não começou', 'mês futuro recusado');
select isnt((pg_temp.f(1, '2026-11-01')).token, (pg_temp.f(3, '2026-11-01')).token, 'tokens diferentes');

-- pagamentos de novembro: X paga 30 (fica 20), Z paga 30 (fica 10). (Como as funções da T44 fariam.)
reset role;
insert into pagamento (fatura_id, valor, data, origem)
select id, 30, '2026-12-01', 'carlos' from fatura where mes = '2026-11-01';
set local role authenticated;

select is(gerar_faturas('2026-12-01'), 3, 'dezembro: X, Y e Z (Z só pelo saldo); W só com cancelado fica fora');
select is((pg_temp.f(1, '2026-12-01')).total, 80::numeric, 'X em dezembro: 50 + 30');
select is((pg_temp.f(1, '2026-12-01')).saldo_anterior, 20::numeric, 'saldo de novembro aparece em dezembro');
select is((pg_temp.f(3, '2026-12-01')).saldo_anterior, 10::numeric, 'Z: saldo de novembro sem atendimento em dezembro');
select is((pg_temp.f(3, '2026-12-01')).total, 0::numeric, 'Z: total zero');
select ok((pg_temp.f(2, '2026-12-01')).bloqueada, 'Y bloqueada: agendado no mês');
select ok(not (pg_temp.f(1, '2026-12-01')).bloqueada, 'X não bloqueada');
select is((pg_temp.f(2, '2026-12-01')).sem_preco, 1, 'Y: serviço sem preço vira pendência');
select is((pg_temp.f(2, '2026-12-01')).total, 60::numeric, 'Y: sem preço não soma');

-- rodar de novo: não duplica, não troca o token
create temporary table _tokens as select id, token from fatura;
select is(gerar_faturas('2026-12-01'), 3, 'rodar de novo: as mesmas 3');
select is((select count(*)::int from fatura f join _tokens t on t.id = f.id and t.token = f.token), 5, 'tokens não mudam');
select is((select count(*)::int from fatura), 5, 'nenhuma fatura nova');

-- pagar novembro depois de gerar dezembro: o saldo anterior de dezembro acompanha (não cobra duas vezes)
reset role;
insert into pagamento (fatura_id, valor, data, origem) select (pg_temp.f(1, '2026-11-01')).id, 20, '2026-12-05', 'carlos';
insert into pagamento (fatura_id, valor, data, origem) select (pg_temp.f(3, '2026-11-01')).id, 10, '2026-12-05', 'carlos';
select is((pg_temp.f(1, '2026-12-01')).saldo_anterior, 0::numeric, 'X pagou novembro: dezembro sem saldo anterior, sem regerar');
-- estorno (T44): o pagamento deixa de contar e o saldo volta
update pagamento set estornado_em = now(), estornado_por = 'a0000000-0000-0000-0000-000000000001', estorno_motivo = 'Pix devolvido'
where valor = 20;
select is((pg_temp.f(1, '2026-12-01')).saldo_anterior, 20::numeric, 'estorno devolve o saldo a dezembro');
-- em andamento também bloqueia
update atendimento set situacao = 'em_andamento' where id = 'a1000000-0000-0000-0000-000000000022';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-12-01');
select ok((pg_temp.f(2, '2026-12-01')).bloqueada, 'Y bloqueada: em andamento no mês');
select is((pg_temp.f(3, '2026-12-01')).saldo_anterior, 0::numeric, 'Z quitou novembro: dezembro zera, não vira dívida');

-- o agendado de Y é cancelado e X tem atendimento novo finalizado: rodar de novo atualiza
reset role;
update atendimento set situacao = 'cancelado' where id = 'a1000000-0000-0000-0000-000000000022';
select pg_temp.at('14', 1, '2026-12-15', 'finalizado');
select pg_temp.it('14', 1, (select banho from _v), true, 50);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-12-01');
select ok(not (pg_temp.f(2, '2026-12-01')).bloqueada, 'Y desbloqueia sem agendado');
select is((pg_temp.f(1, '2026-12-01')).total, 130::numeric, 'X: atendimento novo entra ao rodar de novo');

-- fora de ordem: atendimento de outubro sem fatura de outubro impede gerar dezembro
reset role;
select pg_temp.at('42', 4, '2026-10-20', 'finalizado');
select pg_temp.it('42', 4, (select banho from _v), true, 25);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select gerar_faturas('2026-12-01')$$, '22023', 'Gere antes as faturas de 10/2026', 'fora de ordem recusado');
select gerar_faturas('2026-10-01');
-- outubro gerado depois: novembro e dezembro de quem já tinha fatura não mudam; W ganha dezembro pelo saldo
select gerar_faturas('2026-12-01');
select is((pg_temp.f(4, '2026-12-01')).saldo_anterior, 25::numeric, 'W: saldo de outubro chega a dezembro');
select is((pg_temp.f(1, '2026-12-01')).saldo_anterior, 20::numeric, 'X: saldo anterior de dezembro continua certo');

-- ================================================================ van não lê
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from fatura), 0, 'van não lê fatura');
select is((select count(*)::int from pagamento), 0, 'van não lê pagamento');
select throws_ok($$insert into pagamento (fatura_id, valor, data, origem) values (gen_random_uuid(), 1, '2026-12-01', 'carlos')$$,
                 '42501', null, 'van não insere pagamento');

select * from finish();
rollback;
