-- R51 · Fatura com serviço sem preço: "Enviei" recusa; depois de preencher o valor, aceita
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';
set constraints all immediate;

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Ana', '09010000');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
values ('be000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001',
        'Rex', (select id from especie where nome = 'Cão'), 'P');
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
values ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '2026-11-10',
        (select id from van where nome = 'Van 1'), 'c1000000-0000-0000-0000-000000000001', 'finalizado', now());
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
values ('17000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
        'be000000-0000-0000-0000-000000000001', (select id from servico where nome = 'Banho'), true);
-- finalizado sem preço cadastrado: valor gravado nulo
insert into atendimento_item_valor (empresa_id, atendimento_item_id, valor, valor_original)
values ('00000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000001', null, null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select gerar_faturas('2026-11-01');

create function pg_temp.f() returns fatura language sql as
  $$ select * from fatura where cliente_id = 'c1000000-0000-0000-0000-000000000001' and mes = '2026-11-01' $$;

select is((pg_temp.f()).sem_preco, 1, 'fatura conta o serviço sem preço');
select throws_ok($$select marcar_enviada((pg_temp.f()).id, 0, 0)$$, '22023',
                 'Fatura com serviço sem preço: preencha o valor antes de enviar', 'Enviei recusa fatura com serviço sem preço');

select ajustar_valor_item('17000000-0000-0000-0000-000000000001', 60, 'Preço combinado');
select lives_ok($$select marcar_enviada((pg_temp.f()).id, 60, 0)$$, 'depois de preencher o valor, Enviei aceita');
select ok((pg_temp.f()).enviada_em is not null and (pg_temp.f()).total_enviado = 60, 'fatura marcada enviada com o total');

select * from finish();
rollback;
