-- 20261223170000 · O aviso fecha sozinho quando o motivo acaba (os "parece erro" estão no teste 171).
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

create temp table t as select '00000000-0000-0000-0000-000000000001'::uuid as emp, (select id from van where nome = 'Van 1') as van,
                              priv.hoje() - 1 as ontem;
create function pg_temp.avisa(p_tipo text, p_data date, p_texto text, p_atend uuid default null, p_id uuid default gen_random_uuid())
returns void language sql as $$
  insert into public.aviso (id, empresa_id, tipo, van_id, data, texto, atendimento_id)
  select p_id, t.emp, p_tipo, t.van, p_data, p_texto, p_atend from pg_temp.t $$;
create function pg_temp.abertos(p_tipo text) returns int language sql as $$
  select count(*)::int from public.aviso where tipo = p_tipo and resolvido_em is null $$;

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into usuario (id, empresa_id, login, nome, perfil) select 'a0000000-0000-0000-0000-000000000001', emp, 'admin', 'Carlos', 'admin' from t;

-- caixa
insert into caixa_van (empresa_id, van_id, data, saldo_inicial, aberto_em) select emp, van, ontem, 100, now() - interval '1 day' from t;
select pg_temp.avisa('caixa_diferenca', ontem, 'não bateu') from t;
update caixa_van set fechado_em = now(), fechado_por = 'a0000000-0000-0000-0000-000000000001', saldo_calculado = 100, saldo_conferido = 100, reposicao = 0 where data = (select ontem from t);
select is(pg_temp.abertos('caixa_diferenca'), 0, 'caixa que não bateu: fechou, some');
select pg_temp.avisa('caixa_fechado', ontem, 'movimento depois de fechado') from t;
select pg_temp.avisa('caixa_seguinte_desatualizado', ontem - 1, 'saldo inicial') from t;
select pg_temp.avisa('caixa_seguinte_desatualizado', ontem, 'de outro dia') from t;
update caixa_van set fechado_em = null, fechado_por = null, reaberto_em = now(), reaberto_por = 'a0000000-0000-0000-0000-000000000001', motivo_reabertura = 'teste' where data = (select ontem from t);
select is(pg_temp.abertos('caixa_fechado'), 0, 'reabriu o caixa: some');
select is(pg_temp.abertos('caixa_seguinte_desatualizado'), 1, 'caixa seguinte: só o que fala do caixa reaberto');

-- ponto e escala
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) select 'b0000000-0000-0000-0000-000000000001', emp, 'Rui Exemplo', 'motorista', 'hora' from t;
insert into prestador (id, empresa_id, nome, funcao, forma_pagamento) select 'b0000000-0000-0000-0000-000000000002', emp, 'Rui', 'motorista', 'hora' from t;
insert into ponto (empresa_id, prestador_id, data) select emp, 'b0000000-0000-0000-0000-000000000001', ontem from t;
select pg_temp.avisa('ponto_conferir', ontem, 'Ponto de Rui Exemplo em 01/01: marcação fora de ordem') from t;
select pg_temp.avisa('ponto_conferir', ontem, 'Ponto de Rui em 01/01: marcação fora de ordem') from t;
update ponto set corrigido_em = now(), corrigido_por = 'a0000000-0000-0000-0000-000000000001', motivo_correcao = 'teste' where data = (select ontem from t);
select is(pg_temp.abertos('ponto_conferir'), 1, 'corrigiu o ponto: some só o da pessoa');
select pg_temp.avisa('ponto_fora_escala', ontem, 'Van 1 marcou o ponto de Rui Exemplo em 01/01, mas não está na escala desta van.') from t;
insert into escala (empresa_id, data, van_id, prestador_id, funcao) select emp, ontem, van, 'b0000000-0000-0000-0000-000000000001', 'motorista' from t;
select is(pg_temp.abertos('ponto_fora_escala'), 0, 'entrou na escala: some');

-- atendimento
insert into cliente (id, empresa_id, nome, completar_endereco) select 'c1000000-0000-0000-0000-000000000009', emp, 'Cliente Exemplo', true from t;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, priv.hoje(), van, 'c1000000-0000-0000-0000-000000000009', n from t, generate_series(1, 3) n;
select pg_temp.avisa('zona_azul', priv.hoje(), 'zona azul', ('a1000000-0000-0000-0000-00000000000' || n)::uuid) from generate_series(1, 3) n;
select pg_temp.avisa('sem_preco', priv.hoje(), 'sem preço', 'a1000000-0000-0000-0000-000000000002');
select pg_temp.avisa('observacao_van', priv.hoje(), 'recado', 'a1000000-0000-0000-0000-000000000002');
update atendimento set situacao = 'finalizado', hora_finalizado = now(), hora_entregue = now() where id = 'a1000000-0000-0000-0000-000000000001';
select is(pg_temp.abertos('zona_azul'), 2, 'entregou o pet: a zona azul dele some');
update atendimento set situacao = 'cancelado' where id = 'a1000000-0000-0000-0000-000000000002';
select is(pg_temp.abertos('zona_azul'), 1, 'cancelou: a zona azul some');
select is(pg_temp.abertos('sem_preco'), 0, 'cancelou: sem preço some');
select is(pg_temp.abertos('observacao_van'), 1, 'o recado da van continua até o Carlos marcar');
delete from atendimento where id = 'a1000000-0000-0000-0000-000000000003';
select is(pg_temp.abertos('zona_azul'), 0, 'excluiu o atendimento: o aviso dele sai');

-- licenciamento
update van set vencimento_licenciamento = priv.hoje() + 5 where id = (select van from t);
select pg_temp.avisa('licenciamento_semana', priv.hoje() + 5, 'vence');
update van set vencimento_licenciamento = priv.hoje() + 370 where id = (select van from t);
select is(pg_temp.abertos('licenciamento_semana'), 0, 'pôs o vencimento novo: some');

-- rotina: "não fiz" e depois "fiz"
insert into rotina_tarefa (id, empresa_id, nome, data_inicio, dias_semana) select 'd0000000-0000-0000-0000-000000000001', emp, 'Lavar a van', ontem, '{0,1,2,3,4,5,6}' from t;
insert into rotina_registro (id, empresa_id, tarefa_id, van_id, data, feito, quem, hora_celular)
select 'd1000000-0000-0000-0000-000000000001', emp, 'd0000000-0000-0000-0000-000000000001', van, ontem, false, 'b0000000-0000-0000-0000-000000000001', now() from t;
select pg_temp.avisa('rotina_nao_fiz', ontem, 'não fez', null, 'd1000000-0000-0000-0000-000000000001') from t;
insert into rotina_registro (id, empresa_id, tarefa_id, van_id, data, feito, quem, hora_celular)
select 'd1000000-0000-0000-0000-000000000002', emp, 'd0000000-0000-0000-0000-000000000001', van, ontem, true, 'b0000000-0000-0000-0000-000000000001', now() from t;
select is(pg_temp.abertos('rotina_nao_fiz'), 0, 'fez depois: some');

-- semana negativa desmarcada
insert into semana_pagamento (empresa_id, prestador_id, semana, pago_em, pago_por, congelado)
select emp, 'b0000000-0000-0000-0000-000000000001', priv.semana_de(ontem), now(), 'a0000000-0000-0000-0000-000000000001', '{}' from t;
select pg_temp.avisa('semana_negativa', priv.semana_de(ontem) + 5, 'A semana de 01/01 de Rui Exemplo fechou negativa (x)') from t;
update semana_pagamento set pago_em = null, pago_por = null, congelado = null where prestador_id = 'b0000000-0000-0000-0000-000000000001';
select is(pg_temp.abertos('semana_negativa'), 0, 'desmarcou a semana: some');

select * from finish();
rollback;
