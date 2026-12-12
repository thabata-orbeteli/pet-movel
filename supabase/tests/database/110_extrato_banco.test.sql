-- U28 · Extrato do banco: importa sem duplicar, mês pela data do movimento, tipos, ligação automática (cartão pelo
-- total, despesa pelo CNPJ, prestador pela regra), sócio, ligação à mão (Pix do prestador com a pilha), NF e
-- pendências, conferência; a van não chama
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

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
  (select id from categoria_gasto where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Contador') as cat;
grant select on _v to authenticated;

insert into socio (empresa_id, nome, pro_labore) select emp, 'Sócio', 1000 from _v;
insert into fornecedor (id, empresa_id, nome, cnpj) select 'f0000000-0000-0000-0000-000000000001', emp, 'Cosméticos X', '11111111000111' from _v;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento)
select 'b0000000-0000-0000-0000-000000000001', emp, 'Fulano', 'banhista', 'diaria' from _v;
-- despesa paga por boleto com NF (casa pelo CNPJ); despesa da pilha (sem CNPJ; liga à mão)
insert into lancamento_financeiro (id, empresa_id, data, mes, categoria_id, descricao, valor, divisao, tipo, pago_em, forma_pagamento, fornecedor_id, nf)
select x.id::uuid, emp, '2026-11-05', '2026-11-01', cat, x.d, x.valor, 'todas', 'despesa', x.pago::date, x.forma, x.f::uuid, x.nf
from _v, (values ('d0000000-0000-0000-0000-000000000001', 'Shampoo', 300.50, '2026-11-05', 'boleto', 'f0000000-0000-0000-0000-000000000001', '555 A'),
                 ('d0000000-0000-0000-0000-000000000002', 'Pilha', 50, '2026-11-10', 'pix', null, '999'),
                 ('d0000000-0000-0000-0000-000000000003', 'Sem banco', 80, '2026-11-20', 'pix', null, null)) x(id, d, valor, pago, forma, f, nf);
-- fatura do cartão: total 700 (compras 750 − estorno 50), paga em 15/11
insert into fatura_cartao (id, empresa_id, mes, vencimento, total, pago_em, forma_pagamento)
select 'fc000000-0000-0000-0000-000000000001', emp, '2026-11-01', '2026-11-15', 700, '2026-11-15', 'boleto' from _v;
-- semanas do prestador pagas em 09/11 (250) e 16/11 (400)
insert into semana_pagamento (id, empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select x.id::uuid, emp, 'b0000000-0000-0000-0000-000000000001', x.s::date, x.p::timestamptz, 'a0000000-0000-0000-0000-000000000001', jsonb_build_object('total', x.t)
from _v, (values ('5e000000-0000-0000-0000-000000000001', '2026-11-02', '2026-11-10 10:00-03', 250),
                 ('5e000000-0000-0000-0000-000000000002', '2026-11-09', '2026-11-16 10:00-03', 400)) x(id, s, p, t);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- arquivo de novembro (a Caixa filtra pela data de lançamento: o Pix de 31/10 vem nele)
create temporary table _i1 as select importar_extrato($j$[
  {"data_lancamento":"2026-11-03","data_movimento":"2026-10-31","historico":"CRED PIX CHAVE","documento":"301000","valor":90,"saldo":100,"cpf_cnpj":"***.111.111-**","nome":"CLIENTE UM"},
  {"data_lancamento":"2026-11-04","data_movimento":"2026-11-04","historico":"CRED PIX CHAVE","documento":"041000","valor":200,"saldo":300,"cpf_cnpj":"***.222.222-**","nome":"CLIENTE DOIS"},
  {"data_lancamento":"2026-11-04","data_movimento":"2026-11-04","historico":"CRED PIX CHAVE","documento":"041000","valor":200,"saldo":500,"cpf_cnpj":"***.222.222-**","nome":"CLIENTE DOIS"},
  {"data_lancamento":"2026-11-05","data_movimento":"2026-11-05","historico":"PAGAMENTO DE BOLETO","documento":"051058","valor":-300.50,"saldo":199.5,"cpf_cnpj":"11111111000111","nome":"COSMETICOS X LTDA"},
  {"data_lancamento":"2026-11-10","data_movimento":"2026-11-10","historico":"DEB PIX CHAVE","documento":"101000","valor":-300,"saldo":-100.5,"cpf_cnpj":"22222222000122","nome":"22.222.222 FULANO"},
  {"data_lancamento":"2026-11-14","data_movimento":"2026-11-14","historico":"PAGAMENTO DE BOLETO","documento":"141146","valor":-700,"saldo":-800.5,"cpf_cnpj":"99999999000199","nome":"CARTOES CAIXA VISA PJ"},
  {"data_lancamento":"2026-11-15","data_movimento":"2026-11-15","historico":"DEB PIX CHAVE","documento":"151000","valor":-1000,"saldo":-1800.5,"cpf_cnpj":"***.333.333-**","nome":"SOCIO DA SILVA"},
  {"data_lancamento":"2026-11-15","data_movimento":"2026-11-15","historico":"DEB PIX CHAVE","documento":"151001","valor":-2500,"saldo":-4300.5,"cpf_cnpj":"***.333.333-**","nome":"SOCIO DA SILVA"},
  {"data_lancamento":"2026-11-16","data_movimento":"2026-11-16","historico":"DEB PIX CHAVE","documento":"161000","valor":-400,"saldo":-4700.5,"cpf_cnpj":"22222222000122","nome":"22.222.222 FULANO"},
  {"data_lancamento":"2026-11-20","data_movimento":"2026-11-20","historico":"MENSALIDADE CESTA SERVICO","documento":"202611","valor":-189,"saldo":-4889.5,"cpf_cnpj":null,"nome":null},
  {"data_lancamento":"2026-11-21","data_movimento":"2026-11-21","historico":"CRED PIX CHAVE","documento":"211000","valor":5000,"saldo":110.5,"cpf_cnpj":"***.333.333-**","nome":"SOCIO DA SILVA"}
]$j$::jsonb) as r;

select is((select (r ->> 'novas')::int from _i1), 11, 'dois Pix iguais no mesmo minuto são duas linhas');
select is((select r -> 'meses' from _i1), '["2026-10-01", "2026-11-01"]'::jsonb, 'Pix de 31/10 fica em outubro (data movimento)');
select is((select tipo from extrato_linha where documento = '051058'), 'fornecedor', 'boleto com CNPJ de fornecedor');
select is((select (select count(*) from extrato_vinculo v where v.linha_id = l.id and v.lancamento_id = 'd0000000-0000-0000-0000-000000000001')::int
           from extrato_linha l where documento = '051058'), 1, 'boleto ligado sozinho à despesa pelo CNPJ e valor');
select is((select (select fatura_cartao_id from extrato_vinculo v where v.linha_id = l.id) from extrato_linha l where documento = '141146'),
          'fc000000-0000-0000-0000-000000000001'::uuid, 'pagamento do cartão ligado à fatura pelo total (compras − estornos)');
select is((select tipo from extrato_linha where documento = '202611'), 'banco', 'tarifa do banco');
select is((select tipo from extrato_linha where documento = '101000'), 'outra_saida', 'prestador ainda desconhecido');

-- o Carlos diz quem é o sócio; a próxima importação já sabe
select classificar_extrato((select id from extrato_linha where documento = '151000'), 'pro_labore');
select classificar_extrato((select id from extrato_linha where documento = '151001'), 'retirada_socio');
select classificar_extrato((select id from extrato_linha where documento = '211000'), 'socio_aporte');
select throws_ok($$select classificar_extrato((select id from extrato_linha where documento = '211000'), 'fornecedor')$$,
                 '22023', null, 'entrada não vira fornecedor');

-- Pix de 300 para o prestador = semana (250) + pilha (50): a NF é a dele e vale para os outros Pix do mês
select ligar_extrato((select id from extrato_linha where documento = '101000'),
  '[{"tipo":"semana","id":"5e000000-0000-0000-0000-000000000001"},{"tipo":"lancamento","id":"d0000000-0000-0000-0000-000000000002"}]');
select is((select tipo from extrato_linha where documento = '101000'), 'prestador', 'linha com semana vira prestador');
select is((select r.prestador_id from extrato_regra r where r.pessoa = '22222222000122|22.222.222 FULANO'),
          'b0000000-0000-0000-0000-000000000001'::uuid, 'regra guarda o prestador');
select is((select x ->> 'pendente' from extrato_mes('2026-11-01') m, jsonb_array_elements(m -> 'linhas') x where x ->> 'documento' = '101000'),
          'true', 'Pix do prestador com a pilha: a NF da pilha não serve, falta a dele');
select throws_ok($$select ligar_extrato((select id from extrato_linha where documento = '161000'),
  '[{"tipo":"lancamento","id":"d0000000-0000-0000-0000-000000000002"}]')$$, '23505', null, 'um lançamento só em uma linha');
select is(nf_extrato((select id from extrato_linha where documento = '101000'), '14', null, true), 2,
          'NF do prestador vai para os outros Pix dele no mês');

select is(nf_extrato((select id from extrato_linha where documento = '202611'), '055383 A, 055384 B, 055385 C, 055386 A, 055387 B, 055388 C, 055389', null), 1,
          'várias NFs na mesma linha (mais de 60 letras)');
create temporary table _m as select extrato_mes('2026-11-01') as r;
select is((select x ->> 'nf_efetiva' from _m, jsonb_array_elements(r -> 'linhas') x where x ->> 'documento' = '051058'),
          '555 A', 'NF vem da despesa ligada');
select is((select (x ->> 'pendente')::boolean from _m, jsonb_array_elements(r -> 'linhas') x where x ->> 'documento' = '161000'),
          false, 'Pix com NF digitada não fica pendente');
select is((select jsonb_agg(x ->> 'descricao' order by x ->> 'descricao') from _m, jsonb_array_elements(r -> 'sem_ligacao') x where (x ->> 'no_mes')::boolean),
          '["Sem banco", "Semana de 09/11/2026"]'::jsonb, 'conferência: no sistema e não no banco');
select is((select (r -> 'resumo') - 'pendentes'::text from _m),
          '{"entradas": 5400.00, "saidas": 5389.50, "clientes": 400.00, "dinheiro_vans": 0}'::jsonb, 'resumo do mês');
select is((select (x ->> 'rotulo') from _m, jsonb_array_elements(r -> 'linhas') x where x ->> 'documento' = '211000'),
          'Empréstimo', 'Pix do sócio para a empresa');

-- o arquivo de dezembro traz de novo o Pix de 31/10 e um Pix novo do sócio (já conhecido)
create temporary table _i2 as select importar_extrato($j$[
  {"data_lancamento":"2026-11-03","data_movimento":"2026-10-31","historico":"CRED PIX CHAVE","documento":"301000","valor":90,"saldo":100,"cpf_cnpj":"***.111.111-**","nome":"CLIENTE UM"},
  {"data_lancamento":"2026-12-02","data_movimento":"2026-12-02","historico":"DEB PIX CHAVE","documento":"021000","valor":-1000,"saldo":0,"cpf_cnpj":"***.333.333-**","nome":"SOCIO DA SILVA"},
  {"data_lancamento":"2026-12-02","data_movimento":"2026-12-02","historico":"DEB PIX CHAVE","documento":"021001","valor":-30,"saldo":0,"cpf_cnpj":"***.333.333-**","nome":"SOCIO DA SILVA"}
]$j$::jsonb) as r;
select is((select r ->> 'repetidas' from _i2), '1', 'linha repetida não duplica');
select is((select string_agg(tipo, ',' order by documento) from extrato_linha where mes = '2026-12-01'),
          'pro_labore,retirada_socio', 'sócio reconhecido: pró-labore pelo valor, o resto é retirada');

-- planilha antiga com a coluna NF: o tipo dela vale e ensina quem é o sócio
select importar_extrato($j$[
  {"data_lancamento":"2026-09-02","data_movimento":"2026-09-02","historico":"DEB PIX CHAVE","documento":"051002","valor":-700,"saldo":0,"cpf_cnpj":"***.444.444-**","nome":"OUTRO NOME DO SOCIO","nf":"Retirada Sócio","tipo":"retirada_socio"},
  {"data_lancamento":"2026-09-03","data_movimento":"2026-09-03","historico":"CRED PIX CHAVE","documento":"031000","valor":50,"saldo":0,"cpf_cnpj":"***.555.555-**","nome":"CLIENTE TRES","tipo":"pro_labore"}
]$j$::jsonb);
select is((select tipo from extrato_regra where pessoa = '***.444.444-**|OUTRO NOME DO SOCIO'), 'socio', 'regra aprendida da planilha antiga');
select is((select tipo || ' ' || coalesce(nf, '-') from extrato_linha where documento = '031000'), 'cliente -', 'tipo do arquivo que não serve é ignorado');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select extrato_mes('2026-11-01')$$, '42501', null, 'van não lê o extrato');
select is((select count(*)::int from extrato_linha), 0, 'van não vê as linhas');

select * from finish();
rollback;
