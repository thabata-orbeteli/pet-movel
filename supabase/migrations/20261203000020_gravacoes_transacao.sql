-- 0020 · Gravações do planejamento numa transação só (R25)
-- Antes, o navegador gravava em vários passos (e tentava desfazer se um falhasse). Agora:
--   criar_atendimento  — avulso (ou encaixe) no fim da lista da van, com pets e serviços;
--   encaixar_pedido    — pedido "a encaixar" vira atendimento (só uma vez) ou posição fixa, e fica encaixado;
--   salvar_escala      — troca quem está num lugar da escala (motorista ou banho e tosa) do dia e van.
-- security invoker: só o admin consegue (RLS).

-- p_dados: data, van_id, cliente_id, janela_inicio, janela_fim, origem ('manual' ou 'encaixe').
-- p_itens: [{pet_id, servico_id}] (pelo menos um; pets do cliente).
create function public.criar_atendimento(p_dados jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_data    date := (p_dados ->> 'data')::date;
  v_van     uuid := (p_dados ->> 'van_id')::uuid;
  v_cliente uuid := (p_dados ->> 'cliente_id')::uuid;
  v_id      uuid;
begin
  if v_data is null then
    raise exception 'Escolha o dia' using errcode = '22023';
  end if;
  if v_cliente is null or not exists (select 1 from public.cliente where id = v_cliente) then
    raise exception 'Escolha o cliente' using errcode = '22023';
  end if;
  if v_van is null or not exists (select 1 from public.van where id = v_van and ativa) then
    raise exception 'Escolha a van' using errcode = '22023';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Escolha pelo menos um pet e um serviço' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid)
             left join public.pet p on p.id = x.pet_id and p.cliente_id = v_cliente
             where p.id is null) then
    raise exception 'O pet escolhido não é deste cliente' using errcode = '22023';
  end if;

  insert into public.atendimento (data, van_id, cliente_id, janela_inicio, janela_fim, origem, ordem)
  values (v_data, v_van, v_cliente, (p_dados ->> 'janela_inicio')::time, (p_dados ->> 'janela_fim')::time,
          coalesce((p_dados ->> 'origem')::public.origem_atendimento, 'manual'),
          coalesce((select max(ordem) from public.atendimento where data = v_data and van_id = v_van), 0) + 1)
  returning id into v_id;

  insert into public.atendimento_item (atendimento_id, pet_id, servico_id, origem)
  select distinct v_id, x.pet_id, x.servico_id, 'agendado'::public.origem_item
  from jsonb_to_recordset(p_itens) as x(pet_id uuid, servico_id uuid);
  return v_id;
end $$;

-- p_tipo: 'unica' (p_dados como criar_atendimento, sem cliente) ou 'fixo' (p_dados como criar_recorrencia).
-- Devolve o id do atendimento ou da recorrência criada.
create function public.encaixar_pedido(p_pedido uuid, p_tipo text, p_dados jsonb, p_itens jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_pedido public.pedido_encaixe;
  v_id     uuid;
begin
  select * into v_pedido from public.pedido_encaixe where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado' using errcode = 'P0002';
  end if;
  if v_pedido.situacao <> 'aberto' then
    raise exception 'Este pedido já foi encaixado ou cancelado' using errcode = '22023';
  end if;

  if p_tipo = 'unica' then
    v_id := public.criar_atendimento(
      coalesce(p_dados, '{}') || jsonb_build_object('cliente_id', v_pedido.cliente_id, 'origem', 'encaixe'), p_itens);
    update public.pedido_encaixe set situacao = 'encaixado', atendimento_id = v_id where id = p_pedido;
  elsif p_tipo = 'fixo' then
    v_id := public.criar_recorrencia(v_pedido.cliente_id, p_dados, p_itens);
    update public.pedido_encaixe set situacao = 'encaixado', recorrencia_id = v_id where id = p_pedido;
  else
    raise exception 'Escolha como encaixar: só uma vez ou fixo' using errcode = '22023';
  end if;
  return v_id;
end $$;

-- p_papel: 'motorista' ou 'banho' (banhista ou tosador). p_prestador nulo tira a pessoa do lugar.
-- Se a pessoa estava em outro lugar no dia, sai de lá. Trocar a pessoa apaga a confirmação da van.
create function public.salvar_escala(p_data date, p_van uuid, p_papel text, p_prestador uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_atual  public.escala;
  v_funcao public.funcao_prestador;
  v_pessoa public.funcao_prestador;
begin
  if p_papel not in ('motorista', 'banho') then
    raise exception 'Lugar da escala inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.van where id = p_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;

  select * into v_atual from public.escala
  where data = p_data and van_id = p_van and (funcao = 'motorista') = (p_papel = 'motorista')
  order by created_at, id limit 1
  for update;

  if v_atual.prestador_id is not distinct from p_prestador and (v_atual.id is not null or p_prestador is null) then
    return;
  end if;
  if p_prestador is null then
    delete from public.escala where id = v_atual.id;
    return;
  end if;

  select funcao into v_pessoa from public.prestador where id = p_prestador and ativo;
  if v_pessoa is null then
    raise exception 'Pessoa não encontrada' using errcode = '22023';
  end if;
  v_funcao := case when p_papel = 'motorista' then 'motorista'
                   when v_pessoa = 'motorista' then 'banhista'
                   else v_pessoa end;

  delete from public.escala where data = p_data and prestador_id = p_prestador;
  if v_atual.id is not null then
    update public.escala set prestador_id = p_prestador, funcao = v_funcao, confirmado_em = null where id = v_atual.id;
  else
    insert into public.escala (data, van_id, prestador_id, funcao) values (p_data, p_van, p_prestador, v_funcao);
  end if;
end $$;

-- Pedido encaixado sempre aponta para o que virou (atendimento ou posição fixa), e só ele aponta.
alter table public.pedido_encaixe add constraint pedido_encaixe_encaixado_tem_destino
  check ((situacao = 'encaixado') = (atendimento_id is not null or recorrencia_id is not null)) not valid;
do $$
begin
  alter table public.pedido_encaixe validate constraint pedido_encaixe_encaixado_tem_destino;
exception when check_violation then
  raise notice 'pedido_encaixe: há pedidos antigos fora da regra; a regra vale para os novos e alterados';
end $$;

revoke execute on function public.criar_atendimento(jsonb, jsonb), public.encaixar_pedido(uuid, text, jsonb, jsonb),
  public.salvar_escala(date, uuid, text, uuid) from public, anon;
grant execute on function public.criar_atendimento(jsonb, jsonb), public.encaixar_pedido(uuid, text, jsonb, jsonb),
  public.salvar_escala(date, uuid, text, uuid) to authenticated;
