-- U36 · CNPJ do prestador: validado e único; Pix para o CNPJ vira "prestador" e liga sozinho à semana pelo valor;
-- a regra do Carlos para a pessoa vale antes; a van não lê o CNPJ
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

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

insert into prestador (id, empresa_id, nome, funcao, forma_pagamento, cnpj) values
  ('b0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Fulano', 'banhista', 'diaria', '11222333000181');
insert into semana_pagamento (id, empresa_id, prestador_id, semana, pago_em, pago_por, congelado) values
  ('5e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001',
   '2026-11-02', '2026-11-10 10:00-03', 'a0000000-0000-0000-0000-000000000001', '{"total": 250}');
-- regra do Carlos para outro nome com o mesmo CNPJ: vale antes do CNPJ
insert into extrato_regra (empresa_id, pessoa, tipo)
values ('00000000-0000-0000-0000-000000000001', '11222333000181|OUTRA COISA', 'outra_saida');

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select throws_ok($$insert into prestador (nome, funcao, forma_pagamento, cnpj) values ('X', 'banhista', 'diaria', '11222333000100')$$,
                 '23514', null, 'CNPJ com dígito errado recusado');
select throws_ok($$insert into prestador (nome, funcao, forma_pagamento, cnpj) values ('Y', 'banhista', 'diaria', '11222333000181')$$,
                 '23505', null, 'mesmo CNPJ em dois prestadores recusado');

select lives_ok($$select importar_extrato($j$[
  {"data_lancamento":"2026-11-10","data_movimento":"2026-11-10","historico":"DEB PIX CHAVE","documento":"101000","valor":-250,"saldo":0,"cpf_cnpj":"11222333000181","nome":"11.222.333 FULANO MEI"},
  {"data_lancamento":"2026-11-11","data_movimento":"2026-11-11","historico":"DEB PIX CHAVE","documento":"111000","valor":-99,"saldo":0,"cpf_cnpj":"11222333000181","nome":"OUTRA COISA"},
  {"data_lancamento":"2026-11-12","data_movimento":"2026-11-12","historico":"DEB PIX CHAVE","documento":"121000","valor":-50,"saldo":0,"cpf_cnpj":"44555666000181","nome":"NINGUEM"}
]$j$::jsonb)$$, 'importa o extrato');
select is((select array_agg(tipo order by documento) from extrato_linha), array['prestador', 'outra_saida', 'outra_saida'],
          'Pix para o CNPJ do prestador vira prestador; a regra do Carlos vale antes; CNPJ desconhecido fica como outra saída');
select is((select v.semana_pagamento_id from extrato_vinculo v join extrato_linha l on l.id = v.linha_id where l.documento = '101000'),
          '5e000000-0000-0000-0000-000000000001'::uuid, 'liga sozinho à semana do prestador pelo valor');

-- a van não lê o CNPJ
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from prestador), 0, 'van não lê a tabela de prestadores');
select is((select count(*)::int from prestador where cnpj is not null), 0, 'van não vê CNPJ');

select * from finish();
rollback;
