-- S05 · D-115.2: liberação de G e hidratação por pessoa (seed) e aviso ao Carlos quando a pessoa da escala fez a
-- comissão sem tê-la liberada
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 178)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1') as van1, (select id from van where nome = 'Van 2') as van2,
  (select id from van where nome = 'Van 3') as van3,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho, (select id from servico where nome = 'Hidratação') as hidra,
  (select id from prestador where nome = 'Thaís') as thais, (select id from prestador where nome = 'Angélica') as angelica;

-- ================================================================ seed
select is((select array_agg(p.nome::text order by p.nome) from prestador_comissao pc join prestador p on p.id = pc.prestador_id
           join tipo_comissao t on t.id = pc.tipo_comissao_id where t.nome = 'G'),
          array['Angélica', 'José Bispo', 'Larissa', 'Tamires'], 'G liberado para Angélica, Larissa e Tamires (e o tosador)');
select is((select array_agg(p.nome::text) from prestador_comissao pc join prestador p on p.id = pc.prestador_id
           join tipo_comissao t on t.id = pc.tipo_comissao_id where t.nome = 'Hidratação'),
          array['José Bispo'], 'hidratação só para o tosador');

-- ================================================================ cenário
insert into cliente (id, empresa_id, nome, cep) select 'c1000000-0000-0000-0000-000000000001', emp, 'Cliente X', '09010000' from _v;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'c1000000-0000-0000-0000-000000000001', 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 3) n;
-- 1: Van 1 com Thaís (sem G nem hidratação); 2: Van 2 com Angélica (G liberado); 3: Van 3 sem escala
insert into atendimento (id, empresa_id, data, van_id, cliente_id, situacao, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-12-02', v, 'c1000000-0000-0000-0000-000000000001', 'finalizado', now()
from _v, (values (1, (select van1 from _v)), (2, (select van2 from _v)), (3, (select van3 from _v))) x(n, v);
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito, g)
select emp, ('a1000000-0000-0000-0000-00000000000' || a)::uuid, ('be000000-0000-0000-0000-00000000000' || a)::uuid, s, true, g
from _v, (values (1, (select banho from _v), true), (1, (select hidra from _v), false),
                 (2, (select banho from _v), true), (3, (select banho from _v), true)) x(a, s, g);
insert into escala (empresa_id, data, van_id, prestador_id, funcao)
select emp, '2026-12-02'::date, van1, thais, 'banhista'::funcao_prestador from _v union all
select emp, '2026-12-02', van2, angelica, 'banhista' from _v;

select priv.gravar_comissoes(id) from atendimento where id::text like 'a1000000-%' order by id;

select is((select count(*)::int from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 0,
          'Thaís sem G nem hidratação liberados: sem comissão');
select is((select count(*)::int from aviso where tipo = 'comissao_sem_liberacao' and atendimento_id = 'a1000000-0000-0000-0000-000000000001'),
          0, 'sem aviso ao Carlos (Thábata 19/12: quem tem a comissão já está cadastrado)');
select is((select p.nome::text from comissao c join prestador p on p.id = c.prestador_id
           where c.atendimento_id = 'a1000000-0000-0000-0000-000000000002'), 'Angélica', 'Angélica tem o G liberado: comissão dela');
select is((select count(*)::int from aviso where tipo = 'comissao_sem_liberacao'
           and atendimento_id in ('a1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000003')), 0,
          'com liberação, ou sem escala (fica pendente), não avisa');
select is((select pendente from comissao where atendimento_id = 'a1000000-0000-0000-0000-000000000003'), true, 'sem escala: pendente, como antes');

-- refazer as comissões do dia não repete o aviso aberto
select priv.refazer_comissoes('2026-12-02', (select van1 from _v));
select is((select count(*)::int from aviso where tipo = 'comissao_sem_liberacao' and atendimento_id = 'a1000000-0000-0000-0000-000000000001'), 0,
          'refazer não repete o aviso');

select * from finish();
rollback;
