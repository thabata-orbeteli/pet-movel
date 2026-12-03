-- 0024 · Escala no banco (T20)
-- - no máximo 1 motorista e 1 pessoa de banho e tosa (banhista ou tosador) por van e dia;
-- - confirmar_escala(data, confere, quem_esta): a van confirma quem está nela, só a própria van e hoje.
--   O celular manda sempre a lista que viu. "Confere" grava confirmado_em se a lista ainda for a da escala;
--   se o Carlos mudou a escala enquanto a van estava sem sinal, devolve 'mudou' e não confirma.
--   "Está diferente" não muda a escala: cria um aviso para o Carlos (se a lista bater com a escala, vale como confirmação). Reenvio não cria aviso repetido.
-- A van continua sem escrever em escala direto (só lê; política de escrita é só do admin).

-- Gatilho em vez de índice único: se o banco online já tiver duplicados de antes da R25, a migration
-- não falha nem apaga nada; a regra vale para toda linha nova ou alterada.
-- A trava por van e dia também serializa confirmar_escala com salvar_escala.
create function priv.travar_escala(p_van uuid, p_data date) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('escala:' || p_van::text || ':' || p_data::text, 0))
$$;

create function priv.escala_um_por_lugar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform priv.travar_escala(new.van_id, new.data);
  if exists (select 1 from public.escala
             where data = new.data and van_id = new.van_id and id <> new.id
               and (funcao = 'motorista') = (new.funcao = 'motorista')) then
    raise exception '%', case when new.funcao = 'motorista' then 'Esta van já tem motorista neste dia'
                              else 'Esta van já tem pessoa de banho e tosa neste dia' end
      using errcode = '23505';
  end if;
  return new;
end $$;
create trigger trg_escala_um_por_lugar before insert or update of data, van_id, funcao on public.escala
  for each row execute function priv.escala_um_por_lugar();

do $$
begin
  if exists (select 1 from public.escala group by data, van_id, funcao = 'motorista' having count(*) > 1) then
    raise notice 'escala: há van e dia com duas pessoas no mesmo lugar (antigos); a regra vale para os novos e alterados';
  end if;
end $$;

create function public.confirmar_escala(p_data date, p_confere boolean, p_quem_esta uuid[] default '{}')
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
  -- nem se o Carlos já marcou como visto
  if not exists (select 1 from public.aviso
                 where empresa_id = v_empresa and tipo = 'escala_diferente' and van_id = v_van
                   and data = p_data and texto = v_texto) then
    insert into public.aviso (empresa_id, tipo, van_id, data, texto)
    values (v_empresa, 'escala_diferente', v_van, p_data, v_texto);
  end if;
  return 'aviso';
end $$;

revoke execute on function public.confirmar_escala(date, boolean, uuid[]) from public, anon;
grant execute on function public.confirmar_escala(date, boolean, uuid[]) to authenticated;

-- salvar_escala: qualquer troca de pessoa na van e dia desfaz a confirmação das duas linhas
-- (antes só a da linha trocada; "a van confirmou" vale para a escala inteira).
create or replace function public.salvar_escala(p_data date, p_van uuid, p_papel text, p_prestador uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_atual  public.escala;
  v_funcao public.funcao_prestador;
  v_pessoa public.funcao_prestador;
  v_antes  uuid;
begin
  if p_papel not in ('motorista', 'banho') then
    raise exception 'Lugar da escala inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.van where id = p_van and ativa) then
    raise exception 'Van inválida' using errcode = '22023';
  end if;
  perform priv.travar_escala(p_van, p_data);

  select * into v_atual from public.escala
  where data = p_data and van_id = p_van and (funcao = 'motorista') = (p_papel = 'motorista')
  order by created_at, id limit 1
  for update;

  if v_atual.prestador_id is not distinct from p_prestador and (v_atual.id is not null or p_prestador is null) then
    return;
  end if;
  if p_prestador is null then
    delete from public.escala where id = v_atual.id;
    update public.escala set confirmado_em = null where data = p_data and van_id = p_van;
    return;
  end if;

  select funcao into v_pessoa from public.prestador where id = p_prestador and ativo;
  if v_pessoa is null then
    raise exception 'Pessoa não encontrada' using errcode = '22023';
  end if;
  v_funcao := case when p_papel = 'motorista' then 'motorista'
                   when v_pessoa = 'motorista' then 'banhista'
                   else v_pessoa end;

  -- a pessoa sai de onde estava no dia (outra van perde a confirmação também)
  delete from public.escala where data = p_data and prestador_id = p_prestador returning van_id into v_antes;
  if v_antes is not null and v_antes <> p_van then
    update public.escala set confirmado_em = null where data = p_data and van_id = v_antes;
  end if;
  if v_atual.id is not null then
    update public.escala set prestador_id = p_prestador, funcao = v_funcao where id = v_atual.id;
  else
    insert into public.escala (data, van_id, prestador_id, funcao) values (p_data, p_van, p_prestador, v_funcao);
  end if;
  update public.escala set confirmado_em = null where data = p_data and van_id = p_van;
end $$;
