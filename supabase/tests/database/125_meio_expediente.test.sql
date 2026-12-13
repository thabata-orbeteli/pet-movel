-- U51 · Meio expediente e folga da empresa: dias úteis com fração, meta do dia pela metade no meio expediente,
-- folga conta 0, municipal continua contando; meio expediente só em dia da empresa
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select '00000000-0000-0000-0000-000000000001'::uuid as emp;
grant select on _v to authenticated;

-- fevereiro/27: base antes dos cadastros (o seed pode ter feriados no mês)
create temporary table _base as select priv.dias_uteis(emp, '2027-02-01', '2027-03-01') as n from _v;
grant select on _base to authenticated;

insert into feriado (empresa_id, data, nome, abrangencia, cidade, meio_expediente)
select emp, x.d::date, x.n, x.a::abrangencia, x.c, x.m from _v, (values
  ('2027-02-05', 'Véspera de evento', 'empresa', null, true),
  ('2027-02-06', 'Folga da equipe', 'empresa', null, false),
  ('2027-02-10', 'Aniversário da cidade', 'municipal', 'Santo André', false)) x(d, n, a, c, m);

select is((select priv.dias_uteis(emp, '2027-02-01', '2027-03-01') from _v), (select n - 1.5 from _base),
          'meio expediente tira 0,5 e folga tira 1; municipal não tira');
select is((select priv.fracao_util(emp, '2027-02-05') from _v), 0.5::numeric, 'meio expediente = 0,5');
select is((select priv.fracao_util(emp, '2027-02-06') from _v), 0::numeric, 'sem expediente = 0');
select is((select priv.fracao_util(emp, '2027-02-10') from _v), 1::numeric, 'municipal conta o dia');
select is((select priv.fracao_util(emp, '2027-02-07') from _v), 0::numeric, 'domingo = 0');

select throws_ok($$insert into feriado (empresa_id, data, nome, abrangencia, meio_expediente)
                   values ('00000000-0000-0000-0000-000000000001', '2027-02-12', 'X', 'nacional', true)$$,
                 '23514', null, 'meio expediente só em dia da empresa');

insert into meta_mes (empresa_id, mes, meta_digitada) select emp, '2027-02-01', 2350 from _v;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _m as select meta_mes_acompanhamento('2027-02-01', '2027-02-09') as r;

select is((select (r ->> 'dias_uteis')::numeric = (select n - 1.5 from _base) from _m), true, 'dias úteis do mês com ,5');
select is((select (x ->> 'meta')::numeric = round(2350 / (r ->> 'dias_uteis')::numeric / 2, 2) and (x ->> 'meio_expediente')::boolean
           from _m, jsonb_array_elements(r -> 'dias') x where x ->> 'data' = '2027-02-05'), true,
          'meta do dia de meio expediente = metade, marcado como meio expediente');
select is((select x ->> 'meta' from _m, jsonb_array_elements(r -> 'dias') x where x ->> 'data' = '2027-02-06'), null,
          'folga não tem meta');

select * from finish();
rollback;
