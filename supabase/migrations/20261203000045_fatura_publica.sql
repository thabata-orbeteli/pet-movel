-- 0045 · Página da fatura (T52). A única função de public que o visitante sem login (anon) executa.
-- fatura_publica(token): com o token certo (64 caracteres hexadecimais, aleatório), devolve só o necessário
-- para a página: primeiro nome de quem paga, mês, atendimentos por data (pet, serviço, valor), saldo anterior,
-- total, pago, em aberto, e os dados públicos da empresa (nome, CNPJ, chave Pix, recebedor e cidade do Pix,
-- WhatsApp, e-mail, site). Nada de endereço, telefone do cliente, ids ou token. Token errado, curto ou com
-- outro formato → a mesma resposta {"encontrada": false}, sem diferenciar "não existe".
-- Em aberto do link = dívida acumulada até o mês − todos os pagamentos válidos do cliente (os pagamentos
-- quitam o mais antigo primeiro): um link velho zera sozinho quando aquela dívida foi paga, mesmo que o
-- pagamento tenha entrado na fatura seguinte; não zera só porque a fatura seguinte existe. 'substituida' =
-- mês da fatura seguinte já enviada e não bloqueada (a página manda usar o link novo).
-- 'em_conferencia' = bloqueada ou com serviço sem preço (a página não mostra Pix); 'a_conferir' = há
-- pagamento recebido pela van ainda não conferido (já abatido).
-- Nome: só o primeiro nome do pagador principal; sem ele, nulo (o nome do cliente migrado traz condomínio).
-- PROVISÓRIA (D-068): cidade do recebedor do Pix = "SAO PAULO" até a Thábata confirmar.

alter table public.empresa
  add column pix_nome   text check (pix_nome ~ '^[A-Z0-9 ]{1,25}$'),
  add column pix_cidade text check (pix_cidade ~ '^[A-Z0-9 ]{1,15}$');
-- recebedor do Pix sem acento (tamanho e CRC do BR Code contam bytes)
update public.empresa set
  pix_nome = coalesce(pix_nome, nullif(btrim(left(regexp_replace(
    translate(upper(nome), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'), '[^A-Z0-9 ]', ' ', 'g'), 25)), '')),
  pix_cidade = coalesce(pix_cidade, 'SAO PAULO');

create function public.fatura_publica(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_f     public.fatura;
  v_e     public.empresa;
  v_nome  text;
  v_saldo numeric;
  v_seg   date;
  v_aberto numeric;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('encontrada', false);
  end if;
  select * into v_f from public.fatura where token = p_token;
  if v_f.id is null then
    return jsonb_build_object('encontrada', false);
  end if;
  select * into v_e from public.empresa where id = v_f.empresa_id;
  -- primeiro nome do pagador principal; sem ele, a primeira palavra do nome do cliente
  v_nome := (select left(substring(btrim(c.nome) from '^[^[:space:] ]+'), 30) from public.contato c
             where c.cliente_id = v_f.cliente_id and c.principal_paga limit 1);
  v_saldo := priv.saldo_fatura(v_f.id);
  -- dívida até o mês − pagamentos válidos em faturas posteriores (os anteriores já estão em saldo_fatura)
  v_aberto := greatest(v_saldo - coalesce((select sum(p.valor) from public.pagamento p join public.fatura x on x.id = p.fatura_id
                                           where x.cliente_id = v_f.cliente_id and x.mes > v_f.mes and p.estornado_em is null), 0), 0);
  select min(x.mes) into v_seg from public.fatura x
  where x.cliente_id = v_f.cliente_id and x.mes > v_f.mes and x.enviada_em is not null and not x.bloqueada;

  return jsonb_build_object(
    'encontrada', true,
    'nome', v_nome,
    'mes', v_f.mes,
    'atendimentos', coalesce((
      select jsonb_agg(jsonb_build_object('data', d.data, 'servicos', d.servicos) order by d.data)
      from (select a.data,
                   jsonb_agg(jsonb_build_object('pet', left(p.nome, 40), 'servico', s.nome, 'valor', v.valor)
                             order by a.ordem, p.nome, s.ordem) as servicos
            from public.atendimento a
            join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
            join public.pet p on p.id = i.pet_id
            join public.servico s on s.id = i.servico_id
            left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
            where a.cliente_id = v_f.cliente_id and a.situacao = 'finalizado'
              and a.data >= v_f.mes and a.data < (v_f.mes + interval '1 month')::date
            group by a.data) d), '[]'::jsonb),
    'saldo_anterior', v_f.saldo_anterior,
    'total', v_f.total,
    'pago', v_f.saldo_anterior + v_f.total - v_saldo,
    'em_aberto', v_aberto,
    'substituida', v_seg,
    'em_conferencia', v_f.bloqueada or v_f.sem_preco > 0,
    'a_conferir', exists (select 1 from public.pagamento p join public.fatura x on x.id = p.fatura_id
                          where x.cliente_id = v_f.cliente_id and p.estornado_em is null and p.conferido_em is null),
    'empresa', jsonb_build_object(
      'nome', v_e.nome, 'razao_social', v_e.razao_social, 'cnpj', v_e.cnpj, 'chave_pix', v_e.chave_pix,
      'pix_nome', v_e.pix_nome, 'pix_cidade', v_e.pix_cidade,
      'whatsapp', v_e.whatsapp, 'email', v_e.email, 'site', v_e.site)
  );
end $$;

revoke execute on function public.fatura_publica(text) from public;
grant execute on function public.fatura_publica(text) to anon, authenticated;
