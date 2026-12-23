-- R30 · Defesa extra: funções de priv que authenticated executa são uma lista conhecida; limite de toques
begin;
set client_min_messages = warning;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);
-- datas relativas a hoje podem cair em domingo: aqui todo dia é de trabalho (dias sem trabalho no teste 179)
update empresa set dias_trabalho = '{1,2,3,4,5,6,7}';

-- Função nova em priv nasce executável por todos: revogar ou acrescentar aqui, sabendo por quê.
select is(
  (select array_agg(p.proname::text order by p.proname::text) from pg_proc p
    where p.pronamespace = 'priv'::regnamespace
      and has_function_privilege('authenticated', p.oid, 'execute')),
  array['agenda_fixa_desde', 'atendimentos_da_van', 'auditar', 'autor', 'cliente_desativado', 'clientes_da_van', 'cnpj_valido', 'comissao_definida_a_mao', 'conta_como_plano', 'cpf_valido',
        'empresa_id', 'enderecos_da_van', 'escala_nao_puxa', 'escala_um_por_lugar', 'garantir_principal', 'hoje', 'is_admin', 'marca_completar_endereco',
        'marcar_alterado', 'marcar_alterado_item', 'marcar_plano_alterado', 'marcar_plano_alterado_item',
        'paradas', 'pet_porte_da_raca', 'pets_da_van', 'preco_cliente_valida_pet', 'recorrencia_item_pet_do_cliente',
        'refazer_dias', 'sessao_valida', 'set_updated_at', 'travar_escala', 'van_da_projecao', 'van_id']::text[],
  'funções de priv que authenticated executa: só as conhecidas');

insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000002', 'van01@teste.local');
insert into auth.sessions (id, user_id) values ('e0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002');
insert into usuario (id, empresa_id, login, nome, perfil, van_id)
select 'a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VAN 01', 'Van 1', 'van',
       (select id from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1');
insert into cliente (id, empresa_id, nome, cep)
values ('c1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'A', '09010000');
insert into atendimento (id, empresa_id, data, van_id, cliente_id)
select 'a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', priv.hoje(), id,
       'c1000000-0000-0000-0000-000000000001'
from van where empresa_id = '00000000-0000-0000-0000-000000000001' and nome = 'Van 1';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","session_id":"e0000000-0000-0000-0000-000000000002"}';
select throws_ok($$select priv.preparar_tabela('public.cliente')$$, '42501', null, 'van não executa helper de migration');
select lives_ok($$select count(registrar_evento(gen_random_uuid(), 'a1000000-0000-0000-0000-000000000001', 'avisar_carlos',
                                                now(), jsonb_build_object('motivo', 'teste ' || n)))
                  from generate_series(1, 50) n$$, '50 toques no mesmo atendimento passam');
select throws_ok($$select registrar_evento(gen_random_uuid(), 'a1000000-0000-0000-0000-000000000001', 'avisar_carlos',
                                           now(), '{"motivo":"mais um"}')$$,
                 '22023', 'Muitos toques neste atendimento; fale com o Carlos', 'o 51º toque é recusado');

select * from finish();
rollback;
