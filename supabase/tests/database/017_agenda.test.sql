-- T12 · Ciclo A–D, recorrência, projeção de 8 semanas, "para sempre", trocar quinzena e o que a van lê
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(40);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- ================================================================ ciclo
select is(semana_ciclo('2026-11-30'), 'D', '30/11/2026 é semana D');
select is(semana_ciclo('2026-12-05'), 'D', 'sábado 05/12/2026 continua D');
select is(semana_ciclo('2026-12-07'), 'A', '07/12/2026 volta para A');
select is(semana_ciclo('2026-03-02'), 'A', '02/03/2026 foi A');
select is(semana_ciclo('2026-11-23'), 'C', '23/11/2026 é C');
select is(semana_ciclo('2027-01-04'), 'A', 'o ciclo continua de um ano para o outro (04/01/2027 = A)');

-- ================================================================ cenário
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

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from servico where nome = 'Banho') as banho,
  (select id from especie where nome = 'Cão') as cao;

insert into condominio (id, nome, cep) values ('c0000000-0000-0000-0000-000000000001', 'Cond. A', '09010000');
insert into cliente (id, nome, condominio_id, torre, apto) values
  ('c1000000-0000-0000-0000-000000000001', 'Cliente Hoje', 'c0000000-0000-0000-0000-000000000001', '1', '11'),
  ('c1000000-0000-0000-0000-000000000002', 'Cliente Quinzenal', 'c0000000-0000-0000-0000-000000000001', '1', '12'),
  ('c1000000-0000-0000-0000-000000000003', 'Cliente Longe', 'c0000000-0000-0000-0000-000000000001', '1', '13');
insert into contato (cliente_id, nome, whatsapp, quem_e, paga, agenda, leva_busca, principal_paga, principal_agenda, principal_leva_busca)
values ('c1000000-0000-0000-0000-000000000001', 'Dona', '+5511900000001', 'dono', true, true, true, true, true, true),
       ('c1000000-0000-0000-0000-000000000001', 'Porteiro', '+5511900000002', 'portaria', false, false, true, false, false, false);
insert into pet (id, cliente_id, nome, especie_id, porte) values
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'Thor', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'Lulu', (select cao from _v), 'P'),
  ('b0000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000003', 'Rex', (select cao from _v), 'G');

-- ================================================================ recorrência e regras
insert into recorrencia (id, cliente_id, frequencia, quinzena, dia_semana, van_id, posicao, janela_inicio, janela_fim, vigencia_inicio)
values ('d0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'quinzenal', 'AC', 2,
        (select van1 from _v), 1, '09:00', '10:00', priv.hoje());
insert into recorrencia_item (recorrencia_id, pet_id, servico_id)
values ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002', (select banho from _v));

select ok(
  recorrencia_cai_em(row(null, null, null, 'quinzenal', 'AC', null, 2, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-08')
  and not recorrencia_cai_em(row(null, null, null, 'quinzenal', 'AC', null, 2, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-15')
  and recorrencia_cai_em(row(null, null, null, 'quinzenal', 'AC', null, 2, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-22'),
  'quinzenal A+C cai nas terças das semanas A e C'
);
select throws_ok(
  $$insert into recorrencia (cliente_id, frequencia, dia_semana, van_id, vigencia_inicio, janela_inicio, janela_fim)
    values ('c1000000-0000-0000-0000-000000000002', 'semanal', 3, (select van1 from _v), priv.hoje(), '09:15', '10:00')$$,
  '23514', null, 'janela só em horas cheias ou meias horas'
);
select throws_ok(
  $$insert into recorrencia (cliente_id, frequencia, dia_semana, van_id, vigencia_inicio)
    values ('c1000000-0000-0000-0000-000000000002', 'semanas', 3, (select van1 from _v), priv.hoje())$$,
  '23514', null, 'U102: "a cada N semanas" precisa de N (3 a 8); a quinzena deixou de ser obrigatória'
);
select ok(
  recorrencia_cai_em(row(null, null, null, 'mensal', null, 2, 2, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-08')
  and not recorrencia_cai_em(row(null, null, null, 'mensal', null, 2, 2, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-01'),
  'mensal "2ª terça": 08/12/2026 sim, 01/12/2026 não'
);
select ok(
  recorrencia_cai_em(row(null, null, null, 'mensal', null, -1, 6, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-26')
  and not recorrencia_cai_em(row(null, null, null, 'mensal', null, -1, 6, null, 99, null, null, '2026-01-01', null, null, null, null, null, null, null)::recorrencia, '2026-12-19'),
  'mensal "último sábado": 26/12/2026'
);

-- ================================================================ projeção
select is(projetar_agenda(priv.hoje() + 55), 4, '8 semanas de quinzenal = 4 atendimentos');
select is(projetar_agenda(priv.hoje() + 55), 0, 'projetar de novo não duplica');
select is(
  (select count(*)::int from atendimento_item ai join atendimento a on a.id = ai.atendimento_id
    where a.recorrencia_id = 'd0000000-0000-0000-0000-000000000001'),
  4, 'cada dia projetado vem com os serviços-padrão'
);
select ok(
  (select bool_and(semana_ciclo(data) in ('A', 'C') and extract(isodow from data) = 2 and not alterado_manualmente
                   and van_id = (select van1 from _v) and janela_inicio = '09:00')
     from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000001'),
  'projetados em terças A/C, na van e janela da posição, sem marca de alterado'
);

-- Reordenar (arrastar) não marca; mudar a janela marca e esse dia não é refeito
create temporary table _alterado as
  select id, data from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000001'
  order by data desc limit 1;
update atendimento set ordem = 5 where recorrencia_id = 'd0000000-0000-0000-0000-000000000001';
select ok((select not bool_or(alterado_manualmente) from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000001'),
  'reordenar a lista não marca os dias como alterados');
update atendimento set janela_inicio = '10:00', janela_fim = '11:00' where id = (select id from _alterado);
select ok((select alterado_manualmente from atendimento where id = (select id from _alterado)),
  'mudar a janela de um dia projetado marca como alterado');

-- Mover um dia para outra data e projetar de novo não cria outro no lugar
create temporary table _movido as
  select id, data from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000001'
  order by data limit 1;
update atendimento set data = data + 1 where id = (select id from _movido);
select is(projetar_agenda(priv.hoje() + 55), 0, 'dia movido para outra data não renasce na data antiga');

-- "Para sempre": a partir da 3ª semana, vai para a Van 2
create temporary table _nova as
  select alterar_recorrencia('d0000000-0000-0000-0000-000000000001', priv.hoje() + 14,
                             jsonb_build_object('van_id', (select van2 from _v))) as id;
select is((select vigencia_fim from recorrencia where id = 'd0000000-0000-0000-0000-000000000001'), priv.hoje() + 14,
  'a posição antiga termina na data');
select is(
  (select count(*)::int from atendimento where recorrencia_id = 'd0000000-0000-0000-0000-000000000001' and data >= priv.hoje() + 14 and not alterado_manualmente),
  0, 'dias não alterados da posição antiga, a partir da data, saem'
);
select ok(exists (select 1 from atendimento where id = (select id from _alterado) and van_id = (select van1 from _v)),
  'o dia que o Carlos alterou fica como ele deixou');
select ok(
  (select bool_and(van_id = (select van1 from _v)) from atendimento where recorrencia_id = (select id from _nova)
                                                    and id <> (select id from _alterado)),
  'U105: a van não vem mais da posição; dias refeitos seguem na última van do cliente (Van 1)'
);
select is(
  (select count(*)::int from atendimento where data >= priv.hoje() + 14 and data <= priv.hoje() + 55
     and cliente_id = 'c1000000-0000-0000-0000-000000000002'
     and id <> (select id from _movido)),   -- o dia que o Carlos moveu para a quarta fica onde ele deixou (cai na janela em algumas datas)
  (select count(*)::int from generate_series(priv.hoje() + 14, priv.hoje() + 55, '1 day') d
    where extract(isodow from d) = 2 and semana_ciclo(d::date) in ('A', 'C')),
  'nenhum dia duplicado nem perdido depois do "para sempre"'
);
select is((select count(*)::int from recorrencia_item where recorrencia_id = (select id from _nova)), 1,
  'a posição nova herda os serviços-padrão');

select throws_ok($$select trocar_quinzena((select id from recorrencia where frequencia = 'semanal' limit 1), priv.hoje() + 7)$$,
  '22023', null, 'trocar quinzena de quem não é quinzenal dá erro claro');

-- Trocar quinzena
create temporary table _troca as select trocar_quinzena((select id from _nova), priv.hoje() + 28) as id;
select ok(
  (select quinzena = 'BD' from recorrencia where id = (select id from _troca)),
  'trocar quinzena cria a posição B+D a partir da data'
);
select ok(
  (select bool_and(semana_ciclo(data) in ('B', 'D')) from atendimento a join recorrencia r on r.id = a.recorrencia_id
    where r.quinzena = 'BD' and a.cliente_id = 'c1000000-0000-0000-0000-000000000002'),
  'depois da troca, os dias caem em B e D'
);
select is((select count(*)::int from recorrencia where cliente_id = 'c1000000-0000-0000-0000-000000000002'), 3,
  'o histórico das posições fica guardado');

-- "Para sempre" na própria data de início corrige a posição no lugar
select is(alterar_recorrencia((select id from _troca), priv.hoje() + 28, '{"posicao": 3}'), (select id from _troca),
  'mudança na data de início da posição corrige no lugar (sem posição nova)');

-- Projeção sem usuário logado (agendamento diário) grava na empresa da recorrência
reset role;
delete from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000002' and not alterado_manualmente;
select ok(projetar_agenda(priv.hoje() + 55) > 0, 'projeção roda sem usuário logado');
select is((select count(*)::int from atendimento where empresa_id is distinct from '00000000-0000-0000-0000-000000000001'), 0,
  'e grava na empresa certa');

-- Cliente desativado: os dias futuros não alterados saem e as posições terminam
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
update cliente set ativo = false where id = 'c1000000-0000-0000-0000-000000000002';
select is((select count(*)::int from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000002'
             and data >= priv.hoje() and not alterado_manualmente), 0, 'cliente desativado: dias futuros não alterados saem');
select is((select count(*)::int from recorrencia where cliente_id = 'c1000000-0000-0000-0000-000000000002'
             and (vigencia_fim is null or vigencia_fim > greatest(vigencia_inicio, priv.hoje()))), 0, 'e as posições terminam');

-- ================================================================ o que a van lê
delete from atendimento where cliente_id = 'c1000000-0000-0000-0000-000000000002';  -- deixa só o cenário abaixo
insert into atendimento (id, data, van_id, cliente_id, ordem) values
  ('a1000000-0000-0000-0000-000000000001', priv.hoje(), (select van1 from _v), 'c1000000-0000-0000-0000-000000000001', 1),
  ('a1000000-0000-0000-0000-000000000003', priv.hoje() + 5, (select van1 from _v), 'c1000000-0000-0000-0000-000000000003', 1);
insert into atendimento_item (atendimento_id, pet_id, servico_id) values
  ('a1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', (select banho from _v)),
  ('a1000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000003', (select banho from _v));

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is((select array_agg(nome order by nome) from cliente), array['Cliente Hoje'],
  'van lê só o cliente do atendimento de hoje (não o da semana que vem nem o de outra van)');
select is((select array_agg(nome order by nome) from pet), array['Thor'], 'e só o pet desse atendimento');
select is((select count(*)::int from condominio), 1, 'e o condomínio dele');
select is((select count(*)::int from contato), 0, 'van não lê a tabela de contatos');
select is((select array_agg(nome || ':' || quem_e || ':' || principal order by principal desc) from v_contato_equipe),
  array['Dona:dono:true', 'Porteiro:portaria:false'], 'pela view, só nome e "quem é" de leva e busca, principal primeiro');
select columns_are('public', 'v_contato_equipe', array['id', 'cliente_id', 'nome', 'quem_e', 'principal'],
  'a view de contatos da equipe não tem telefone');
select is((select count(*)::int from recorrencia), 0, 'van não lê recorrências');

reset role;
select * from finish();
rollback;
