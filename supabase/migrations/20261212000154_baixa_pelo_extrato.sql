-- 0154 · Baixa do cliente pelo extrato (U38, Thábata 12/12; requisitos Financeiro → Extrato do banco)
-- Entrada de cliente no extrato (Pix ou depósito em dinheiro, tipo "cliente") diz de qual cliente é, e o sistema dá
-- baixa na fatura dele: registra o pagamento (origem carlos, data = Data Movimento, a mesma regra de
-- registrar_pagamento: a última fatura do cliente, até o saldo em aberto). Depósito em dinheiro pode ser de vários
-- clientes (valor de cada).
--   * extrato_cliente: a parte da linha de cada cliente, com o pagamento criado.
--   * extrato_regra.cliente_id: lembra o pagador (CPF/CNPJ + nome do Pix) para as próximas (só com um cliente).
--   * sugestão do cliente: a regra; senão o nome do Pix igual ao nome de um contato que paga ou de um cliente
--     (sem acento e sem maiúsculas), quando só um cliente bate.
-- Não conta de novo no valor da NF: o valor da NF continua sendo as linhas "cliente" do banco + o dinheiro das vans
-- (pagamento origem van); o pagamento criado aqui é origem carlos. Depósito do dinheiro das vans continua fora.
-- Desfazer estorna os pagamentos (ficam no histórico). Apagar o extrato do mês tira só as ligações; os pagamentos
-- ficam (D-169).
-- Só administrador; a van não lê (politica_admin, sem escrita direta).

alter table public.extrato_regra add column cliente_id uuid references public.cliente(id);
select priv.fk_empresa('public.extrato_regra'::regclass, 'cliente_id', 'public.cliente'::regclass);

create table public.extrato_cliente (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default priv.empresa_id() references public.empresa(id),
  linha_id      uuid not null,
  cliente_id    uuid not null references public.cliente(id),
  pagamento_id  uuid not null unique references public.pagamento(id),
  valor         numeric(12,2) not null check (valor > 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index extrato_cliente_linha_idx on public.extrato_cliente (linha_id);
select priv.preparar_tabela('public.extrato_cliente'::regclass);
select priv.politica_admin('public.extrato_cliente'::regclass);
select priv.fk_empresa('public.extrato_cliente'::regclass, 'cliente_id', 'public.cliente'::regclass);
select priv.fk_empresa('public.extrato_cliente'::regclass, 'pagamento_id', 'public.pagamento'::regclass);
alter table public.extrato_cliente
  add constraint extrato_cliente_linha_id_fkey foreign key (linha_id)
    references public.extrato_linha(id) on delete cascade,
  add constraint extrato_cliente_linha_id_empresa_fk foreign key (linha_id, empresa_id)
    references public.extrato_linha(id, empresa_id) on delete cascade;
revoke insert, update, delete, truncate on public.extrato_cliente from authenticated, anon;

-- sem acento por replace (byte a byte): funciona em qualquer encoding do banco
create function priv.nome_comparar(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(btrim(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(coalesce(p, ''), 'á', 'a'), 'à', 'a'), 'â', 'a'), 'ã', 'a'), 'ä', 'a'), 'é', 'e'), 'è', 'e'), 'ê', 'e'), 'ë', 'e'), 'í', 'i'), 'ì', 'i'), 'î', 'i'), 'ï', 'i'), 'ó', 'o'), 'ò', 'o'), 'ô', 'o'), 'õ', 'o'), 'ö', 'o'), 'ú', 'u'), 'ù', 'u'), 'û', 'u'), 'ü', 'u'), 'ç', 'c'), 'ñ', 'n'), 'Á', 'A'), 'À', 'A'), 'Â', 'A'), 'Ã', 'A'), 'Ä', 'A'), 'É', 'E'), 'È', 'E'), 'Ê', 'E'), 'Ë', 'E'), 'Í', 'I'), 'Ì', 'I'), 'Î', 'I'), 'Ï', 'I'), 'Ó', 'O'), 'Ò', 'O'), 'Ô', 'O'), 'Õ', 'O'), 'Ö', 'O'), 'Ú', 'U'), 'Ù', 'U'), 'Û', 'U'), 'Ü', 'U'), 'Ç', 'C'), 'Ñ', 'N')), '\s+', ' ', 'g')), '')
$$;

-- Cliente sugerido para a linha: a regra do pagador; senão o nome do Pix = nome de um contato que paga ou do
-- cliente, quando só um cliente (ativo) bate.
create function priv.extrato_cliente_sugerido(p_empresa uuid, p_cpf text, p_nome text) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    (select r.cliente_id from public.extrato_regra r
     where r.empresa_id = p_empresa and r.pessoa = priv.extrato_pessoa(p_cpf, p_nome) and r.tipo = 'cliente'
       and r.cliente_id is not null),
    (select case when count(distinct x.cliente_id) = 1 then min(x.cliente_id::text)::uuid end
     from (select ct.cliente_id from public.contato ct join public.cliente c on c.id = ct.cliente_id
           where ct.empresa_id = p_empresa and ct.paga and c.ativo
             and priv.nome_comparar(ct.nome) = priv.nome_comparar(p_nome)
           union
           select c.id from public.cliente c
           where c.empresa_id = p_empresa and c.ativo and priv.nome_comparar(c.nome) = priv.nome_comparar(p_nome)) x
     where priv.nome_comparar(p_nome) is not null))
$$;

-- Dá baixa: p_clientes = [{cliente_id, valor}]; a soma não pode passar do valor da linha. Linha que já deu baixa
-- precisa ser desfeita antes. Com um cliente só e pagador conhecido, lembra o pagador.
create function public.baixa_cliente_extrato(p_linha uuid, p_clientes jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  r         jsonb;
  v_cliente uuid;
  v_valor   numeric;
  v_soma    numeric := 0;
  v_fatura  uuid;
  v_pag     uuid;
  v_n       integer := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = v_empresa for update;
  if v_l.id is null then
    raise exception 'Linha do extrato não encontrada' using errcode = 'P0002';
  end if;
  if v_l.tipo <> 'cliente' then
    raise exception 'Só entrada de cliente dá baixa na fatura' using errcode = '22023';
  end if;
  if exists (select 1 from public.extrato_cliente where linha_id = p_linha) then
    raise exception 'Esta entrada já deu baixa: desfaça antes de mudar' using errcode = '22023';
  end if;
  if p_clientes is null or jsonb_typeof(p_clientes) <> 'array' or jsonb_array_length(p_clientes) = 0
     or jsonb_array_length(p_clientes) > 50 then
    raise exception 'Escolha o cliente' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_clientes) loop
    begin
      v_cliente := (r ->> 'cliente_id')::uuid;
      v_valor   := (r ->> 'valor')::numeric;
    exception when others then
      raise exception 'Cliente ou valor inválido' using errcode = '22023';
    end;
    if v_cliente is null or not exists (select 1 from public.cliente c where c.id = v_cliente and c.empresa_id = v_empresa) then
      raise exception 'Escolha o cliente' using errcode = '22023';
    end if;
    if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Valor inválido' using errcode = '22023';
    end if;
    v_soma := v_soma + v_valor;
    if v_soma > v_l.valor then
      raise exception 'Os valores passam da entrada do banco (R$ %)', replace(to_char(v_l.valor, 'FM999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
    -- a fatura mais recente do cliente (o saldo das anteriores passa para ela)
    select f.id into v_fatura from public.fatura f
    where f.cliente_id = v_cliente and f.empresa_id = v_empresa order by f.mes desc limit 1;
    if v_fatura is null then
      raise exception 'Cliente sem fatura: %', (select c.nome from public.cliente c where c.id = v_cliente) using errcode = '22023';
    end if;
    v_pag := public.registrar_pagamento(v_fatura, v_valor, v_l.data_movimento,
                                        'Extrato do banco ' || to_char(v_l.data_movimento, 'DD/MM/YYYY'));
    insert into public.extrato_cliente (empresa_id, linha_id, cliente_id, pagamento_id, valor)
    values (v_empresa, p_linha, v_cliente, v_pag, v_valor);
    v_n := v_n + 1;
  end loop;
  -- lembra o pagador (Pix de uma pessoa para um cliente só)
  if v_n = 1 and (v_l.cpf_cnpj is not null or v_l.nome is not null) then
    insert into public.extrato_regra (empresa_id, pessoa, tipo, cliente_id)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome), 'cliente', v_cliente)
    on conflict (empresa_id, pessoa) do update set tipo = 'cliente', cliente_id = excluded.cliente_id,
      prestador_id = null, fornecedor_id = null;
  end if;
  return v_n;
end $$;

-- Desfaz a baixa da linha: estorna os pagamentos criados (ficam no histórico) e tira as ligações.
create function public.desfazer_baixa_extrato(p_linha uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_x       record;
  v_n       integer := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  for v_x in select ec.id, ec.pagamento_id from public.extrato_cliente ec
             join public.pagamento p on p.id = ec.pagamento_id
             where ec.linha_id = p_linha and ec.empresa_id = v_empresa loop
    if exists (select 1 from public.pagamento p where p.id = v_x.pagamento_id and p.estornado_em is null) then
      perform public.estornar_pagamento(v_x.pagamento_id, 'Baixa pelo extrato desfeita');
    end if;
    delete from public.extrato_cliente where id = v_x.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Baixas e sugestão de cliente das entradas de cliente do mês (para a tela do extrato).
create function public.extrato_clientes_mes(p_mes date, p_conta uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'linha_id', l.id,
      'sugerido', priv.extrato_cliente_sugerido(v_empresa, l.cpf_cnpj, l.nome),
      'baixas', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', ec.cliente_id, 'cliente', c.nome,
                            'valor', ec.valor, 'estornado', p.estornado_em is not null) order by c.nome)
                          from public.extrato_cliente ec
                          join public.cliente c on c.id = ec.cliente_id
                          join public.pagamento p on p.id = ec.pagamento_id
                          where ec.linha_id = l.id), '[]'::jsonb))), '[]'::jsonb)
    from public.extrato_linha l
    where l.empresa_id = v_empresa and l.mes = v_ini and l.tipo = 'cliente'
      and (p_conta is null or l.conta_id = p_conta));
end $$;

revoke execute on function public.baixa_cliente_extrato(uuid, jsonb), public.desfazer_baixa_extrato(uuid),
  public.extrato_clientes_mes(date, uuid) from public, anon;
grant execute on function public.baixa_cliente_extrato(uuid, jsonb), public.desfazer_baixa_extrato(uuid),
  public.extrato_clientes_mes(date, uuid) to authenticated;
revoke execute on function priv.nome_comparar(text), priv.extrato_cliente_sugerido(uuid, text, text)
  from public, anon, authenticated;

-- fase de testes (o teste 087 cobra): a baixa pelo extrato é lançamento, como a ligação
insert into priv.modo_teste_tipo (tabela, rotulo, ordem, lancamento, no_menu, descricao) values
('extrato_cliente', 'Baixa de cliente pelo extrato', 63, true, false, $d$priv.mt_reais(t.valor)$d$);
