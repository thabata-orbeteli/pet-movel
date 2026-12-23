-- U123 (pacotes aprovados pela Thábata em 23/12): quem é desativado sai da escala; avisos resolvidos fecham sozinhos.

-- ------------------------------------------------------------------ aviso que fecha sozinho
-- resolvido_em sem resolvido_por = o próprio sistema fechou (o motivo do aviso acabou); com resolvido_por = alguém marcou.
alter table public.aviso drop constraint aviso_check;
alter table public.aviso add constraint aviso_resolvido_check check (resolvido_por is null or resolvido_em is not null);

-- ------------------------------------------------------------------ desativar o prestador
-- De amanhã em diante: hoje e os dias trabalhados ficam como estão (a diária e a comissão já são da pessoa).
create function priv.prestador_desativado_sai_da_escala() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.escala
  where empresa_id = new.empresa_id and prestador_id = new.id and data > priv.hoje();
  return null;
end $$;
create trigger trg_prestador_desativado_escala after update of ativo on public.prestador
  for each row when (old.ativo and not new.ativo) execute function priv.prestador_desativado_sai_da_escala();

-- ------------------------------------------------------------------ "sem preço" fecha quando todos os serviços têm valor
create function priv.fechar_aviso_sem_preco(p_atendimento uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.atendimento_item i
             join public.atendimento_item_valor v on v.atendimento_item_id = i.id
             where i.atendimento_id = p_atendimento and i.feito is distinct from false and v.valor is null) then
    return;
  end if;
  update public.aviso set resolvido_em = now()
  where atendimento_id = p_atendimento and tipo = 'sem_preco' and resolvido_em is null;
  -- mesma regra do resolver_aviso: sem nenhum aviso aberto, o cartão da Agenda para de pedir para conferir
  if found and not exists (select 1 from public.aviso where atendimento_id = p_atendimento and resolvido_em is null) then
    update public.atendimento set conflito_conferir = false where id = p_atendimento and conflito_conferir;
  end if;
end $$;

create function priv.valor_ajustado_fecha_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.fechar_aviso_sem_preco((select atendimento_id from public.atendimento_item where id = new.atendimento_item_id));
  return null;
end $$;
create trigger trg_valor_fecha_sem_preco after update of valor on public.atendimento_item_valor
  for each row when (old.valor is null and new.valor is not null) execute function priv.valor_ajustado_fecha_aviso();

-- ------------------------------------------------------------------ "escala diferente" fecha quando a escala da van muda
-- Mudar a escala já tira a confirmação da van: se ainda não bater, a equipe responde de novo e o aviso volta.
create function priv.escala_mudou_fecha_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.aviso a set resolvido_em = now()
  where a.tipo = 'escala_diferente' and a.resolvido_em is null
    and ((tg_op <> 'DELETE' and a.van_id = new.van_id and a.data = new.data)
      or (tg_op <> 'INSERT' and a.van_id = old.van_id and a.data = old.data));
  return null;
end $$;
create trigger trg_escala_fecha_aviso after insert or delete or update of prestador_id, van_id, data on public.escala
  for each row execute function priv.escala_mudou_fecha_aviso();

-- Igual à de 20261203000024; só muda o que conta como aviso repetido.
create or replace function public.confirmar_escala(p_data date, p_confere boolean, p_quem_esta uuid[] default '{}')
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_van      uuid := priv.van_id();
  v_empresa  uuid := priv.empresa_id();
  v_escala   uuid[];
  v_quem     uuid[];
  v_texto    text;
begin
  if v_van is null then
    raise exception 'Só o celular da van confirma a escala' using errcode = '42501';
  end if;
  if p_data is distinct from priv.hoje() then
    raise exception 'A escala só pode ser confirmada no próprio dia' using errcode = '22023';
  end if;
  if p_confere is null then
    raise exception 'Diga se a escala confere' using errcode = '22023';
  end if;

  perform priv.travar_escala(v_van, p_data);
  select coalesce(array_agg(prestador_id order by prestador_id), '{}') into v_escala
  from public.escala where data = p_data and van_id = v_van and empresa_id = v_empresa;
  select coalesce(array_agg(distinct x order by x), '{}') into v_quem
  from unnest(coalesce(p_quem_esta, '{}')) x where x is not null;

  if p_confere and v_quem <> v_escala then
    return 'mudou';   -- a tela recarrega a escala e pergunta de novo
  end if;

  if not p_confere then
    if cardinality(v_quem) = 0 then
      raise exception 'Escolha quem está na van' using errcode = '22023';
    end if;
    if cardinality(v_quem) > 2 then
      raise exception 'Na van ficam no máximo 2 pessoas' using errcode = '22023';
    end if;
    if (select count(*) from public.prestador where id = any (v_quem) and empresa_id = v_empresa and ativo)
       <> cardinality(v_quem) then
      raise exception 'Pessoa não encontrada' using errcode = '22023';
    end if;
  end if;

  if p_confere or v_quem = v_escala then
    -- PROVISÓRIA (D-030): van sem ninguém na escala que diz "confere" vira aviso, não confirmação
    if cardinality(v_escala) = 0 then
      v_texto := format('%s confirmou a escala de %s, mas não há ninguém na escala.',
                        (select nome from public.van where id = v_van), to_char(p_data, 'DD/MM'));
    else
      update public.escala set confirmado_em = now()
      where data = p_data and van_id = v_van and empresa_id = v_empresa and confirmado_em is null
        and prestador_id = any (v_escala);
      return 'confirmada';
    end if;
  else
    v_texto := format('%s em %s: na van estão %s; na escala, %s.',
      (select nome from public.van where id = v_van), to_char(p_data, 'DD/MM'),
      (select string_agg(nome, ' e ' order by nome) from public.prestador where id = any (v_quem)),
      coalesce((select string_agg(nome, ' e ' order by nome) from public.prestador where id = any (v_escala)),
               'ninguém'));
  end if;

  -- reenvio (fila offline) ou toque repetido: não repete o aviso do dia com o mesmo texto,
  -- nem se o Carlos já marcou como visto; o que fechou sozinho (a escala mudou e voltou) pode aparecer de novo
  if not exists (select 1 from public.aviso
                 where empresa_id = v_empresa and tipo = 'escala_diferente' and van_id = v_van
                   and data = p_data and texto = v_texto
                   and (resolvido_em is null or resolvido_por is not null)) then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_empresa, 'escala_diferente', v_van, p_data, v_texto);
  end if;
  return 'aviso';
end $$;

-- funções internas: ninguém chama direto
revoke execute on function priv.prestador_desativado_sai_da_escala(), priv.fechar_aviso_sem_preco(uuid),
  priv.valor_ajustado_fecha_aviso(), priv.escala_mudou_fecha_aviso() from public, anon, authenticated;

-- ------------------------------------------------------------------ avisos antigos que já perderam o motivo
do $$
declare
  r record;
begin
  for r in select distinct atendimento_id from public.aviso
           where tipo = 'sem_preco' and resolvido_em is null and atendimento_id is not null loop
    perform priv.fechar_aviso_sem_preco(r.atendimento_id);
  end loop;
end $$;

-- ------------------------------------------------------------------ textos: "Cadastros" virou "Configurações › Empresa"
create or replace function public.confirmar_retirada(p_mes date, p_valor numeric default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  select array_agg(s.id) into v_ids from public.socio s where s.empresa_id = priv.empresa_id() and s.ativo;
  if v_ids is null then
    raise exception 'Cadastre o sócio em Configurações › Empresa › Sócios' using errcode = '22023';
  end if;
  if cardinality(v_ids) > 1 then
    raise exception 'Há mais de um sócio: confirme a retirada de cada um' using errcode = '22023';
  end if;
  return public.confirmar_retirada_socio(p_mes, v_ids[1], p_valor);
end $$;
create or replace function public.gerar_recibo_distribuicao(p_mes date, p_socio uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_ini     date := date_trunc('month', p_mes)::date;
  v_e       public.empresa;
  v_s       public.socio;
  v_dist    numeric;
  v_ant     public.recibo_distribuicao;
  v_rec     public.recibo_distribuicao;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if v_ini is null then
    raise exception 'Diga o mês' using errcode = '22023';
  end if;
  -- trava a empresa: dois recibos ao mesmo tempo não pegam o mesmo número
  select * into v_e from public.empresa where id = v_empresa for update;
  select * into v_s from public.socio where id = p_socio and empresa_id = v_empresa;
  if v_s.id is null then
    raise exception 'Sócio não encontrado' using errcode = '22023';
  end if;
  select r.valor - r.pro_labore into v_dist
  from public.retirada_socio_mes r
  where r.empresa_id = v_empresa and r.socio_id = p_socio and r.mes = v_ini;
  if v_dist is null then
    raise exception 'Confirme a retirada de % em %/% antes do recibo', v_s.nome,
      to_char(v_ini, 'MM'), to_char(v_ini, 'YYYY') using errcode = '22023';
  end if;
  if v_dist <= 0 then
    raise exception '% não teve distribuição de lucros em %/% (só pró-labore)', v_s.nome,
      to_char(v_ini, 'MM'), to_char(v_ini, 'YYYY') using errcode = '22023';
  end if;

  select * into v_ant from public.recibo_distribuicao
  where empresa_id = v_empresa and socio_id = p_socio and mes = v_ini
  order by numero desc limit 1;

  if v_ant.id is not null and v_ant.valor = v_dist then
    v_rec := v_ant;
    v_ant := null;
  else
    if not exists (select 1 from public.recibo_distribuicao where empresa_id = v_empresa)
       and v_e.recibo_numero_inicial is null then
      raise exception 'Digite o número do primeiro recibo em Configurações › Empresa (continua a numeração de papel)'
        using errcode = '22023';
    end if;
    insert into public.recibo_distribuicao (empresa_id, socio_id, mes, numero, valor, emitido_por)
    values (v_empresa, p_socio, v_ini,
            coalesce((select max(numero) + 1 from public.recibo_distribuicao where empresa_id = v_empresa),
                     v_e.recibo_numero_inicial),
            v_dist, auth.uid())
    returning * into v_rec;
  end if;

  return jsonb_build_object(
    'numero', v_rec.numero,
    'valor', v_rec.valor,
    'mes', v_rec.mes,
    'socio', jsonb_build_object('nome', v_s.nome, 'cpf', v_s.cpf),
    'empresa', jsonb_build_object('nome', v_e.nome, 'razao_social', v_e.razao_social, 'cnpj', v_e.cnpj,
                                  'endereco', v_e.endereco, 'cidade', v_e.cidade_recibo),
    'anterior', case when v_ant.id is null then null
                     else jsonb_build_object('numero', v_ant.numero, 'valor', v_ant.valor) end);
end $$;
