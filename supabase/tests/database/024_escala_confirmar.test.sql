-- T20 · Escala no banco: um motorista e uma pessoa de banho e tosa por van e dia; confirmação pela van
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(27);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local'),
  ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local'),
  ('a0000000-0000-0000-0000-000000000003', 'van03@teste.local');
insert into auth.sessions (id, user_id)
select ('e' || substr(id::text, 2))::uuid, id from auth.users where email like '%@teste.local';
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, 'admin', 'Carlos', 'admin'::perfil, null::uuid
union all
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1')
union all
select 'a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'VAN 03', 'Van 3', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 3');

create temporary table _v as select
  (select id from van where nome = 'Van 1') as van1,
  (select id from van where nome = 'Van 2') as van2,
  (select id from prestador where nome = 'Leonardo') as leo,
  (select id from prestador where nome = 'Edemir') as edemir,
  (select id from prestador where nome = 'Angélica') as angelica,
  (select id from prestador where nome = 'Larissa') as larissa,
  (select id from prestador where nome = 'José Bispo') as bispo;
grant select on _v to authenticated;

-- ================================================================ admin monta a escala
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';

insert into escala (data, van_id, prestador_id, funcao)
select priv.hoje(), van1, leo, 'motorista'::funcao_prestador from _v union all
select priv.hoje(), van1, angelica, 'banhista' from _v;

select throws_ok(
  $$insert into escala (data, van_id, prestador_id, funcao) select priv.hoje(), van1, edemir, 'motorista' from _v$$,
  '23505', 'Esta van já tem motorista neste dia', 'segundo motorista na mesma van e dia falha, em português');
select throws_ok(
  $$insert into escala (data, van_id, prestador_id, funcao) select priv.hoje(), van1, bispo, 'tosador' from _v$$,
  '23505', null, 'banhista e tosador juntos na mesma van e dia falha');
select lives_ok(
  $$insert into escala (data, van_id, prestador_id, funcao) select priv.hoje() + 1, van1, bispo, 'tosador' from _v$$,
  'outro dia, mesma van: pode');
select lives_ok(
  $$select salvar_escala(priv.hoje(), (select van1 from _v), 'banho', (select larissa from _v))$$,
  'salvar_escala troca a pessoa de banho e tosa sem passar de uma');
select is((select count(*)::int from escala where data = priv.hoje() and van_id = (select van1 from _v)), 2,
          'Van 1 hoje continua com 2 pessoas');
insert into escala (data, van_id, prestador_id, funcao) select priv.hoje(), van2, edemir, 'motorista' from _v;

select throws_ok($$select confirmar_escala(priv.hoje(), true, '{}')$$, '42501', null,
                 'admin não confirma escala pela função da van');

-- ================================================================ a van
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select throws_ok(
  $$insert into escala (data, van_id, prestador_id, funcao) select priv.hoje(), van2, bispo, 'tosador' from _v$$,
  '42501', null, 'van não insere em escala direto');
update escala set confirmado_em = now() where van_id = (select van1 from _v);
reset role;
select ok((select bool_and(confirmado_em is null) from escala where van_id = (select van1 from _v)),
          'van não atualiza escala direto (nenhuma linha muda)');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';

select throws_ok($$select confirmar_escala(priv.hoje() + 1, true, '{}')$$, '22023',
                 'A escala só pode ser confirmada no próprio dia', 'van não confirma outro dia');

-- "Está diferente": na van estão Leonardo e Angélica; na escala, Leonardo e Larissa
select is(confirmar_escala(priv.hoje(), false, array[(select leo from _v), (select angelica from _v)]), 'aviso',
          'escala diferente devolve aviso');
select is(confirmar_escala(priv.hoje(), false, array[(select angelica from _v), (select leo from _v)]), 'aviso',
          'reenvio devolve aviso de novo');
select throws_ok($$select confirmar_escala(priv.hoje(), false, '{}')$$, '22023', 'Escolha quem está na van',
                 '"Está diferente" sem ninguém é recusado');

select throws_ok($$select confirmar_escala(priv.hoje(), false, array[(select leo from _v), (select angelica from _v), (select bispo from _v)])$$,
                 '22023', 'Na van ficam no máximo 2 pessoas', 'mais de 2 pessoas é recusado');

-- "Confere" com a lista que a van viu antes de o Carlos trocar (fila offline): não confirma
select is(confirmar_escala(priv.hoje(), true, array[(select leo from _v), (select angelica from _v)]), 'mudou',
          'confere com lista antiga devolve mudou');
select ok((select bool_and(confirmado_em is null) from escala where data = priv.hoje() and van_id = (select van1 from _v)),
          'lista antiga não confirma');
-- "Confere" com a lista atual
select is(confirmar_escala(priv.hoje(), true, array[(select larissa from _v), (select leo from _v)]), 'confirmada',
          'confere com a lista atual confirma');
create temporary table _c as select confirmado_em from escala where data = priv.hoje() and prestador_id = (select leo from _v);
select is(confirmar_escala(priv.hoje(), false, array[(select leo from _v), (select larissa from _v)]), 'confirmada',
          '"Está diferente" com a mesma lista da escala vale como confirmação');
select is((select confirmado_em from escala where data = priv.hoje() and prestador_id = (select leo from _v)),
          (select confirmado_em from _c), 'confirmar de novo não muda a hora gravada');

-- Van 3 sem ninguém na escala diz "confere": aviso (D-030)
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","session_id":"e0000000-0000-0000-0000-000000000003"}';
select is(confirmar_escala(priv.hoje(), true, '{}'), 'aviso', 'escala vazia + confere vira aviso');

-- sessão encerrada não confirma
reset role;
delete from auth.sessions where id = 'e0000000-0000-0000-0000-000000000002';
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select confirmar_escala(priv.hoje(), true, '{}')$$, '42501', null, 'sessão encerrada não confirma');

reset role;
select is(
  (select array_agg(texto order by texto) from aviso where tipo = 'escala_diferente'),
  array['Van 1 em ' || to_char(priv.hoje(), 'DD/MM') || ': na van estão Angélica e Leonardo; na escala, Larissa e Leonardo.',
        'Van 3 confirmou a escala de ' || to_char(priv.hoje(), 'DD/MM') || ', mas não há ninguém na escala.'],
  'um aviso por divergência, com quem está e quem estava na escala');
select is(
  (select array_agg(p.nome order by p.nome) from escala e join prestador p on p.id = e.prestador_id
    where e.data = priv.hoje() and e.van_id = (select van1 from _v)),
  array['Larissa', 'Leonardo']::text[], 'divergência não muda a escala');
select ok((select bool_and(confirmado_em is null) from escala
            where not (data = priv.hoje() and van_id = (select van1 from _v))),
          'Van 2 e outros dias continuam sem confirmação');
select ok(not has_function_privilege('anon', 'public.confirmar_escala(date, boolean, uuid[])', 'execute'),
          'visitante não executa confirmar_escala');

-- reenvio depois que o Carlos marcou como visto: não cria outro aviso
update aviso set resolvido_em = now(), resolvido_por = 'a0000000-0000-0000-0000-000000000001' where tipo = 'escala_diferente';
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select is(confirmar_escala(priv.hoje(), false, array[(select leo from _v), (select angelica from _v)]), 'aviso',
          'reenvio tardio ainda responde aviso');

-- Carlos troca uma pessoa: a confirmação da van inteira cai
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
select salvar_escala(priv.hoje(), (select van1 from _v), 'banho', (select angelica from _v));
reset role;
select is((select count(*)::int from aviso where tipo = 'escala_diferente'), 2, 'reenvio tardio não repete aviso resolvido');
select ok((select bool_and(confirmado_em is null) from escala where data = priv.hoje() and van_id = (select van1 from _v)),
          'trocar uma pessoa desfaz a confirmação das duas');

select * from finish();
rollback;
