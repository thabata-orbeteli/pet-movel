-- Cartões da empresa (Thábata 10/12): vários cartões com dia de vencimento, fatura por cartão, lembrete de importar
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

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
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001'
     and uso <> 'van' and codigo is null and ativa order by nome limit 1) as cat,
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _v to authenticated;
create temporary table _l as select jsonb_build_array(jsonb_build_object('data', (select mes - 3 from _v),
  'descricao', 'POSTO', 'valor', 100, 'cd', 'D', 'categoria_id', (select cat from _v))) as l;
grant select on _l to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select is((select nome || ' ' || dia_vencimento from cartao), 'Cartão da empresa 15', 'começa com o cartão da empresa, dia 15');
-- o cartão da empresa passa a vencer hoje; um segundo cartão
select lives_ok($$select salvar_cartao((select id from cartao), 'Cartão da empresa', '1111 e 2222',
                  extract(day from (select hoje from _v))::smallint, true)$$, 'Carlos muda o dia');
create temporary table _c2 as select salvar_cartao(null, 'Cartão Itaú', null, 10::smallint) as id;
select throws_ok($$select salvar_cartao(null, 'cartão itaú', null, 10::smallint)$$, '23505', 'Já existe um cartão com esse nome', 'nome repetido');
select throws_ok($$select salvar_cartao(null, 'Outro', null, 32::smallint)$$, '22023', 'Dia do vencimento: de 1 a 31', 'dia inválido');

select throws_ok($$select importar_fatura_cartao((select mes from _v), (select hoje from _v), (select l from _l))$$,
                 '22023', 'Escolha o cartão', 'com dois cartões ativos, tem que escolher');

-- lembretes: o cartão da empresa vence hoje e a fatura deste mês não foi importada; o Itaú foi cadastrado agora
reset role;
select is(priv.vencimento_cartao(31::smallint, '2027-02-01'), '2027-02-28'::date, 'mês curto: último dia');
update cartao set created_at = '2026-01-01' where nome = 'Cartão da empresa';
update cartao set created_at = now() + interval '1 day' where nome = 'Cartão Itaú';
select priv.gerar_avisos_contas('00000000-0000-0000-0000-000000000001');
set local role authenticated;
select is((select count(*)::int from aviso where tipo = 'cartao_importar_atrasada' and resolvido_em is null
           and data = (select hoje from _v)), 1, 'vence hoje e não foi importada: lembrete de importar');
select is((select count(*)::int from aviso a join cartao c on c.id = a.cartao_id where c.nome = 'Cartão Itaú'), 0,
          'cartão cadastrado depois do vencimento não cobra');
select ok((select texto from aviso where tipo = 'cartao_importar_atrasada' and data = (select hoje from _v)) like 'Fatura do Cartão da empresa de %ainda não foi importada',
          'texto do lembrete com o nome do cartão');

create temporary table _f as select importar_fatura_cartao((select mes from _v), (select hoje from _v), (select l from _l), false,
                                                         (select id from cartao where nome = 'Cartão da empresa')) as id;
select is((select count(*)::int from aviso where tipo = 'cartao_importar_atrasada' and resolvido_em is null
           and data = (select hoje from _v)), 0, 'importou: o lembrete sai');
select lives_ok($$select importar_fatura_cartao((select mes from _v), (select hoje from _v), (select l from _l), false, (select id from _c2))$$,
                'outro cartão no mesmo mês não pede confirmação');

-- CNPJ digitado na conferência: grava no fornecedor sem CNPJ; o que já tem não muda
reset role;
insert into fornecedor (id, empresa_id, nome, cnpj) select ('f0000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, c
from _v, (values (1, 'Sem CNPJ', null), (2, 'Com CNPJ', '11111111000111')) x(n, nome, c);
set local role authenticated;
select importar_fatura_cartao((select mes - interval '1 month' from _v)::date, (select hoje from _v), jsonb_build_array(
  jsonb_build_object('data', (select mes - 40 from _v), 'descricao', 'A', 'valor', 10, 'cd', 'D', 'categoria_id', (select cat from _v),
                     'fornecedor_id', 'f0000000-0000-0000-0000-000000000001', 'fornecedor_cnpj', '22.222.222/0001-22'),
  jsonb_build_object('data', (select mes - 40 from _v), 'descricao', 'B', 'valor', 10, 'cd', 'D', 'categoria_id', (select cat from _v),
                     'fornecedor_id', 'f0000000-0000-0000-0000-000000000002', 'fornecedor_cnpj', '33333333000133')),
  false, (select id from cartao where nome = 'Cartão da empresa'));
select is((select cnpj from fornecedor where nome = 'Sem CNPJ'), '22222222000122', 'fornecedor sem CNPJ ganha o digitado');
select is((select cnpj from fornecedor where nome = 'Com CNPJ'), '11111111000111', 'quem já tem CNPJ não muda por aqui');

-- histórico de parcelas da planilha antiga: só sugestão; subir de novo atualiza, não duplica
select is(importar_historico_parcelas('[{"data": "2026-09-09", "descricao": "LOJA X 01 DE 04 CIDADE", "cnpj": "25.380.000/0001-00", "nf": " 4521 "},
  {"data": "2026-09-09", "descricao": "LOJA Y 01 DE 02", "cnpj": "123"}, {"data": "09/09", "descricao": "Z", "nf": "1"}]'::jsonb), 1,
  'grava só o que tem dado (CNPJ inválido fica de fora; data inválida fica de fora)');
select is(importar_historico_parcelas('[{"data": "2026-09-09", "descricao": "LOJA X 01 DE 04 CIDADE", "observacao": "Mecânica"}]'::jsonb), 1, 'subir de novo atualiza');
select is((select cnpj || ' ' || nf || ' ' || observacao from parcela_historico), '25380000000100 4521 Mecânica', 'junta sem perder o que já tinha');

-- Uber e Zul mandam recibo: no relatório do contador, "Relatório" no lugar da NF e sem destaque
select is((select string_agg(f.nome || ':' || coalesce(c.nome, '-'), ', ' order by f.nome) from fornecedor f
           left join categoria_gasto c on c.id = f.categoria_id where f.usa_recibo), 'Uber:Pessoas, Zul:Estacionamento',
          'Uber e Zul já vêm com recibo');
reset role;
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, pago_em, forma_pagamento, fornecedor_id)
select '1f000000-0000-0000-0000-000000000009', emp, '2026-11-20', '2026-11-01', cat, 'PG *PARE AZUL', 3, 'todas', 'despesa', '2026-11-20', 'pix',
       (select id from fornecedor where nome = 'Zul') from _v;
insert into lancamento_rateio (empresa_id, lancamento_id, van_id, valor)
select emp, '1f000000-0000-0000-0000-000000000009', (select id from van where nome = 'Van 1'), 3 from _v;
set local role authenticated;
select is((select x ->> 'nf' || ' ' || (x ->> 'sem_nf') from jsonb_array_elements(pagamentos_contador('2026-11-01') -> 'linhas') x
           where x ->> 'descricao' = 'PG *PARE AZUL'), 'Relatório false', 'relatório no lugar da NF, sem destaque');
-- o texto é do cadastro do fornecedor (ex.: o contador: "NF lançada pela contabilidade")
update fornecedor set sem_nf_texto = 'NF lançada pela contabilidade' where nome = 'Zul';
select is((select x ->> 'nf' from jsonb_array_elements(pagamentos_contador('2026-11-01') -> 'linhas') x
           where x ->> 'descricao' = 'PG *PARE AZUL'), 'NF lançada pela contabilidade', 'texto do cadastro no lugar da NF');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from cartao) + (select count(*)::int from parcela_historico), 0, 'a van não lê os cartões nem o histórico');

select * from finish();
rollback;
