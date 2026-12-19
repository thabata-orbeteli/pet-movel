-- 20261216200500 · Avisos do que parece erro: cliente repetido, cliente 2x no dia, dia passado sem finalizar,
-- valor fora do comum, cadastro incompleto de amanhã, fatura parada. Não repete o que o Carlos já viu.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
                                          ('a0000000-0000-0000-0000-000000000002', 'van@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'),
                                               ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin', null),
       ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
        (select id from van where nome = 'Van 1'));
update empresa set dados_reais_desde = priv.hoje() - 20;

insert into condominio (id, empresa_id, nome, tipo, rua, numero, bairro, cidade, cep)
values ('cd000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Swiss Park', 'predios', 'Rua A', '1', 'Centro', 'São Bernardo do Campo', '09710000');
insert into cliente (id, empresa_id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana Souza', 'cd000000-0000-0000-0000-000000000001', 'L', '101'),
  ('c1000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Ana', 'cd000000-0000-0000-0000-000000000001', 'L', '101'),
  ('c1000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Bia', 'cd000000-0000-0000-0000-000000000001', 'M', '5');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000001',
       ('c1000000-0000-0000-0000-00000000000' || n)::uuid, case when n = 3 then 'Pet 1' else 'Rex' end, (select id from especie where nome = 'Cão'), 'P'
from generate_series(1, 3) n;

-- Bia: duas vezes amanhã (e sem WhatsApp, pet "Pet 1"); Ana: dia que passou sem finalizar; Ana Souza: valor 3x
insert into atendimento (empresa_id, data, van_id, cliente_id, ordem)
select '00000000-0000-0000-0000-000000000001', d, (select id from van where nome = 'Van 1'), c::uuid, o
from (values (priv.hoje() + 1, 'c1000000-0000-0000-0000-000000000003', 1), (priv.hoje() + 1, 'c1000000-0000-0000-0000-000000000003', 2),
             (priv.hoje() - 2, 'c1000000-0000-0000-0000-000000000002', 1)) x(d, c, o);
with a as (
  insert into atendimento (empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
  values ('00000000-0000-0000-0000-000000000001', priv.hoje() - 3, (select id from van where nome = 'Van 1'),
          'c1000000-0000-0000-0000-000000000001', 'finalizado', now()) returning id
), i as (
  insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
  select '00000000-0000-0000-0000-000000000001', a.id, 'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true from a
  returning id
)
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
select '00000000-0000-0000-0000-000000000001', i.id, 300, 100 from i;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select gerar_avisos_parece_erro()$$, '42501', null, 'a van não gera');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas(date_trunc('month', priv.hoje() - 3)::date);
reset role;
update fatura set created_at = now() - interval '5 days';   -- pronta há 5 dias
set local role authenticated;

select ok(gerar_avisos_parece_erro() >= 6, 'gera os avisos');
select is((select count(*)::int from aviso where tipo = 'parece_cliente_repetido'), 1, 'Ana e Ana Souza no mesmo apto: repetido?');
select is((select link from aviso where tipo = 'parece_agendamento_duplo'), '/admin?dia=' || (priv.hoje() + 1), 'Bia 2x amanhã: abre o dia');
select is((select chave from aviso where tipo = 'parece_nao_finalizado'), (priv.hoje() - 2)::text, 'dia que passou sem finalizar');
select ok((select texto from aviso where tipo = 'parece_valor_estranho') like '%R$ 300,00%R$ 100,00%', 'valor 3x o preço');
select ok((select texto from aviso where tipo = 'parece_cadastro_incompleto') like '%Bia (falta WhatsApp, nome do pet)%',
          'cadastro incompleto de quem vem amanhã');
select is((select count(*)::int from aviso where tipo = 'parece_fatura_parada'), 1, 'fatura pronta há mais de 3 dias');
select is(gerar_avisos_parece_erro(), 0, 'de novo: não repete');
select resolver_aviso((select id from aviso where tipo = 'parece_cliente_repetido'));
select is(gerar_avisos_parece_erro(), 0, '"Está certo": não volta');
select is((select count(*)::int from aviso where tipo like 'parece%' and resolvido_em is null), 5, 'os outros seguem abertos');

select * from finish();
rollback;
