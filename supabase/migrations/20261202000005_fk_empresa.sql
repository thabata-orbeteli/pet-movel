-- 0005 · Chaves estrangeiras sem cruzar empresas
-- A FK simples ignora a RLS: um admin poderia apontar para um registro de outra empresa
-- cujo id conhecesse. Aqui cada FK ganha uma irmã composta (coluna, empresa_id) que obriga
-- o pai a ser da mesma empresa. A FK simples continua (mantém o "on delete cascade").
-- Tabelas novas: usar priv.fk_empresa(filha, coluna, pai) depois de criar a tabela.
-- O teste 005_fk_empresa confere que nenhuma FK ficou sem a irmã.

create function priv.fk_empresa(filha regclass, coluna text, pai regclass) returns void
language plpgsql set search_path = '' as $$
declare
  v_pai_nome   text := (select relname from pg_class where oid = pai);
  v_filha_nome text := (select relname from pg_class where oid = filha);
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = pai and contype in ('u', 'p')
                    and conname = v_pai_nome || '_id_empresa_uq') then
    execute format('alter table %s add constraint %I unique (id, empresa_id)',
                   pai, v_pai_nome || '_id_empresa_uq');
  end if;
  execute format('alter table %s add constraint %I foreign key (%I, empresa_id) references %s (id, empresa_id)',
                 filha, left(v_filha_nome || '_' || coluna || '_empresa_fk', 63), coluna, pai);
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('usuario',             'van_id',            'van'),
    ('cliente',             'condominio_id',     'condominio'),
    ('contato',             'cliente_id',        'cliente'),
    ('raca',                'especie_id',        'especie'),
    ('tipo_comissao',       'servico_id',        'servico'),
    ('pet',                 'cliente_id',        'cliente'),
    ('pet',                 'especie_id',        'especie'),
    ('pet',                 'raca_id',           'raca'),
    ('prestador_valor',     'prestador_id',      'prestador'),
    ('prestador_comissao',  'prestador_id',      'prestador'),
    ('prestador_comissao',  'tipo_comissao_id',  'tipo_comissao'),
    ('disponibilidade',     'prestador_id',      'prestador'),
    ('preco_servico',       'tabela_preco_id',   'tabela_preco'),
    ('preco_servico',       'servico_id',        'servico'),
    ('preco_servico',       'especie_id',        'especie'),
    ('preco_raca',          'raca_id',           'raca'),
    ('preco_raca',          'servico_id',        'servico'),
    ('preco_cliente',       'cliente_id',        'cliente'),
    ('preco_cliente',       'pet_id',            'pet'),
    ('preco_cliente',       'servico_id',        'servico'),
    ('pet_comissao_padrao', 'pet_id',            'pet'),
    ('pet_comissao_padrao', 'tipo_comissao_id',  'tipo_comissao'),
    ('mes_financeiro_van',  'mes_financeiro_id', 'mes_financeiro'),
    ('mes_financeiro_van',  'van_id',            'van')
  ) v(filha, coluna, pai) loop
    perform priv.fk_empresa(('public.' || r.filha)::regclass, r.coluna, ('public.' || r.pai)::regclass);
  end loop;
end $$;
