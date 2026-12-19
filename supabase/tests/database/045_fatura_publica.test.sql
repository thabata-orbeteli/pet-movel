-- T52 · Página da fatura: anon lê só pelo token, só os campos públicos; token errado não diferencia
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
set constraints all immediate;

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;
grant select on _v to anon;

insert into cliente (id, empresa_id, nome, cep, rua, numero)
select 'c1000000-0000-0000-0000-000000000001', emp, 'Swiss Park L 622 Priscila', '09010000', 'Rua Secreta', '999' from _v;
insert into contato (empresa_id, cliente_id, nome, whatsapp, paga, principal_paga)
select emp, 'c1000000-0000-0000-0000-000000000001', 'Priscila Souza', '+5511988887777', true, true from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'c1000000-0000-0000-0000-000000000001', nome, cao, 'P'
from _v, (values (1, 'Thor'), (2, 'Lulu')) x(n, nome);

create function pg_temp.at(p_n int, p_data date, p_valor numeric, p_pet int, p_feito boolean default true) returns void language plpgsql as $$
begin
  insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  select ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid, emp, p_data, van1,
         'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v
  on conflict (id) do nothing;
  insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
  select ('17000000-0000-0000-0000-0000000000' || lpad((p_n * 10 + p_pet)::text, 2, '0'))::uuid, emp,
         ('a1000000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid,
         ('be000000-0000-0000-0000-00000000000' || p_pet)::uuid, banho, p_feito from _v;
  if p_valor is not null then
    insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
    values ('00000000-0000-0000-0000-000000000001',
            ('17000000-0000-0000-0000-0000000000' || lpad((p_n * 10 + p_pet)::text, 2, '0'))::uuid, p_valor, p_valor);
  end if;
end $$;
select pg_temp.at(1, '2026-10-20', 40, 1);
select pg_temp.at(2, '2026-11-03', 75, 1);
select pg_temp.at(2, '2026-11-03', 75, 2);
select pg_temp.at(3, '2026-11-17', 75, 1);
select pg_temp.at(3, '2026-11-17', 75, 2, false);   -- não feito: fora

-- faturas (dono do banco, como o admin faria)
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil) values
  ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-10-01');
select gerar_faturas('2026-11-01');
select registrar_pagamento((select id from fatura where mes = '2026-11-01'), 50, '2026-12-01', null);
reset role;

create temporary table _t as select
  (select token from fatura where mes = '2026-10-01') as outubro,
  (select token from fatura where mes = '2026-11-01') as novembro;
grant select on _t to anon;

-- ================================================================ anon
set local role anon;
create temporary table _r as select fatura_publica((select novembro from _t)) as r;

select is((select r ->> 'encontrada' from _r), 'true', 'token certo encontra');
select is((select r ->> 'nome' from _r), 'Priscila', 'só o primeiro nome de quem paga');
select is((select r ->> 'mes' from _r), '2026-11-01', 'mês');
select is((select (r ->> 'saldo_anterior')::numeric from _r), 40::numeric, 'saldo anterior');
select is((select (r ->> 'total')::numeric from _r), 225::numeric, 'total (o não feito fica fora)');
select is((select (r ->> 'pago')::numeric from _r), 50::numeric, 'pago');
select is((select (r ->> 'em_aberto')::numeric from _r), 215::numeric, 'em aberto');
select is((select jsonb_array_length(r -> 'atendimentos') from _r), 2, 'atendimentos por data');
select is((select r -> 'atendimentos' -> 0 from _r),
          '{"data": "2026-11-03", "servicos": [{"pet": "Lulu", "valor": 75.00, "servico": "Banho"}, {"pet": "Thor", "valor": 75.00, "servico": "Banho"}]}'::jsonb,
          'pet, serviço e valor');
select is((select r -> 'empresa' ->> 'chave_pix' from _r), '19780608000104', 'chave Pix da empresa');
select is((select array_agg(k order by k) from _r, jsonb_object_keys(r) k),
          array['a_conferir', 'ajustes', 'atendimentos', 'em_aberto', 'em_conferencia', 'empresa', 'encontrada', 'mes', 'nome', 'pago', 'saldo_anterior', 'substituida', 'total'],
          'só esses campos: nada de id, token, endereço ou telefone');
select ok((select r::text !~ ('(Rua Secreta|98888|c1000000|be000000|a1000000|Swiss|' || (select novembro from _t) || ')') from _r),
          'nenhum endereço, telefone, id, nome completo ou token na resposta');

select is((select array_agg(k order by k) from _r, jsonb_object_keys(r -> 'empresa') k),
          array['chave_pix', 'cnpj', 'email', 'nome', 'pix_cidade', 'pix_nome', 'razao_social', 'site', 'whatsapp'],
          'empresa: só os dados públicos');
select is((select r -> 'empresa' ->> 'pix_nome' from _r), 'STUDIO PET MOVEL', 'recebedor do Pix sem acento');
select ok((select (r ->> 'em_conferencia')::boolean = false and (r ->> 'a_conferir')::boolean = false from _r), 'sem conferência pendente');

-- token errado: a mesma resposta vazia, sem dizer por quê
select is(fatura_publica(repeat('0', 64)), '{"encontrada": false}'::jsonb, 'token que não existe');
select is(fatura_publica('abc'), '{"encontrada": false}'::jsonb, 'token curto: mesma resposta');
select is((select fatura_publica(upper(novembro)) from _t), '{"encontrada": false}'::jsonb, 'maiúsculas: mesma resposta');
select is(fatura_publica(null), '{"encontrada": false}'::jsonb, 'nulo: mesma resposta');

-- link velho: outubro (40) foi coberto pelo pagamento de 50 lançado em novembro
select is((select (fatura_publica(outubro) ->> 'em_aberto')::numeric from _t), 0::numeric, 'link velho já pago não cobra de novo');
select is((select fatura_publica(outubro) ->> 'substituida' from _t), null, 'novembro ainda não enviado: sem "substituída"');

-- fatura seguinte bloqueada e não enviada não zera o link de novembro
reset role;
insert into atendimento (empresa_id, data, van_id, cliente_id, situacao)
select emp, '2026-12-10', van1, 'c1000000-0000-0000-0000-000000000001', 'agendado' from _v;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-12-01');
set local role anon;
select is((select (fatura_publica(novembro) ->> 'em_aberto')::numeric from _t), 215::numeric,
          'fatura de dezembro bloqueada e não enviada não zera o link de novembro');

-- sem pagador principal: sem nome (nada de condomínio)
reset role;
update contato set principal_paga = false where cliente_id = 'c1000000-0000-0000-0000-000000000001';
set local role anon;
select is((select fatura_publica(novembro) ->> 'nome' from _t), null, 'sem pagador principal: sem nome');
reset role;
update contato set principal_paga = true, nome = E'Priscila\tSouza' where cliente_id = 'c1000000-0000-0000-0000-000000000001';
set local role anon;
select is((select fatura_publica(novembro) ->> 'nome' from _t), 'Priscila', 'tab ou espaço especial não deixa passar o sobrenome');

select * from finish();
rollback;
