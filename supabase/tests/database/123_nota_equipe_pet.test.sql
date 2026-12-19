-- U49 · Anotação fixa do pet pela equipe: a van grava em pet do próprio atendimento de hoje e recusa outro;
-- reenvio não duplica; a nova substitui a anterior; aviso no sino; a van lê a anotação
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');

insert into cliente (id, empresa_id, nome, rua, numero, bairro, cep) values
  ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', 'Rua Sete', '7', 'Jardim', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte, observacoes)
select x.id, '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', x.nome,
       (select id from especie where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1), 'M', 'Do Carlos'
from (values ('d1000000-0000-0000-0000-000000000001'::uuid, 'Rex'), ('d1000000-0000-0000-0000-000000000002'::uuid, 'Bob')) x(id, nome);
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao)
select x.id, '00000000-0000-0000-0000-000000000001', x.data,
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = x.van),
       'c1000000-0000-0000-0000-000000000001', 1, 'agendado'
from (values ('a1000000-0000-0000-0000-000000000001'::uuid, priv.hoje(), 'Van 1'),
             ('a1000000-0000-0000-0000-000000000002'::uuid, priv.hoje(), 'Van 2'),
             ('a1000000-0000-0000-0000-000000000003'::uuid, priv.hoje() - 3, 'Van 1')) x(id, data, van);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id)
select '00000000-0000-0000-0000-000000000001', x.at, x.pet,
       (select id from servico where empresa_id = '00000000-0000-0000-0000-000000000001' order by nome limit 1)
from (values ('a1000000-0000-0000-0000-000000000001'::uuid, 'd1000000-0000-0000-0000-000000000001'::uuid),
             ('a1000000-0000-0000-0000-000000000002'::uuid, 'd1000000-0000-0000-0000-000000000002'::uuid),
             ('a1000000-0000-0000-0000-000000000003'::uuid, 'd1000000-0000-0000-0000-000000000002'::uuid)) x(at, pet);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(anotar_pet('a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', ' Morde na tosa da pata ', now() - interval '10 minutes'),
          'aplicado', 'van anota no pet do próprio atendimento de hoje');
select is(anotar_pet('a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Morde na tosa da pata', now() - interval '10 minutes'),
          'repetido', 'reenvio da fila não muda nada');
select throws_ok($$ select anotar_pet('a1000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000002', 'x', now()) $$,
          '22023', 'Pet não encontrado no atendimento de hoje', 'recusa atendimento de outra van');
select throws_ok($$ select anotar_pet('a1000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002', 'x', now()) $$,
          '22023', 'Pet não encontrado no atendimento de hoje', 'recusa atendimento de outro dia');
select throws_ok($$ select anotar_pet('a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002', 'x', now()) $$,
          '22023', 'Pet não encontrado no atendimento de hoje', 'recusa pet que não está no atendimento');
select throws_ok($$ select anotar_pet('a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', '  ', now()) $$,
          '22023', 'Escreva a anotação', 'anotação vazia recusada');
select is(anotar_pet('a1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'Usar focinheira', now()),
          'aplicado', 'nova anotação');
select is((select (nota_equipe, observacoes) from pet where id = 'd1000000-0000-0000-0000-000000000001'),
          ('Usar focinheira'::text, 'Do Carlos'::text), 'van lê a anotação; a nova substitui a anterior; observações intactas');
reset role;

select is((select count(*)::int from aviso where tipo = 'nota_pet'), 2, 'um aviso no sino por anotação (reenvio não duplica)');
select is((select texto from aviso where tipo = 'nota_pet' order by texto desc limit 1),
          'Van 1 anotou no pet Rex (Ana): Usar focinheira', 'texto do aviso');

select * from finish();
rollback;
