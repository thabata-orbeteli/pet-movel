-- 0184 · Clientes em aberto × extrato (U66, Thábata 15/12; requisitos Financeiro → Extrato do banco → Clientes em
-- aberto com Pix no extrato). O Carlos dá baixa à mão quando o cliente manda o comprovante; às vezes esquece, ou o
-- cliente não avisa, e ele recobra quem já pagou. No fim do mês ele sobe o extrato e o sistema olha os CLIENTES COM
-- VALOR EM ABERTO (quem já tem baixa nem entra) e, para cada um, procura no extrato Pix ainda sem dono que podem ser
-- dele: "pode ter pago: Pix de FULANO, R$ X em DD/MM". Ele dá baixa com o Pix (parcial vale; a mais vira crédito) ou
-- ignora. Sem nada no extrato, vida que segue: baixa à mão quando receber.
--   * provável: pagador já confirmado antes (regra), nome do Pix igual ao do cadastro (contato que paga ou cliente),
--     CPF/CNPJ do Pix confere com o da nota (cliente_nf), ou primeiro nome igual e só um cliente em aberto com ele;
--   * talvez: o primeiro nome bate com 2 ou 3 clientes em aberto;
--   * o valor sozinho nunca sugere (muitos planos têm o mesmo valor);
--   * Pix de pagador que já é de outro cliente, e Pix que parece ser de uma baixa já feita pelo comprovante (mesmo
--     valor, de 5 dias antes a 20 dias depois, de cliente com o mesmo primeiro nome), ficam fora.
-- Opcional (quando ele tiver tempo): a aba "Entradas sem cliente" mostra os Pix sem dono com sugestões, e "É esta
-- baixa" liga o Pix a uma baixa que já existia sem criar pagamento (extrato_cliente.ja_existia).
-- conciliar_extrato_clientes liga sozinho, sem dúvida, o Pix de pagador conhecido à baixa manual dele de mesmo valor.
-- Desfazer uma ligação "já existia" só tira a ligação (o pagamento continua). Só administrador.

alter table public.extrato_cliente add column ja_existia boolean not null default false;
comment on column public.extrato_cliente.ja_existia is
  'true = o Pix foi ligado a uma baixa que o Carlos já tinha feito (comprovante); desfazer não estorna o pagamento';

-- Primeiro nome (sem acento, maiúsculo, só letras, 2+ letras); pula números do MEI ("50.055.200 JESSICA …").
create function priv.primeiro_nome(p text) returns text
language sql immutable set search_path = '' as $$
  select (regexp_match(coalesce(priv.nome_comparar(p), ''), '([A-Z]{2,})'))[1]
$$;

-- Clientes com valor em aberto (saldo da fatura mais recente > 0).
create function priv.clientes_em_aberto(p_empresa uuid) returns table (cliente_id uuid, em_aberto numeric)
language sql stable set search_path = '' as $$
  select x.cliente_id, x.saldo from (
    select distinct on (f.cliente_id) f.cliente_id, priv.saldo_fatura(f.id) as saldo
    from public.fatura f where f.empresa_id = p_empresa
    order by f.cliente_id, f.mes desc) x
  where x.saldo > 0
$$;

-- Baixas manuais (Carlos, comprovante) ainda sem Pix ligado, na janela do Pix.
create function priv.baixas_sem_pix(p_empresa uuid, p_valor numeric, p_data date)
returns table (pagamento_id uuid, cliente_id uuid, data date)
language sql stable set search_path = '' as $$
  select p.id, f.cliente_id, p.data
  from public.pagamento p join public.fatura f on f.id = p.fatura_id
  where p.empresa_id = p_empresa and p.origem = 'carlos' and p.estornado_em is null and p.valor = p_valor
    and p.data between p_data - 5 and p_data + 20
    and not exists (select 1 from public.extrato_cliente ec where ec.pagamento_id = p.id)
$$;

-- Sugestões de uma entrada: {candidatos: [{cliente_id, cliente, em_aberto, nivel, motivo}], ja_baixado: [...]}
-- Lê os clientes em aberto de pg_temp._abertos (montada uma vez por extrato_clientes_mes).
create function priv.extrato_sugestoes(p_empresa uuid, p_linha uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_l        public.extrato_linha;
  v_regra    uuid;
  v_igual    uuid;
  v_nome     text;
  v_cand     jsonb := '[]'::jsonb;
  v_ja       jsonb;
  v_conhec   uuid[];
begin
  select * into v_l from public.extrato_linha where id = p_linha and empresa_id = p_empresa;
  v_regra := (select r.cliente_id from public.extrato_regra r
              where r.empresa_id = p_empresa and r.pessoa = priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome)
                and r.tipo = 'cliente' and r.cliente_id is not null);
  v_igual := priv.extrato_cliente_sugerido(p_empresa, v_l.cpf_cnpj, v_l.nome);
  v_nome  := priv.primeiro_nome(v_l.nome);

  -- prováveis pelo pagador, nome igual ou CPF/CNPJ da nota
  with fortes as (
    select a.cliente_id, a.em_aberto, 1 as ordem, 'pagador já confirmado antes' as motivo
    from pg_temp._abertos a where a.cliente_id = v_regra
    union all
    select a.cliente_id, a.em_aberto, 2, 'nome do Pix igual ao do cadastro'
    from pg_temp._abertos a where a.cliente_id = v_igual and v_igual is distinct from v_regra
    union all
    select a.cliente_id, a.em_aberto, 3, 'CPF/CNPJ da nota confere'
    from pg_temp._abertos a join public.cliente_nf n on n.cliente_id = a.cliente_id
    where n.nf_documento is not null and priv.so_digitos(v_l.cpf_cnpj) is not null
      and (n.nf_documento = priv.so_digitos(v_l.cpf_cnpj) or priv.cpf_confere(v_l.cpf_cnpj, n.nf_documento))
  ),
  f1 as (select distinct on (cliente_id) * from fortes order by cliente_id, ordem)
  select coalesce(jsonb_agg(jsonb_build_object('cliente_id', f1.cliente_id, 'cliente', c.nome, 'em_aberto', f1.em_aberto,
           'nivel', 'provavel', 'motivo', f1.motivo) order by f1.ordem, c.nome), '[]'::jsonb)
    into v_cand
  from f1 join public.cliente c on c.id = f1.cliente_id;

  -- pelo primeiro nome (contato que paga ou o próprio cliente), só entre os em aberto
  if jsonb_array_length(v_cand) = 0 and v_nome is not null then
    with por_nome as (
      select distinct a.cliente_id, a.em_aberto
      from pg_temp._abertos a join public.cliente c on c.id = a.cliente_id
      where priv.primeiro_nome(c.nome) = v_nome
         or exists (select 1 from public.contato ct where ct.cliente_id = a.cliente_id and ct.paga
                    and priv.primeiro_nome(ct.nome) = v_nome)
    ), n as (select count(*) as qt from por_nome)
    select coalesce(jsonb_agg(jsonb_build_object('cliente_id', p.cliente_id, 'cliente', c.nome, 'em_aberto', p.em_aberto,
             'nivel', case when n.qt = 1 then 'provavel' else 'talvez' end,
             'motivo', case when p.em_aberto = v_l.valor then 'primeiro nome igual e o valor é o que está em aberto'
                            else 'primeiro nome igual' end)
             order by (p.em_aberto = v_l.valor) desc, c.nome), '[]'::jsonb)
      into v_cand
    from por_nome p cross join n join public.cliente c on c.id = p.cliente_id
    where n.qt <= 3;
  end if;

  -- baixa já feita pelo comprovante que pode ser este Pix: do cliente conhecido (regra, nome igual, CPF); senão do
  -- primeiro nome; senão, se forem poucas (até 3), todas com esse valor na janela
  v_conhec := array_remove(array[v_regra, v_igual], null);
  with b as (select * from priv.baixas_sem_pix(p_empresa, v_l.valor, v_l.data_movimento)),
  escolhidas as (
    select b.* from b where cardinality(v_conhec) > 0 and b.cliente_id = any(v_conhec)
    union
    select b.* from b join public.cliente c on c.id = b.cliente_id
    where cardinality(v_conhec) = 0 and v_nome is not null
      and (priv.primeiro_nome(c.nome) = v_nome
           or exists (select 1 from public.contato ct where ct.cliente_id = b.cliente_id and ct.paga
                      and priv.primeiro_nome(ct.nome) = v_nome))
  ),
  finais as (
    select * from escolhidas
    union
    select b.* from b where not exists (select 1 from escolhidas) and cardinality(v_conhec) = 0
      and (select count(*) from b) <= 3
  )
  select coalesce(jsonb_agg(jsonb_build_object('pagamento_id', x.pagamento_id, 'cliente_id', x.cliente_id,
           'cliente', c.nome, 'data', x.data) order by x.data, c.nome), '[]'::jsonb)
    into v_ja
  from (select * from finais limit 3) x join public.cliente c on c.id = x.cliente_id;

  return jsonb_build_object('candidatos', v_cand, 'ja_baixado', v_ja);
end $$;

-- Liga o Pix a uma baixa que já existia (sem criar pagamento) e lembra o pagador.
create function public.ligar_baixa_extrato(p_linha uuid, p_pagamento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_l       public.extrato_linha;
  v_p       record;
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
  select p.id, p.valor, p.origem, p.estornado_em, f.cliente_id into v_p
  from public.pagamento p join public.fatura f on f.id = p.fatura_id
  where p.id = p_pagamento and p.empresa_id = v_empresa;
  if v_p.id is null or v_p.origem <> 'carlos' or v_p.estornado_em is not null then
    raise exception 'Baixa não encontrada' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.extrato_cliente where pagamento_id = p_pagamento) then
    raise exception 'Esta baixa já está ligada a outro Pix' using errcode = '22023';
  end if;
  if v_p.valor > v_l.valor then
    raise exception 'A baixa é maior que a entrada do banco' using errcode = '22023';
  end if;
  insert into public.extrato_cliente (empresa_id, linha_id, cliente_id, pagamento_id, valor, ja_existia)
  values (v_empresa, p_linha, v_p.cliente_id, p_pagamento, v_p.valor, true);
  if v_l.cpf_cnpj is not null or v_l.nome is not null then
    insert into public.extrato_regra (empresa_id, pessoa, tipo, cliente_id)
    values (v_empresa, priv.extrato_pessoa(v_l.cpf_cnpj, v_l.nome), 'cliente', v_p.cliente_id)
    on conflict (empresa_id, pessoa) do update set tipo = 'cliente', cliente_id = excluded.cliente_id,
      prestador_id = null, fornecedor_id = null;
  end if;
end $$;

-- Liga sozinho os Pix do mês que só podem ser de uma baixa manual (pagador conhecido pela regra, uma baixa dele com
-- esse valor na janela, um Pix dele com esse valor na janela). Devolve quantos ligou.
create function public.conciliar_extrato_clientes(p_mes date, p_conta uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_x       record;
  v_pag     uuid;
  v_n       integer := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  for v_x in
    select l.id, l.valor, l.data_movimento, l.cpf_cnpj, l.nome, r.cliente_id
    from public.extrato_linha l
    join public.extrato_regra r on r.empresa_id = l.empresa_id and r.pessoa = priv.extrato_pessoa(l.cpf_cnpj, l.nome)
                                and r.tipo = 'cliente' and r.cliente_id is not null
    where l.empresa_id = v_empresa and l.mes = v_ini and l.tipo = 'cliente'
      and (p_conta is null or l.conta_id = p_conta)
      and not exists (select 1 from public.extrato_cliente ec where ec.linha_id = l.id)
    order by l.data_movimento, l.id
  loop
    if (select count(*) from priv.baixas_sem_pix(v_empresa, v_x.valor, v_x.data_movimento) b
        where b.cliente_id = v_x.cliente_id) <> 1 then
      continue;
    end if;
    select b.pagamento_id into v_pag from priv.baixas_sem_pix(v_empresa, v_x.valor, v_x.data_movimento) b
    where b.cliente_id = v_x.cliente_id;
    -- outro Pix do mesmo pagador, com o mesmo valor, sem baixa e perto: na dúvida, o Carlos escolhe
    if exists (select 1 from public.extrato_linha o
               where o.empresa_id = v_empresa and o.id <> v_x.id and o.tipo = 'cliente' and o.valor = v_x.valor
                 and priv.extrato_pessoa(o.cpf_cnpj, o.nome) = priv.extrato_pessoa(v_x.cpf_cnpj, v_x.nome)
                 and o.data_movimento between v_x.data_movimento - 25 and v_x.data_movimento + 25
                 and not exists (select 1 from public.extrato_cliente ec where ec.linha_id = o.id)) then
      continue;
    end if;
    insert into public.extrato_cliente (empresa_id, linha_id, cliente_id, pagamento_id, valor, ja_existia)
    values (v_empresa, v_x.id, v_x.cliente_id, v_pag, v_x.valor, true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Desfazer: a ligação a uma baixa que já existia só sai; a baixa criada pelo extrato é estornada (como antes).
create or replace function public.desfazer_baixa_extrato(p_linha uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_x       record;
  v_n       integer := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  for v_x in select ec.id, ec.pagamento_id, ec.ja_existia from public.extrato_cliente ec
             where ec.linha_id = p_linha and ec.empresa_id = v_empresa loop
    if not v_x.ja_existia
       and exists (select 1 from public.pagamento p where p.id = v_x.pagamento_id and p.estornado_em is null) then
      perform public.estornar_pagamento(v_x.pagamento_id, 'Baixa pelo extrato desfeita');
    end if;
    delete from public.extrato_cliente where id = v_x.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- A tela recebe também as sugestões (só das entradas ainda sem baixa) e se a baixa já existia.
create or replace function public.extrato_clientes_mes(p_mes date, p_conta uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  create temporary table if not exists _abertos (cliente_id uuid, em_aberto numeric) on commit drop;
  truncate pg_temp._abertos;
  insert into pg_temp._abertos select * from priv.clientes_em_aberto(v_empresa);
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'linha_id', l.id,
      'sugerido', priv.extrato_cliente_sugerido(v_empresa, l.cpf_cnpj, l.nome),
      'baixas', coalesce((select jsonb_agg(jsonb_build_object('cliente_id', ec.cliente_id, 'cliente', c.nome,
                            'valor', ec.valor, 'estornado', p.estornado_em is not null, 'ja_existia', ec.ja_existia)
                            order by c.nome)
                          from public.extrato_cliente ec
                          join public.cliente c on c.id = ec.cliente_id
                          join public.pagamento p on p.id = ec.pagamento_id
                          where ec.linha_id = l.id), '[]'::jsonb),
      'sugestoes', case when exists (select 1 from public.extrato_cliente ec where ec.linha_id = l.id) then null
                        else priv.extrato_sugestoes(v_empresa, l.id) end)), '[]'::jsonb)
    from public.extrato_linha l
    where l.empresa_id = v_empresa and l.mes = v_ini and l.tipo = 'cliente'
      and (p_conta is null or l.conta_id = p_conta));
end $$;

-- Clientes em aberto com Pix possíveis no extrato (todas as contas, ou uma).
-- [{cliente_id, cliente, em_aberto, pix: [{linha_id, data, nome, valor, nivel, motivo}]}], só quem tem algum Pix;
-- sem_pix = quantos clientes em aberto não têm nenhum Pix possível.
create function public.em_aberto_com_pix(p_conta uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_lista   jsonb;
  v_abertos integer;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  create temporary table if not exists _abertos (cliente_id uuid, em_aberto numeric) on commit drop;
  truncate pg_temp._abertos;
  insert into pg_temp._abertos select * from priv.clientes_em_aberto(v_empresa);
  v_abertos := (select count(*) from pg_temp._abertos);

  with a as (
    select x.cliente_id, x.em_aberto,
           (select max(f.mes) from public.fatura f where f.cliente_id = x.cliente_id) as mes
    from pg_temp._abertos x),
  an as (
    select a.cliente_id, priv.primeiro_nome(c.nome) as pn from a join public.cliente c on c.id = a.cliente_id
    union
    select a.cliente_id, priv.primeiro_nome(ct.nome) from a join public.contato ct on ct.cliente_id = a.cliente_id and ct.paga),
  qn as (select pn, count(distinct cliente_id) as qt from an where pn is not null group by pn),
  l as (
    select l.id, l.data_movimento, l.nome, l.cpf_cnpj, l.valor, priv.primeiro_nome(l.nome) as pn,
           (select r.cliente_id from public.extrato_regra r
            where r.empresa_id = v_empresa and r.pessoa = priv.extrato_pessoa(l.cpf_cnpj, l.nome)
              and r.tipo = 'cliente' and r.cliente_id is not null) as rc,
           priv.extrato_cliente_sugerido(v_empresa, l.cpf_cnpj, l.nome) as ig
    from public.extrato_linha l
    where l.empresa_id = v_empresa and l.tipo = 'cliente' and (p_conta is null or l.conta_id = p_conta)
      and l.data_movimento >= (select min(a.mes) from a)
      and not exists (select 1 from public.extrato_cliente ec where ec.linha_id = l.id)),
  -- fora: Pix que parece ser de uma baixa já feita pelo comprovante
  lx as (
    select l.* from l
    where not exists (
      select 1 from priv.baixas_sem_pix(v_empresa, l.valor, l.data_movimento) b
      join public.cliente c on c.id = b.cliente_id
      where b.cliente_id = l.rc or b.cliente_id = l.ig
         or (l.pn is not null and (priv.primeiro_nome(c.nome) = l.pn
             or exists (select 1 from public.contato ct where ct.cliente_id = b.cliente_id and ct.paga
                        and priv.primeiro_nome(ct.nome) = l.pn))))),
  pares as (
    select a.cliente_id, lx.id as linha_id, 1 as ordem, 'provavel' as nivel, 'pagador já confirmado antes' as motivo
    from a join lx on lx.rc = a.cliente_id
    union all
    select a.cliente_id, lx.id, 2, 'provavel', 'nome do Pix igual ao do cadastro'
    from a join lx on lx.ig = a.cliente_id and lx.rc is null
    union all
    select a.cliente_id, lx.id, 3, 'provavel', 'CPF/CNPJ da nota confere'
    from a join public.cliente_nf n on n.cliente_id = a.cliente_id and n.nf_documento is not null
    join lx on lx.rc is null and (lx.ig is null or lx.ig = a.cliente_id) and priv.so_digitos(lx.cpf_cnpj) is not null
           and (n.nf_documento = priv.so_digitos(lx.cpf_cnpj) or priv.cpf_confere(lx.cpf_cnpj, n.nf_documento))
    union all
    select an.cliente_id, lx.id, 4, case when qn.qt = 1 then 'provavel' else 'talvez' end, 'primeiro nome igual'
    from an join qn on qn.pn = an.pn and qn.qt <= 3
    join lx on lx.pn = an.pn and lx.rc is null and (lx.ig is null or lx.ig = an.cliente_id)),
  p1 as (
    select distinct on (p.cliente_id, p.linha_id) p.* from pares p
    join a on a.cliente_id = p.cliente_id join lx on lx.id = p.linha_id
    where lx.data_movimento >= a.mes
    order by p.cliente_id, p.linha_id, p.ordem),
  por_cliente as (
    select p1.cliente_id,
           jsonb_agg(jsonb_build_object('linha_id', lx.id, 'data', lx.data_movimento, 'nome', lx.nome, 'valor', lx.valor,
             'nivel', p1.nivel, 'motivo', p1.motivo)
             order by (p1.nivel = 'provavel') desc, abs(lx.valor - a.em_aberto), lx.data_movimento) as pix,
           bool_or(p1.nivel = 'provavel') as tem_provavel
    from p1 join lx on lx.id = p1.linha_id join a on a.cliente_id = p1.cliente_id
    group by p1.cliente_id)
  select coalesce(jsonb_agg(jsonb_build_object('cliente_id', pc.cliente_id, 'cliente', c.nome, 'em_aberto', a.em_aberto,
           'pix', pc.pix) order by pc.tem_provavel desc, c.nome), '[]'::jsonb)
    into v_lista
  from por_cliente pc join public.cliente c on c.id = pc.cliente_id join a on a.cliente_id = pc.cliente_id;

  return jsonb_build_object('clientes', v_lista, 'sem_pix', v_abertos - jsonb_array_length(v_lista));
end $$;

revoke execute on function public.em_aberto_com_pix(uuid) from public, anon;
grant execute on function public.em_aberto_com_pix(uuid) to authenticated;

revoke execute on function priv.primeiro_nome(text), priv.clientes_em_aberto(uuid),
  priv.baixas_sem_pix(uuid, numeric, date), priv.extrato_sugestoes(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.ligar_baixa_extrato(uuid, uuid), public.conciliar_extrato_clientes(date, uuid)
  from public, anon;
grant execute on function public.ligar_baixa_extrato(uuid, uuid), public.conciliar_extrato_clientes(date, uuid)
  to authenticated;
