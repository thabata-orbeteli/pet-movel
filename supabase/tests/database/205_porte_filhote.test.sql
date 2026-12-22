-- U95 · Filhote muda de porte com a idade
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

-- regra por idade
select is(priv.porte_pela_idade('P', '2026-11-01', '2026-12-22')::text, 'P', 'raça P: sempre P');
select is(priv.porte_pela_idade('M', '2026-09-01', '2026-12-22')::text, 'P', 'raça M com 3 meses: P');
select is(priv.porte_pela_idade('M', '2026-08-22', '2026-12-22')::text, 'M', 'raça M com 4 meses: M');
select is(array[priv.porte_pela_idade('G', '2026-10-01', '2026-12-22'), priv.porte_pela_idade('G', '2026-09-22', '2026-12-22'),
                priv.porte_pela_idade('G', '2026-06-22', '2026-12-22')]::text[], array['P', 'M', 'G'], 'raça G: P até 3, M até 6, G');
select is(array[priv.porte_pela_idade('GG', '2026-09-23', '2026-12-22'), priv.porte_pela_idade('GG', '2026-07-22', '2026-12-22'),
                priv.porte_pela_idade('GG', '2026-03-23', '2026-12-22'), priv.porte_pela_idade('GG', '2026-03-22', '2026-12-22')]::text[],
          array['P', 'G', 'G', 'GG'], 'raça GG: P até 3, M de 3 a 5, G de 5 a 9, GG depois');
select is(priv.porte_pela_idade(null, '2026-10-01', '2026-12-22'), null, 'SRD (sem porte na raça): nada');

-- cenário: um filhote de raça G, outro travado à mão, um adulto e um SRD
insert into condominio (id, empresa_id, nome, cep, rua, numero, bairro, cidade)
values ('c0000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000001', 'Cond. F', '09750000', 'Rua F', '1', 'Centro', 'Cidade');
insert into cliente (id, empresa_id, nome, condominio_id, torre, apto)
values ('c1000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000001', 'Cliente Filhote', 'c0000000-0000-0000-0000-0000000000f1', '1', '11');
insert into pet (id, empresa_id, cliente_id, nome, especie_id, raca_id, porte, nascimento)
select x.id::uuid, r.empresa_id, 'c1000000-0000-0000-0000-0000000000f1', x.nome, r.especie_id, r.id, x.porte::porte, x.nasc::date
  from raca r,
       (values ('b0000000-0000-0000-0000-0000000000f1', 'Thor', 'P', '2026-09-01'),
               ('b0000000-0000-0000-0000-0000000000f2', 'Bob',  'P', '2026-09-01'),
               ('b0000000-0000-0000-0000-0000000000f3', 'Rex',  'M', '2024-01-01')) x(id, nome, porte, nasc)
 where r.empresa_id = '00000000-0000-0000-0000-000000000001' and r.nome = 'Labrador Retriever';
select ok(exists (select 1 from pet where id = 'b0000000-0000-0000-0000-0000000000f1' and not porte_manual), 'pet novo começa sem trava');

update pet set porte = 'G' where id = 'b0000000-0000-0000-0000-0000000000f2';
select ok((select porte_manual from pet where id = 'b0000000-0000-0000-0000-0000000000f2'), 'porte mudado à mão trava o pet');

select is(priv.rodar_porte_filhotes('2026-12-22'), 1, 'rotina muda só o filhote (adulto e travado ficam)');
select is((select array_agg(porte::text order by nome) from pet where cliente_id = 'c1000000-0000-0000-0000-0000000000f1'),
          array['G', 'M', 'M'], 'Bob segue G (trava), Rex adulto segue M, Thor passou para M');
select is((select count(*)::int from aviso where tipo = 'porte_filhote' and texto like 'Thor (Cliente Filhote) passou para M%'), 1, 'aviso para o Carlos');
select ok(not (select porte_manual from pet where id = 'b0000000-0000-0000-0000-0000000000f1'), 'mudança da rotina não trava o pet');

select * from finish();
rollback;
