-- U91 · Pelagem padrão por raça e conversão dos textos antigos
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

select is((select array_agg(distinct r.nome order by r.nome) from raca r
            where r.empresa_id = '00000000-0000-0000-0000-000000000001' and r.pelagem_padrao is null),
          array['SRD (sem raça definida)', 'SRD (vira-lata)'], 'só os sem raça definida ficam sem pelagem padrão');
select is((select count(*)::int from raca where empresa_id = '00000000-0000-0000-0000-000000000001'
            and nome like 'Poodle%' and pelagem_padrao = 'Encaracolada'), 4, 'Poodle encaracolada nos quatro tamanhos');
select is((select pelagem_padrao from raca where empresa_id = '00000000-0000-0000-0000-000000000001'
            and nome = 'Schnauzer Miniatura'), 'Dura', 'Schnauzer é pelo duro');
select throws_ok($$update raca set pelagem_padrao = 'Fofa' where nome = 'Pug'$$, '23514', null, 'pelagem padrão só da lista');

select is(array(select priv.pelagem_da_lista(t) from unnest(array['Curto', ' curta ', 'Pelo curto', 'PELAGEM LONGA', 'longo.']) with ordinality x(t, i) order by i),
          array['Curta', 'Curta', 'Curta', 'Longa', 'Longa'], 'variações de curto e longo');
select is(array(select priv.pelagem_da_lista(t) from unnest(array['dupla', 'encaracolado', 'duro', 'sem pelo']) with ordinality x(t, i) order by i),
          array['Dupla', 'Encaracolada', 'Dura', 'Sem pelo'], 'outras opções da lista');
select is(priv.pelagem_da_lista('curto nas patas, longo no corpo'), null, 'texto que não casa fica para conferir');
select is(priv.pelagem_da_lista(null), null, 'sem texto, sem pelagem');

select * from finish();
rollback;
