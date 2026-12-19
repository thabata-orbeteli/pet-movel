-- T41 · Corrigir atendimento finalizado (valores e comissões) e valor previsto
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(29);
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
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Tosa da raça') as tosa,
  (select id from servico where nome = 'Hidratação') as hidra,
  (select id from prestador where nome = 'José Bispo') as bispo,
  (select id from tipo_comissao where nome = 'Hidratação') as t_hidra, (select id from tipo_comissao where nome = 'Tosa da raça') as t_tosa;
grant select on _v to authenticated;

insert into tabela_preco (id, empresa_id, nome, vigencia_inicio)
select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela 2026', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001', s, cao, 'P', v from _v,
  (values ((select banho from _v), 50), ((select tosa from _v), 80), ((select hidra from _v), 20)) x(s, v);
insert into raca (id, empresa_id, especie_id, nome, porte_padrao) select 'ac000000-0000-0000-0000-000000000001', emp, cao, 'Poodle T', 'P' from _v;
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, raca_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'c1000000-0000-0000-0000-000000000001', nome, cao, raca, 'P'
from _v, (values (1, 'Rex', 'ac000000-0000-0000-0000-000000000001'::uuid), (2, 'Bob', null), (3, 'Tom', null)) x(n, nome, raca);
insert into preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
-- 130002: o preço da raça (60) e o preço do cliente (hidratação 15) viraram preço de cada pet
select emp, 'c1000000-0000-0000-0000-000000000001'::uuid, 'be000000-0000-0000-0000-000000000002'::uuid, banho, 40 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho, 60 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', hidra, 15 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000002', hidra, 15 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000003', hidra, 15 from _v;

-- F: finalizado na Van 1 em 02/12 com o Bispo: Tom banho (50) e Tom hidratação (15, comissão 5)
insert into escala (empresa_id, data, van_id, prestador_id, funcao) select emp, '2026-12-02', van1, bispo, 'tosador' from _v;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select 'a1000000-0000-0000-0000-000000000001', emp, '2026-12-02', van1, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now() from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, 'a1000000-0000-0000-0000-000000000001',
       'be000000-0000-0000-0000-000000000003', s, true
from _v, (values ('11', (select banho from _v)), ('12', (select hidra from _v))) x(i, s);
select priv.gravar_valores('a1000000-0000-0000-0000-000000000001'), priv.gravar_comissoes('a1000000-0000-0000-0000-000000000001');
-- P: agendado, um item de cada ordem do preço
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000002', emp, '2026-12-10', van1, 'c1000000-0000-0000-0000-000000000001' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id)
select ('17000000-0000-0000-0000-0000000000' || i)::uuid, emp, 'a1000000-0000-0000-0000-000000000002', p::uuid, s
from _v, (values ('21', 'be000000-0000-0000-0000-000000000002', (select banho from _v)),   -- pet 40
                 ('22', 'be000000-0000-0000-0000-000000000003', (select hidra from _v)),   -- cliente 15
                 ('23', 'be000000-0000-0000-0000-000000000001', (select banho from _v)),   -- raça 60
                 ('24', 'be000000-0000-0000-0000-000000000003', (select banho from _v))    -- tabela 50
         ) x(i, p, s);

create function pg_temp.total() returns numeric language sql as $$
  select coalesce(sum(v.valor), 0) from atendimento_item i join atendimento_item_valor v on v.atendimento_item_id = i.id
  where i.atendimento_id = 'a1000000-0000-0000-0000-000000000001' and i.feito is distinct from false $$;
create function pg_temp.comissoes() returns text language sql as $$
  select coalesce(string_agg(t.nome || ':' || c.valor, ', ' order by t.nome), '') from comissao c
  join tipo_comissao t on t.id = c.tipo_comissao_id where c.atendimento_id = 'a1000000-0000-0000-0000-000000000001' $$;

select is(pg_temp.total(), 65::numeric, 'antes: 50 + 15');
select is(pg_temp.comissoes(), 'Hidratação:5.00', 'antes: comissão da hidratação');

-- ================================================================ van
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001', '{}', '[]', '{}', 'x')$$,
                 '42501', null, 'van não corrige');
select throws_ok($$select * from valor_previsto('a1000000-0000-0000-0000-000000000002')$$, '42501', null, 'van não lê o valor previsto');
select is((select count(*)::int from atendimento_item_valor) + (select count(*)::int from comissao), 0, 'van não lê valores nem comissões');

-- ================================================================ admin
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
-- valor previsto bate com preco_vigente nas 4 ordens
select is((select total from valor_previsto('a1000000-0000-0000-0000-000000000002')), 165::numeric, 'previsto: 40 + 15 + 60 + 50');
select is((select sum(preco_vigente(pet_id, servico_id, '2026-12-10')) from atendimento_item
           where atendimento_id = 'a1000000-0000-0000-0000-000000000002'), 165::numeric, 'previsto = soma do preco_vigente');
select is((select array_agg(preco_vigente(pet_id, servico_id, '2026-12-10') order by id) from atendimento_item
           where atendimento_id = 'a1000000-0000-0000-0000-000000000002'), array[40, 15, 60, 50]::numeric[],
          'as 4 ordens: pet, cliente, raça, tabela');
select is((select sem_preco from valor_previsto('a1000000-0000-0000-0000-000000000002')), 0, 'nenhum sem preço');

select lives_ok($$select ajustar_valor_item('17000000-0000-0000-0000-000000000011', 45, 'desconto')$$, 'Carlos ajusta o banho para 45');

select throws_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001',
                   array['17000000-0000-0000-0000-000000000011']::uuid[], '[]', '{}', '  ')$$, '22023', 'Diga o motivo da correção', 'sem motivo recusa');
select throws_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000002',
                   array['17000000-0000-0000-0000-000000000021']::uuid[], '[]', '{}', 'x')$$, '22023',
                 'Só dá para corrigir atendimento finalizado', 'agendado não se corrige por aqui');
select throws_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001', '{}', '[]', '{}', 'x')$$, '22023', null,
                 'sem nenhum serviço recusa');

-- tira a hidratação e inclui a tosa da raça do Rex
select lives_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001',
                  array['17000000-0000-0000-0000-000000000011']::uuid[],
                  jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-000000000001', 'servico_id', (select tosa from _v))),
                  '{}', 'equipe marcou errado')$$, 'corrige: tira hidratação, inclui tosa');
select is(pg_temp.total(), 125::numeric, 'total: banho ajustado 45 + tosa nova 80 (hidratação não conta)');
select is((select valor from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000011'), 45.00::numeric(10,2),
          'valor ajustado à mão não muda');
select is(pg_temp.comissoes(), 'Tosa da raça:25.00', 'comissão: sai a hidratação, entra a tosa da raça');
select is((select row(usuario_id, motivo)::text from atendimento_correcao where atendimento_id = 'a1000000-0000-0000-0000-000000000001'),
          row('a0000000-0000-0000-0000-000000000001'::uuid, 'equipe marcou errado')::text, 'quem corrigiu e por quê');

-- volta a hidratação; o Carlos define a comissão dela à mão; nova correção não mexe nela
select lives_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001',
                  (select array_agg(id) from atendimento_item where atendimento_id = 'a1000000-0000-0000-0000-000000000001'), '[]', '{}', 'era isso')$$,
                'remarca a hidratação');
select is(pg_temp.total(), 140::numeric, 'hidratação volta com o valor gravado (15)');
select lives_ok($$select definir_comissao((select id from comissao where tipo_comissao_id = (select t_hidra from _v)), (select bispo from _v), 9)$$,
                'Carlos define a comissão da hidratação em 9');
select lives_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001',
                  (select array_agg(id) from atendimento_item where atendimento_id = 'a1000000-0000-0000-0000-000000000001'), '[]',
                  array['be000000-0000-0000-0000-000000000003']::uuid[], 'Tom era G')$$, 'marca G no Tom');
select is(pg_temp.comissoes(), 'G:10.00, Hidratação:9.00, Tosa da raça:25.00',
          'comissão definida à mão fica; G entra');
-- tipo desativado: comissão automática de serviço desmarcado sai mesmo assim
reset role;
update tipo_comissao set ativo = false where id = (select t_tosa from _v);
set local role authenticated;
select lives_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001',
                  array['17000000-0000-0000-0000-000000000011', '17000000-0000-0000-0000-000000000012']::uuid[], '[]',
                  array['be000000-0000-0000-0000-000000000003']::uuid[], 'Rex não fez tosa')$$, 'desmarca a tosa (tipo desativado)');
select is(pg_temp.comissoes(), 'G:10.00, Hidratação:9.00', 'comissão da tosa desmarcada sai mesmo com o tipo desativado');
-- serviço sem preço incluído na correção avisa, mesmo com aviso antigo resolvido
reset role;
insert into aviso (empresa_id, tipo, atendimento_id, texto, resolvido_em, resolvido_por)
values ('00000000-0000-0000-0000-000000000001', 'sem_preco', 'a1000000-0000-0000-0000-000000000001', 'antigo', now(),
        'a0000000-0000-0000-0000-000000000001');
set local role authenticated;
select lives_ok($$select corrigir_atendimento_finalizado('a1000000-0000-0000-0000-000000000001',
                  array['17000000-0000-0000-0000-000000000011', '17000000-0000-0000-0000-000000000012']::uuid[],
                  jsonb_build_array(jsonb_build_object('pet_id', 'be000000-0000-0000-0000-000000000003',
                    'servico_id', (select id from servico where nome = 'Stripping'))),
                  array['be000000-0000-0000-0000-000000000003']::uuid[], 'fez stripping')$$, 'inclui serviço sem preço');
select is((select count(*)::int from aviso where atendimento_id = 'a1000000-0000-0000-0000-000000000001' and tipo = 'sem_preco'
           and resolvido_em is null and texto like '%Tom (Stripping)%'), 1, 'aviso de sem preço novo');
-- a van não lê o registro da correção
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from atendimento_correcao), 0, 'van não lê o motivo da correção');
reset role;
select ok(exists (select 1 from log_alteracao where tabela = 'atendimento_item' and campo = 'feito'), 'correção na auditoria');

select * from finish();
rollback;
