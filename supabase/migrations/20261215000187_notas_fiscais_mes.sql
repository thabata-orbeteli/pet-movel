-- 0187 · U35 · Notas fiscais do mês. Requisitos: Relatórios → Notas fiscais do mês; Financeiro → Extrato do banco.
-- Competência (contadora 15/12): total = faturamento dos atendimentos finalizados no mês, pago ou não, o mesmo número
-- dos Números gerais (soma de priv.faturamento_van). Ajustes da fatura ficam fora, como no faturamento.
-- Uma nota por cliente com cliente_nf.emite_nf e serviço finalizado no mês (nome da nota ou do cliente, CPF/CNPJ só
-- dígitos e o tipo; sem_cpf quando falta) e a nota sem tomador com o restante. Só o admin; não emite nada.
-- notas_fiscais_mes(mes) → {mes, total, notas: [{cliente_id, nome, documento, tipo, sem_cpf, valor}], sem_tomador}

create function public.notas_fiscais_mes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_total   numeric;
  v_notas   jsonb;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  select coalesce(sum(valor), 0) into v_total from priv.faturamento_van(v_empresa, v_ini);

  -- mesma conta de priv.faturamento_van, por cliente marcado
  select coalesce(jsonb_agg(jsonb_build_object(
           'cliente_id', x.cliente_id, 'nome', x.nome, 'documento', x.documento,
           'tipo', case length(x.documento) when 11 then 'PF' when 14 then 'PJ' end,
           'sem_cpf', x.documento is null, 'valor', x.valor) order by x.nome, x.cliente_id), '[]'::jsonb)
    into v_notas
  from (
    select c.id as cliente_id, coalesce(nullif(btrim(n.nf_nome), ''), c.nome) as nome, n.nf_documento as documento,
           sum(v.valor) as valor
    from public.cliente_nf n
    join public.cliente c on c.id = n.cliente_id
    join public.atendimento a on a.cliente_id = c.id and a.empresa_id = v_empresa and a.situacao = 'finalizado'
                             and a.data >= v_ini and a.data < v_fim
    join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
    join public.atendimento_item_valor v on v.atendimento_item_id = i.id
    where n.empresa_id = v_empresa and n.emite_nf
    group by c.id, c.nome, n.nf_nome, n.nf_documento
  ) x;

  return jsonb_build_object('mes', v_ini, 'total', v_total, 'notas', v_notas,
    'sem_tomador', v_total - (select coalesce(sum((e ->> 'valor')::numeric), 0) from jsonb_array_elements(v_notas) e));
end $$;

revoke execute on function public.notas_fiscais_mes(date) from public, anon;
grant execute on function public.notas_fiscais_mes(date) to authenticated;
