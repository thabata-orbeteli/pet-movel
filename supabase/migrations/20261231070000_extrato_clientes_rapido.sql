-- Extrato bancário de dezembro não abria (Tata 31/12: "pq nao aparece para eu editar?"): o banco cortava a consulta por
-- tempo (57014). Para cada Pix de cliente, os nomes de todos os clientes e contatos eram limpos de novo (acento, espaço,
-- primeiro nome), várias vezes. Agora são limpos uma vez por consulta, em pg_temp._nomes. As regras de sugestão não mudam.

-- Nomes já limpos dos clientes e dos contatos que pagam (montada uma vez por extrato_clientes_mes e em_aberto_com_pix).
create function priv.extrato_montar_nomes(p_empresa uuid) returns void
language plpgsql set search_path = '' as $$
begin
  create temporary table if not exists _nomes (cliente_id uuid, ativo boolean, igual text, primeiro text) on commit drop;
  truncate pg_temp._nomes;
  insert into pg_temp._nomes
  select c.id, c.ativo, priv.nome_comparar(c.nome), priv.primeiro_nome(c.nome)
  from public.cliente c where c.empresa_id = p_empresa
  union all
  select c.id, c.ativo, priv.nome_comparar(ct.nome), priv.primeiro_nome(ct.nome)
  from public.contato ct join public.cliente c on c.id = ct.cliente_id where ct.empresa_id = p_empresa and ct.paga;
end $$;
revoke execute on function priv.extrato_montar_nomes(uuid) from public, anon, authenticated;

-- Cliente do pagador: regra confirmada antes ou nome igual ao de um cliente ativo só. Lê pg_temp._nomes.
create or replace function priv.extrato_cliente_sugerido(p_empresa uuid, p_cpf text, p_nome text) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_nome text := priv.nome_comparar(p_nome);
begin
  return coalesce(
    (select r.cliente_id from public.extrato_regra r
     where r.empresa_id = p_empresa and r.pessoa = priv.extrato_pessoa(p_cpf, p_nome) and r.tipo = 'cliente'
       and r.cliente_id is not null),
    (select case when count(distinct n.cliente_id) = 1 then min(n.cliente_id::text)::uuid end
     from pg_temp._nomes n where n.ativo and n.igual = v_nome));
end $$;

-- Só muda de onde vêm os nomes.
create or replace function priv.extrato_sugestoes(p_empresa uuid, p_linha uuid) returns jsonb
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
      from pg_temp._abertos a join pg_temp._nomes n on n.cliente_id = a.cliente_id
      where n.primeiro = v_nome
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
    select b.* from b
    where cardinality(v_conhec) = 0 and v_nome is not null
      and exists (select 1 from pg_temp._nomes n where n.cliente_id = b.cliente_id and n.primeiro = v_nome)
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
  perform priv.extrato_montar_nomes(v_empresa);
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

create or replace function public.em_aberto_com_pix(p_conta uuid default null) returns jsonb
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
  perform priv.extrato_montar_nomes(v_empresa);
  v_abertos := (select count(*) from pg_temp._abertos);

  with a as (
    select x.cliente_id, x.em_aberto,
           (select max(f.mes) from public.fatura f where f.cliente_id = x.cliente_id) as mes
    from pg_temp._abertos x),
  an as (
    select distinct a.cliente_id, n.primeiro as pn from a join pg_temp._nomes n on n.cliente_id = a.cliente_id),
  qn as (select pn, count(distinct cliente_id) as qt from an where pn is not null group by pn),
  l as materialized (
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
      where b.cliente_id = l.rc or b.cliente_id = l.ig
         or (l.pn is not null
             and exists (select 1 from pg_temp._nomes n where n.cliente_id = b.cliente_id and n.primeiro = l.pn)))),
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
