-- 0182 · U65 · Prédio sem condomínio (Thábata 15/12; requisitos: Clientes → Aviso de prédio sem condomínio)
-- Quando 3 ou mais clientes ativos têm o mesmo endereço (rua e número, ou CEP e número) e nenhum condomínio,
-- a tela Clientes mostra um aviso. A conta de quem mora junto é feita na tela (web/src/lib/predios.ts),
-- sobre os endereços que já existem. No banco ficam só:
-- - predio_ignorado: os endereços em que o Carlos tocou "Ignorar" (o aviso não volta);
-- - cadastrar_predio: liga os clientes a um condomínio que já existe ou cria um novo com o endereço deles.

create table public.predio_ignorado (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default priv.empresa_id() references public.empresa(id),
  chave       text not null check (length(chave) between 1 and 200),  -- 'rua:rua das flores|100' ou 'cep:09750730|100'
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (empresa_id, chave)
);
comment on table public.predio_ignorado is
  'U65: endereço que não é condomínio ("Ignorar" no aviso de prédio sem condomínio da tela Clientes).';

select priv.preparar_tabela('public.predio_ignorado'::regclass);
select priv.politica_admin('public.predio_ignorado'::regclass);

insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('predio_ignorado', 'Aviso de prédio ignorado', 22, false, false, $d$'Endereço ignorado: ' || t.chave$d$);

-- Liga os clientes a um condomínio. Sem p_condominio, cria um com o nome p_nome e o endereço do primeiro
-- cliente da lista que tiver CEP. O endereço próprio dos clientes sai (passa a valer o do condomínio, como
-- no cadastro do cliente). Tudo ou nada: se algum cliente já tiver condomínio, nada muda.
create function public.cadastrar_predio(p_clientes uuid[], p_condominio uuid default null, p_nome text default null)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id  uuid := p_condominio;
  v_qtd int;
begin
  if coalesce(cardinality(p_clientes), 0) = 0 then
    raise exception 'Escolha os clientes' using errcode = '22023';
  end if;

  if v_id is null then
    if length(btrim(coalesce(p_nome, ''))) = 0 then
      raise exception 'Digite o nome do condomínio' using errcode = '22023';
    end if;
    insert into public.condominio (nome, cep, rua, numero, bairro, cidade)
    select btrim(regexp_replace(p_nome, '\s+', ' ', 'g')), c.cep, c.rua, c.numero, c.bairro, c.cidade
    from public.cliente c
    where c.id = any (p_clientes) and c.cep is not null
    order by array_position(p_clientes, c.id)
    limit 1
    returning id into v_id;
    if v_id is null then
      raise exception 'Nenhum desses clientes tem CEP: complete o CEP de um deles antes' using errcode = '22023';
    end if;
  end if;

  update public.cliente set
    condominio_id = v_id, cep = null, rua = null, numero = null, bairro = null, cidade = null, empresa_nome = null
  where id = any (p_clientes) and condominio_id is null;
  get diagnostics v_qtd = row_count;
  if v_qtd <> (select count(distinct x) from unnest(p_clientes) x) then
    raise exception 'Algum desses clientes já tem condomínio ou não foi encontrado. Recarregue a tela.' using errcode = '22023';
  end if;
  return v_id;
end $$;

revoke execute on function public.cadastrar_predio(uuid[], uuid, text) from public, anon;
grant execute on function public.cadastrar_predio(uuid[], uuid, text) to authenticated;
