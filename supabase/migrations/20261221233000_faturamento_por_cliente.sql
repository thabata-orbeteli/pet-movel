-- Relatórios › Por cliente › Faturamento por cliente (Tata 21/12): quanto cada cliente gastou no mês e se já pagou.
--   valor     = serviços feitos dos atendimentos finalizados no mês (a mesma conta de priv.faturamento_van, então a soma
--               bate com o Faturamento de "Números do mês"); ajuste da fatura (desconto, saldo antigo, produto) fica fora;
--   em_aberto = priv.em_aberto_fatura da fatura do mês (o mesmo do Fechamento: inclui meses anteriores não pagos);
--   situacao  = 'pago' (nada em aberto), 'parte' (pagou parte da fatura deste mês), 'aberto' ou 'sem_fatura' (a fatura
--               do mês ainda não foi gerada). Sai do saldo, não de fatura.situacao, porque no meio do mês a fatura
--               com atendimento ainda agendado nunca fica "paga";
--   a_conferir = há pagamento recebido na van que o Carlos ainda não confirmou.
-- Só leitura e só admin.

create function public.relatorio_faturamento_clientes(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_fim     date := (date_trunc('month', p_mes) + interval '1 month')::date;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;

  return (
    with serv as (
      select a.cliente_id, count(distinct a.id)::int as atendimentos, coalesce(sum(v.valor), 0) as valor,
             (count(i.id) filter (where v.valor is null))::int as sem_preco
      from public.atendimento a
      left join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
      left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
      where a.empresa_id = v_empresa and a.situacao = 'finalizado' and a.data >= v_ini and a.data < v_fim
      group by a.cliente_id
    ),
    contas as (
      select s.*, f.id as fatura_id, f.total,
             case when f.id is not null then priv.em_aberto_fatura(f.id) end as em_aberto,
             exists (select 1 from public.pagamento p join public.fatura x on x.id = p.fatura_id
                     where x.cliente_id = s.cliente_id and x.mes >= v_ini
                       and p.estornado_em is null and p.conferido_em is null) as a_conferir
      from serv s
      left join public.fatura f on f.empresa_id = v_empresa and f.cliente_id = s.cliente_id and f.mes = v_ini
    )
    select jsonb_build_object('mes', v_ini, 'clientes', coalesce(jsonb_agg(jsonb_build_object(
      'cliente_id', c.id, 'fatura_id', k.fatura_id, 'atendimentos', k.atendimentos, 'valor', k.valor,
      'sem_preco', k.sem_preco, 'em_aberto', greatest(k.em_aberto, 0), 'a_conferir', k.a_conferir,
      -- o pagamento quita o mês mais antigo primeiro: se falta menos que a fatura do mês, parte dela já foi paga
      'situacao', case when k.fatura_id is null then 'sem_fatura' when k.em_aberto <= 0 then 'pago'
                       when k.em_aberto < k.total then 'parte' else 'aberto' end,
      'cliente', jsonb_build_object(
        'nome', c.nome, 'torre', c.torre, 'apto', c.apto, 'rua', c.rua, 'numero', c.numero, 'bairro', c.bairro,
        'cidade', c.cidade, 'empresa_nome', c.empresa_nome,
        'condominio', case when d.id is not null then jsonb_build_object('nome', d.nome, 'bairro', d.bairro, 'cidade', d.cidade) end)
      ) order by k.valor desc, c.nome), '[]'::jsonb))
    from contas k
    join public.cliente c on c.id = k.cliente_id
    left join public.condominio d on d.id = c.condominio_id
  );
end $$;
revoke execute on function public.relatorio_faturamento_clientes(date) from public, anon;
grant execute on function public.relatorio_faturamento_clientes(date) to authenticated;
