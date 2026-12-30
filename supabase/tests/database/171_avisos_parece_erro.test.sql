-- 20261216200500 · Avisos do que parece erro: cliente repetido, cliente 2x no dia, dia passado sem finalizar,
-- valor fora do comum, cadastro incompleto de amanhã, fatura parada. Não repete o que o Carlos já viu.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(29);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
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
-- cobrança do mês em andamento, criada há 5 dias (Thábata 19/12: o mês não acabou, não é aviso)
update fatura set created_at = now() - interval '5 days', mes = date_trunc('month', priv.hoje())::date;
set local role authenticated;

select ok(gerar_avisos_parece_erro() >= 5, 'gera os avisos');
select is((select count(*)::int from aviso where tipo = 'parece_cliente_repetido'), 1, 'Ana e Ana Souza no mesmo apto: repetido?');
select is((select link from aviso where tipo = 'parece_agendamento_duplo'), '/admin?dia=' || (priv.hoje() + 1), 'Bia 2x amanhã: abre o dia');
select is((select chave from aviso where tipo = 'parece_nao_finalizado'), (priv.hoje() - 2)::text, 'dia que passou sem finalizar');
select ok((select texto from aviso where tipo = 'parece_valor_estranho') like '%R$ 300,00%R$ 100,00%', 'valor 3x o preço');
select ok((select texto from aviso where tipo = 'parece_cadastro_incompleto') like '%Bia (falta WhatsApp, nome do pet)%',
          'cadastro incompleto de quem vem amanhã');
select is((select count(*)::int from aviso where tipo = 'parece_fatura_parada'), 0, 'cobrança do mês em andamento: sem aviso');
select is(gerar_avisos_parece_erro(), 0, 'de novo: não repete');
select resolver_aviso((select id from aviso where tipo = 'parece_cliente_repetido'));
select is(gerar_avisos_parece_erro(), 0, '"Está certo": não volta');
select is((select count(*)::int from aviso where tipo like 'parece%' and resolvido_em is null), 4, 'os outros seguem abertos');

-- cobrança antecipada (feita de propósito antes do fim do mês): conta desde que foi criada
reset role;
update fatura set antecipada_ate = priv.hoje() - 5;
set local role authenticated;
select is(gerar_avisos_parece_erro(), 1, 'cobrança antecipada parada há 5 dias: avisa');

-- mês que já acabou: conta a partir do dia 1º do mês seguinte
reset role;
delete from aviso where tipo = 'parece_fatura_parada';
update fatura set antecipada_ate = null, created_at = now() - interval '70 days',
                  mes = (date_trunc('month', priv.hoje()) - interval '2 months')::date;
set local role authenticated;
select is(gerar_avisos_parece_erro(), 1, 'mês fechado e sem envio: avisa');
select ok((select texto from aviso where tipo = 'parece_fatura_parada')
          like '%está pronta há ' || (priv.hoje() - (date_trunc('month', priv.hoje()) - interval '1 month')::date) || ' dias%',
          'dias contados desde o fim do mês da cobrança');

-- o motivo acabou: o aviso sai sozinho (Thábata 23/12)
reset role;
delete from aviso where tipo = 'parece_cliente_repetido';
set local role authenticated;
select is(gerar_avisos_parece_erro(), 1, 'os dois cadastros seguem iguais: avisa');
update cliente set nome = 'Ana Souza Lima' where id = 'c1000000-0000-0000-0000-000000000001';
select is((select count(*)::int from aviso where tipo = 'parece_cliente_repetido'), 1, 'mudou o nome, mas ainda parece repetido: fica');
update cliente set apto = '102' where id = 'c1000000-0000-0000-0000-000000000001';
select is((select count(*)::int from aviso where tipo = 'parece_cliente_repetido'), 0, 'arrumou a ficha: some na hora');
update cliente set apto = '101' where id = 'c1000000-0000-0000-0000-000000000001';
select gerar_avisos_parece_erro();
select is((select count(*)::int from aviso where tipo = 'parece_cliente_repetido'), 1, 'voltou a ficar igual: avisa de novo');
select juntar_clientes('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002');
select is((select count(*)::int from aviso where tipo = 'parece_cliente_repetido'), 0, 'juntou os dois: some na hora');
reset role;
insert into contato (empresa_id, cliente_id, nome, whatsapp, agenda)
select '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 'Bia', '+5511900000003', true;
select ok((select texto from aviso where tipo = 'parece_cadastro_incompleto') like '%Bia (falta nome do pet)%',
          'pôs o WhatsApp: o aviso se atualiza com o que ainda falta');
-- virada do dia (Tata 30/12): o texto não diz "Amanhã", hoje também conta e o dia que passou sai sozinho
select ok((select texto from aviso where tipo = 'parece_cadastro_incompleto') like to_char(priv.hoje() + 1, 'DD/MM') || ', 1 cliente com%',
          'o texto leva só a data: "Hoje" ou "Amanhã" quem escreve é a tela');
insert into atendimento (empresa_id, data, van_id, cliente_id, ordem)
select '00000000-0000-0000-0000-000000000001', priv.hoje(), (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000003', 1;
insert into aviso (empresa_id, tipo, data, texto, chave)
select '00000000-0000-0000-0000-000000000001', 'parece_cadastro_incompleto', d, 'Amanhã (x), 1 cliente', d::text
from (values (priv.hoje() - 1), (priv.hoje() - 90)) x (d);
set local role authenticated;
select ok(gerar_avisos_parece_erro() >= 3, 'refaz: cria o de hoje e tira os que passaram');
select is((select array_agg(data order by data) from aviso where tipo = 'parece_cadastro_incompleto'),
          array[priv.hoje(), priv.hoje() + 1], 'só hoje e amanhã');
select is((select link from aviso where tipo = 'parece_cadastro_incompleto' and data = priv.hoje()), '/admin?dia=' || priv.hoje(), 'o de hoje abre hoje');
select is(gerar_avisos_parece_erro(), 0, 'de novo: não muda nada');
reset role;
update pet set nome = 'Mel' where id = 'be000000-0000-0000-0000-000000000003';
select is((select count(*)::int from aviso where tipo = 'parece_cadastro_incompleto'), 0, 'cadastro completo: some na hora');
delete from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000003' and ordem = 2;
select is((select count(*)::int from aviso where tipo = 'parece_agendamento_duplo'), 0, 'tirou o agendamento em dobro: some na hora');
update atendimento set situacao = 'cancelado' where data = priv.hoje() - 2;
select is((select count(*)::int from aviso where tipo = 'parece_nao_finalizado'), 0, 'resolveu o dia que passou: some na hora');
update atendimento_item_valor set valor = 100 where valor = 300;
select is((select count(*)::int from aviso where tipo = 'parece_valor_estranho'), 0, 'corrigiu o valor: some na hora');

select * from finish();
rollback;
