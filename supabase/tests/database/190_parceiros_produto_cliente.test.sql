-- Parceiros (apagar só sem uso) e produto comprado para o cliente (reembolso na fatura, com estorno). Thábata 20/12.
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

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

insert into cliente (id, empresa_id, nome, cep) values
  ('c8000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Cliente do produto', '01001000');
insert into parceiro (id, empresa_id, nome) values
  ('9b000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Sem uso'),
  ('9b000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Com cliente');
insert into cliente_parceiro (empresa_id, cliente_id, parceiro_id) values
  ('00000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', '9b000000-0000-0000-0000-000000000002');

create temporary table _p (id uuid);
grant select, insert on _p to authenticated;
create temporary table _m as select date_trunc('month', now() at time zone 'America/Sao_Paulo')::date as mes;
grant select on _m to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

-- parceiros
select throws_ok($$select apagar_parceiro('9b000000-0000-0000-0000-000000000002')$$, '22023',
                 'Este parceiro já tem lançamentos ou clientes: desative em vez de apagar', 'parceiro usado não se apaga');
select lives_ok($$select apagar_parceiro('9b000000-0000-0000-0000-000000000001')$$, 'parceiro sem uso se apaga');
select is((select count(*)::int from parceiro where id = '9b000000-0000-0000-0000-000000000001'), 0, 'apagado');
select lives_ok($$update parceiro set nome = 'Petlove', ativo = false where id = '9b000000-0000-0000-0000-000000000002'$$,
                'admin renomeia e desativa');
select is((select tipo from parceiro where id = '9b000000-0000-0000-0000-000000000002'), 'comissao', 'tipo padrão: comissão');
select throws_ok($$update parceiro set tipo = 'outro' where id = '9b000000-0000-0000-0000-000000000002'$$, '23514', null,
                 'tipo só comissão ou clientes');

-- produto para o cliente
select throws_ok($$select lancar_produto_cliente('c8000000-0000-0000-0000-000000000001', (select mes from _m), 50, ' ')$$,
                 '22023', 'Diga qual é o produto', 'pede a descrição');
select throws_ok($$select lancar_produto_cliente('c8000000-0000-0000-0000-000000000001', (select mes from _m), -5, 'Ração')$$,
                 '22023', 'Diga o valor do produto', 'valor positivo');
insert into _p select lancar_produto_cliente('c8000000-0000-0000-0000-000000000001', (select mes from _m), 189.9, ' Ração Golden 15 kg ');
select is((select motivo || '|' || valor || '|' || produto from fatura_ajuste where id = (select id from _p)),
          'Produto: Ração Golden 15 kg|189.90|true', 'produto vira ajuste marcado, com "Produto:" no motivo');
select is((select total::text || '|' || ajustes from fatura where cliente_id = 'c8000000-0000-0000-0000-000000000001' and mes = (select mes from _m)),
          '189.90|189.90', 'entra no total da fatura como ajuste (fora do faturamento)');
select is((select (resumo_fechamento((select mes from _m))->>'faturado')::numeric), 0::numeric, 'não conta no faturado do mês');

select lives_ok($$select estornar_produto_cliente((select id from _p))$$, 'estorna o produto');
select is((select motivo || '|' || valor || '|' || produto from fatura_ajuste where estorno_de = (select id from _p)),
          'Estorno: Ração Golden 15 kg|-189.90|true', 'estorno com o valor contrário');
select is((select total from fatura where cliente_id = 'c8000000-0000-0000-0000-000000000001' and mes = (select mes from _m)),
          0::numeric, 'fatura volta a zero');
select throws_ok($$select estornar_produto_cliente((select id from _p))$$, '22023', 'Este produto já foi estornado', 'estorno só uma vez');

-- a van não usa
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select lancar_produto_cliente('c8000000-0000-0000-0000-000000000001', (select mes from _m), 10, 'X')$$,
                 '42501', null, 'van não lança produto');
select throws_ok($$select apagar_parceiro('9b000000-0000-0000-0000-000000000002')$$, '42501', null, 'van não apaga parceiro');

select * from finish();
rollback;
