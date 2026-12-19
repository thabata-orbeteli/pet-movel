-- T22 · Valores e comissões gravados ao finalizar; ajustes do admin; a van não lê nem executa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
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

-- ================================================================ cenário (como dono do banco)
create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Tosa da raça') as tosa,
  (select id from servico where nome = 'Hidratação') as hidra, (select id from servico where nome = 'Trimming') as trim,
  (select id from prestador where nome = 'José Bispo') as bispo, (select id from prestador where nome = 'Larissa') as larissa,
  (select id from prestador where nome = 'Leonardo') as leo, (select id from prestador where nome = 'Edemir') as edemir,
  (select id from prestador where nome = 'Angélica') as angelica,
  (select id from tipo_comissao where nome = 'Hidratação') as t_hidra, (select id from tipo_comissao where nome = 'Trimming') as t_trim;
grant select on _v to authenticated;

insert into servico (id, empresa_id, nome, ordem) select '5e000000-0000-0000-0000-000000000001', emp, 'Tosa higiênica', 9 from _v;
insert into tabela_preco (id, empresa_id, nome, vigencia_inicio)
select '7a000000-0000-0000-0000-000000000001', emp, 'Tabela 2026', '2026-01-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000001', s, cao, 'P', v from _v,
  (values ((select banho from _v), 50), ((select tosa from _v), 80), ((select hidra from _v), 20),
          ('5e000000-0000-0000-0000-000000000001'::uuid, 10)) x(s, v);
insert into raca (id, empresa_id, especie_id, nome, porte_padrao) select 'ac000000-0000-0000-0000-000000000001', emp, cao, 'Poodle T', 'P' from _v;

insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, raca_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'c1000000-0000-0000-0000-000000000001', nome, cao, raca, 'P'
from _v, (values (1, 'Rex', 'ac000000-0000-0000-0000-000000000001'::uuid), (2, 'Bob', null), (3, 'Tom', null), (4, 'Lia', null)) x(n, nome, raca);
insert into preco_cliente (empresa_id, cliente_id, pet_id, servico_id, valor)
-- 130002: o preço da raça (60) e o preço do cliente (hidratação 15) viraram preço de cada pet
select emp, 'c1000000-0000-0000-0000-000000000001'::uuid, 'be000000-0000-0000-0000-000000000002'::uuid, banho, 40 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', banho, 60 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', hidra, 15 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000002', hidra, 15 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000003', hidra, 15 from _v union all
select emp, 'c1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000004', hidra, 15 from _v;

-- Bispo: Hidratação com valor próprio 7; Trimming com valor próprio 0 (sem comissão)
update prestador_comissao set valor = 7 where prestador_id = (select bispo from _v) and tipo_comissao_id = (select t_hidra from _v);
update prestador_comissao set valor = 0 where prestador_id = (select bispo from _v) and tipo_comissao_id = (select t_trim from _v);
-- Larissa também com Hidratação liberada (para o caso de duas pessoas)
insert into prestador_comissao (empresa_id, prestador_id, tipo_comissao_id) select emp, larissa, t_hidra from _v;

-- Atendimentos de 02/12: 1 na Van 1 (Leonardo + Bispo), 2 na Van 2 (Edemir + Angélica, sem liberação),
-- 3 na Van 3 (sem escala); 4 na Van 1 em 01/12 com Bispo e Larissa (duas pessoas, escala antiga)
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, d::date, v, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now()
from _v, (values (1, '2026-12-02', (select van1 from _v)), (2, '2026-12-02', (select van2 from _v)),
                 (3, '2026-12-02', (select van3 from _v)), (4, '2026-12-01', (select van1 from _v))) x(n, d, v);
-- 5: ainda agendado (não grava nada)
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000005', emp, '2026-12-02', van1, 'c1000000-0000-0000-0000-000000000001' from _v;
insert into atendimento_item (id, empresa_id, atendimento_id, pet_id, servico_id, feito, g)
select ('17000000-0000-0000-0000-0000000000' || id)::uuid, emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid,
       ('be000000-0000-0000-0000-00000000000' || p)::uuid, s, f, g
from _v, (values
  ('11', 1, 2, (select banho from _v), true, false),   -- Bob banho: preço do pet 40
  ('12', 1, 3, (select banho from _v), true, false),   -- Tom banho: tabela 50
  ('13', 1, 3, (select hidra from _v), true, false),   -- Tom hidratação: preço do cliente 15
  ('14', 1, 1, (select banho from _v), true, true),    -- Rex banho: raça 60; G
  ('15', 1, 1, (select tosa from _v), true, false),    -- Rex tosa da raça: 80
  ('16', 1, 4, (select trim from _v), true, false),    -- Lia trimming: sem preço
  ('17', 1, 4, (select banho from _v), false, true),   -- Lia banho: não feito (G marcado não vale)
  ('18', 1, 4, '5e000000-0000-0000-0000-000000000001'::uuid, true, false),  -- tosa higiênica
  ('21', 2, 3, (select hidra from _v), true, false),
  ('31', 3, 3, (select hidra from _v), true, false),
  ('41', 4, 3, (select hidra from _v), true, false),
  ('51', 5, 3, (select hidra from _v), null, false)
) x(id, a, p, s, f, g);

insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-12-02'::date, van1, leo, 'motorista'::funcao_prestador from _v union all
select emp, '2026-12-02', van1, bispo, 'tosador' from _v union all
select emp, '2026-12-02', van2, edemir, 'motorista' from _v union all
select emp, '2026-12-02', van2, angelica, 'banhista' from _v union all
select emp, '2026-12-01', van1, bispo, 'tosador' from _v;
alter table escala disable trigger trg_escala_um_por_lugar;   -- escala antiga com duas pessoas
insert into escala (empresa_id, data, van_id, prestador_id, funcao) select emp, '2026-12-01', van1, larissa, 'banhista' from _v;
alter table escala enable trigger trg_escala_um_por_lugar;

select priv.gravar_valores(id), priv.gravar_comissoes(id) from atendimento order by id;

-- ================================================================ valores
create function pg_temp.valor(i text) returns numeric language sql as
  $$ select valor from atendimento_item_valor where atendimento_item_id = ('17000000-0000-0000-0000-0000000000' || i)::uuid $$;
select is(pg_temp.valor('11'), 40.00, 'preço do pet vem primeiro');
select is(pg_temp.valor('13'), 15.00, 'depois o preço do cliente');
select is(pg_temp.valor('14'), 60.00, 'depois o preço exclusivo da raça');
select is(pg_temp.valor('12'), 50.00, 'por fim a tabela por espécie e porte');
select ok((select valor is null and valor_original is null from atendimento_item_valor
            where atendimento_item_id = '17000000-0000-0000-0000-000000000016'), 'sem preço: valor nulo, não bloqueia');
select is((select count(*)::int from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000017'), 0,
          'serviço não feito não tem valor');
select ok((select texto like '%Lia (Trimming)%' from aviso where tipo = 'sem_preco' and atendimento_id = 'a1000000-0000-0000-0000-000000000001'),
          'sem preço gera aviso para o Carlos');

-- reajuste depois não muda o gravado; gravar de novo não duplica
insert into tabela_preco (id, empresa_id, nome, vigencia_inicio) select '7a000000-0000-0000-0000-000000000002', emp, 'Reajuste', '2026-11-01' from _v;
insert into preco_servico (empresa_id, tabela_preco_id, servico_id, especie_id, porte, valor)
select emp, '7a000000-0000-0000-0000-000000000002', banho, cao, 'P', 999 from _v;
-- Carlos libera Hidratação para a Angélica depois: o "sem comissão" já gravado não muda
insert into prestador_comissao (empresa_id, prestador_id, tipo_comissao_id) select emp, angelica, t_hidra from _v;
select priv.gravar_valores(id), priv.gravar_comissoes(id) from atendimento order by id;
select is(pg_temp.valor('12'), 50.00, 'reajuste depois não muda o valor gravado');
select is((select count(*)::int from atendimento_item_valor), 10, 'gravar de novo não duplica valores');
select is((select count(*)::int from aviso where tipo = 'sem_preco'), 1, 'nem o aviso de sem preço');

-- ================================================================ comissões
create function pg_temp.com(a int) returns text language sql as $$
  select coalesce(string_agg(pe.nome || ':' || t.nome || ':' || coalesce(pr.nome, 'pendente') || ':' || c.valor, ', '
                             order by pe.nome, t.nome), '')
  from comissao c join pet pe on pe.id = c.pet_id join tipo_comissao t on t.id = c.tipo_comissao_id
  left join prestador pr on pr.id = c.prestador_id
  where c.atendimento_id = ('a1000000-0000-0000-0000-00000000000' || a)::uuid $$;

select is(pg_temp.com(1), 'Rex:G:José Bispo:10.00, Rex:Tosa da raça:José Bispo:25.00, Tom:Hidratação:José Bispo:7.00',
          'uma pessoa liberada recebe (valor próprio ou padrão); G do pet marcado; valor 0 = sem; banho e tosa higiênica sem comissão; motorista nunca');
select is(pg_temp.com(2), '', 'escala com gente mas ninguém liberado: sem comissão');
select is(pg_temp.com(3), 'Tom:Hidratação:pendente:5.00', 'sem escala: pendente com o valor padrão');
select is(pg_temp.com(4), 'Tom:Hidratação:pendente:5.00', 'duas pessoas liberadas: pendente');
select is((select count(*)::int from comissao), 5, 'gravar de novo não duplica comissões');
select is((select count(*)::int from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000051')
          + (select count(*)::int from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000005'), 0,
          'atendimento não finalizado não grava valor nem comissão');

-- ================================================================ admin corrige
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select throws_ok($$select ajustar_valor_item('17000000-0000-0000-0000-000000000012', 45, ' ')$$, '22023',
                 'Diga o motivo do ajuste', 'ajuste sem motivo é recusado');
select lives_ok($$select ajustar_valor_item('17000000-0000-0000-0000-000000000012', 45, 'Desconto combinado')$$, 'ajuste com motivo');
select ok((select valor = 45 and valor_original = 50 and ajustado and motivo = 'Desconto combinado'
             from atendimento_item_valor where atendimento_item_id = '17000000-0000-0000-0000-000000000012'),
          'ajuste guarda o original e o motivo');
select throws_ok($$select ajustar_valor_item('17000000-0000-0000-0000-000000000017', 45, 'x')$$, '22023', null,
                 'item sem valor gravado não é ajustado');
select throws_ok($$select definir_comissao((select id from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000004'),
                                           (select leo from _v), 5)$$, '22023', 'Escolha a pessoa de banho e tosa',
                 'motorista não recebe comissão');
select lives_ok($$select definir_comissao((select id from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000004'),
                                          (select larissa from _v), 5)$$, 'Carlos decide a pendente');
select is(pg_temp.com(4), 'Tom:Hidratação:Larissa:5.00', 'pendente resolvida');
select ok((select count(*) > 0 from log_alteracao where tabela = 'comissao' and operacao = 'UPDATE'
             and usuario_id = 'a0000000-0000-0000-0000-000000000001'), 'mudança registrada com o autor');

-- ================================================================ a van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is((select count(*)::int from comissao) + (select count(*)::int from atendimento_item_valor), 0,
          'van não lê valores nem comissões');
select throws_ok($$select priv.gravar_valores('a1000000-0000-0000-0000-000000000001')$$, '42501', null,
                 'van não executa a gravação de valores');
select throws_ok($$select ajustar_valor_item('17000000-0000-0000-0000-000000000012', 1, 'x')$$, '42501', null,
                 'van não ajusta valor');
select throws_ok($$select priv.gravar_comissoes('a1000000-0000-0000-0000-000000000001')$$, '42501', null,
                 'van não executa a gravação de comissões');
select throws_ok($$select definir_comissao((select id from comissao limit 1), (select bispo from _v), 1)$$, '42501', null,
                 'van não define comissão');
select throws_ok($$insert into comissao (empresa_id, atendimento_id, pet_id, tipo_comissao_id, prestador_id, valor)
                   select emp, 'a1000000-0000-0000-0000-000000000001', 'be000000-0000-0000-0000-000000000001', t_hidra, bispo, 99 from _v$$,
                 '42501', null, 'van não insere comissão direto');

select * from finish();
rollback;
