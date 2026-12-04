-- Licenciamento e multas das vans (U10): só o administrador lê e grava multas; avisos no sino um por marco, sem
-- duplicar; multa paga tira os avisos dela do sino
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

create temporary table _v as select
  (now() at time zone 'America/Sao_Paulo')::date as hoje,
  (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001') as v1,
  (select id from van where nome = 'Van 2' and empresa_id = '00000000-0000-0000-0000-000000000001') as v2;
grant select on _v to authenticated;

update van set vencimento_licenciamento = (select hoje + 20 from _v) where id = (select v1 from _v);
update van set vencimento_licenciamento = (select hoje + 5 from _v) where id = (select v2 from _v);
update van set vencimento_licenciamento = (select hoje + 90 from _v)
where empresa_id = '00000000-0000-0000-0000-000000000001' and id not in ((select v1 from _v), (select v2 from _v));

-- administrador
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

select lives_ok($$
  insert into multa_van (id, van_id, data_hora, local, descricao, valor, vencimento, pago_em)
  select ('b0000000-0000-0000-0000-00000000000' || n)::uuid, case when n = 2 then v2 else v1 end,
         now() - interval '10 days', 'Rua A', 'Auto ' || n, 130.16, hoje + d, p
  from _v, (values (1, 3, null::date), (2, 0, null), (3, 30, null), (4, 0, (now() at time zone 'America/Sao_Paulo')::date)) x(n, d, p)
$$, 'administrador cadastra multas');

select is(gerar_avisos_vans(), 4, 'nascem 4 avisos: licenciamento 30 (Van 1), 7 (Van 2), multa a 3 dias, multa vencendo hoje');
select is(gerar_avisos_vans(), 0, 'chamar de novo não duplica');
select set_eq(
  $$select tipo || ':' || coalesce(multa_van_id::text, (select nome from van where id = aviso.van_id))
    from aviso where tipo like 'licenciamento%' or tipo like 'multa%'$$,
  $$values ('licenciamento_mes:Van 1'), ('licenciamento_semana:Van 2'),
           ('multa_semana:b0000000-0000-0000-0000-000000000001'), ('multa_vence:b0000000-0000-0000-0000-000000000002')$$,
  'um aviso por marco; a 5 dias do vencimento não nasce o de 30; multa paga e multa longe não avisam');
select ok((select texto from aviso where tipo = 'licenciamento_semana') like 'Licenciamento da Van 2 vence em % (faltam 5 dias)',
  'texto do aviso de licenciamento');
select ok((select texto from aviso where tipo = 'multa_vence') like 'Multa da Van 2 (R$ 130,16, Rua A) vence hoje',
  'texto do aviso de multa');

-- visto no sino não volta
update aviso set resolvido_em = now(), resolvido_por = auth.uid() where tipo = 'licenciamento_mes';
select is(gerar_avisos_vans(), 0, 'aviso visto não volta a nascer');

-- os marcos andam: Van 1 chega a 7 dias; multa 1 chega ao vencimento
update van set vencimento_licenciamento = (select hoje + 7 from _v) where id = (select v1 from _v);
update multa_van set vencimento = (select hoje from _v) where id = 'b0000000-0000-0000-0000-000000000001';
select is(gerar_avisos_vans(), 2, 'nascem o licenciamento de 7 dias (novo vencimento) e o de multa vencendo hoje');
select is((select count(*)::int from aviso where van_id = (select v1 from _v) and tipo like 'licenciamento%'), 2,
  'Van 1: o 30 do vencimento antigo e o 7 do novo');

-- pagar resolve os avisos abertos da multa
update multa_van set pago_em = (select hoje from _v) where id = 'b0000000-0000-0000-0000-000000000001';
select is((select count(*)::int from aviso where multa_van_id = 'b0000000-0000-0000-0000-000000000001' and resolvido_em is null), 0,
  'multa paga sai do sino');
select is(gerar_avisos_vans(), 0, 'multa paga não volta a avisar');

-- equipe da van
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select is((select count(*)::int from multa_van), 0, 'a van não lê multas');
select throws_ok($$insert into multa_van (van_id, data_hora, valor, vencimento) select v1, now(), 100, hoje from _v$$,
  '42501', null, 'a van não cadastra multa');
update multa_van set pago_em = null;
reset role;
select is((select count(*)::int from multa_van where pago_em is not null), 2, 'a van não altera multa');
set local role authenticated;
select throws_ok('select gerar_avisos_vans()', '42501', null, 'a van não gera avisos');
select is((select count(*)::int from aviso where tipo like 'multa%'), 0, 'a van não lê os avisos de multa');

reset role;
set local role anon;
select throws_ok('select gerar_avisos_vans()', '42501', null, 'visitante sem login não gera avisos');

reset role;
select * from finish();
rollback;
