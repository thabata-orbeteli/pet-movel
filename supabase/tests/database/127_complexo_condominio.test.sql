-- U52 · Complexo de condomínios: soma no relatório de clientes; preenchimento pelo nome não sobrescreve
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000001', 'admin@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001');
insert into usuario (id, empresa_id, login, nome, perfil)
values ('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'admin', 'Carlos', 'admin');

create temporary table _v as select
  '00000000-0000-0000-0000-000000000001'::uuid as emp,
  (select id from van where nome = 'Van 1' and empresa_id = '00000000-0000-0000-0000-000000000001') as v1,
  (select id from especie where nome = 'Cão') as cao,
  (select id from servico where nome = 'Banho') as banho;

-- Domo Life e Torre Domo Sul no complexo Domo; Swiss Park sem complexo;
-- Royale Garden com complexo já digitado (não pode ser trocado); Espaco Ceramica Norte sem complexo (preenche)
insert into condominio (id, empresa_id, nome, cep, bairro, cidade, complexo)
select ('cd000000-0000-0000-0000-00000000000' || n)::uuid, emp, nome, '09010000', 'Centro', 'SAO BERNARDO DO CAMPO', cx
from _v, (values (1, 'Domo Life', 'Domo'), (2, 'Torre Domo Sul', '  '), (3, 'Swiss Park', null),
                 (4, 'Royale Garden', 'Outro'), (5, 'Espaco Ceramica Norte', null)) x(n, nome, cx);

select is((select complexo from condominio where nome = 'Torre Domo Sul'), null, 'complexo vazio vira nulo');
select is(priv.preencher_complexo_pelo_nome(), 2, 'preenche só os vazios que batem pelo nome');
select is((select jsonb_object_agg(nome, complexo) from condominio where id::text like 'cd000000%'),
          '{"Domo Life": "Domo", "Torre Domo Sul": "Domo", "Swiss Park": null, "Royale Garden": "Outro",
            "Espaco Ceramica Norte": "Espaço Cerâmica"}'::jsonb,
          'complexo já digitado não é sobrescrito; Espaço Cerâmica sem depender de acento');

-- clientes 1–3 no Domo Life, 4 no Torre Domo Sul, 5–6 no Swiss Park; todos atendidos em novembro
insert into cliente (id, empresa_id, nome, cep, condominio_id)
select ('c1000000-0000-0000-0000-00000000000' || n)::uuid, emp, 'Cliente ' || n, '09010000',
       ('cd000000-0000-0000-0000-00000000000' || case when n <= 3 then 1 when n = 4 then 2 else 3 end)::uuid
from _v, generate_series(1, 6) n;
insert into pet (id, empresa_id, cliente_id, nome, especie_id, porte)
select ('be000000-0000-0000-0000-00000000000' || n)::uuid, emp, ('c1000000-0000-0000-0000-00000000000' || n)::uuid, 'Pet ' || n, cao, 'P'
from _v, generate_series(1, 6) n;
insert into atendimento (id, empresa_id, data, van_id, cliente_id, ordem, situacao, hora_no_local, hora_finalizado)
select ('a1000000-0000-0000-0000-00000000000' || n)::uuid, emp, '2026-11-10', v1, ('c1000000-0000-0000-0000-00000000000' || n)::uuid,
       n, 'finalizado', timestamptz '2026-11-10 10:00 -03', timestamptz '2026-11-10 11:00 -03'
from _v, generate_series(1, 6) n;
insert into atendimento_item (empresa_id, atendimento_id, pet_id, servico_id, feito)
select emp, ('a1000000-0000-0000-0000-00000000000' || n)::uuid, ('be000000-0000-0000-0000-00000000000' || n)::uuid, banho, true
from _v, generate_series(1, 6) n;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","session_id":"e0000000-0000-0000-0000-000000000001"}';
create temporary table _r as select relatorio_clientes('2026-11-01') -> 'condominios' as c;

select is((select jsonb_agg((x ->> 'nome') || ':' || (x ->> 'clientes')) from _r, jsonb_array_elements(c) x),
          '["Domo:4", "Swiss Park:2"]'::jsonb, 'dois condomínios do mesmo complexo somam numa linha');
select is((select c -> 0 -> 'condominios' from _r),
          '[{"condominio_id": "cd000000-0000-0000-0000-000000000001", "nome": "Domo Life", "clientes": 3},
            {"condominio_id": "cd000000-0000-0000-0000-000000000002", "nome": "Torre Domo Sul", "clientes": 1}]'::jsonb,
          'detalhe com cada condomínio do complexo');
select is((select (c -> 1 ->> 'complexo') is null and c -> 1 ->> 'condominio_id' = 'cd000000-0000-0000-0000-000000000003'
                  and jsonb_array_length(c -> 1 -> 'condominios') = 1 from _r), true,
          'condomínio sem complexo fica sozinho, como antes');

select * from finish();
rollback;
