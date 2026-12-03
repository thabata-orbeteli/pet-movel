-- 0034 · Comissão acompanha a correção da escala (R35)
-- Quando o Carlos troca a pessoa de banho e tosa de uma van e dia (ex.: a van avisou "Está diferente"),
-- as comissões já gravadas dos atendimentos finalizados desse dia são refeitas pela escala nova,
-- menos as que o Carlos definiu à mão. Cada troca fica no registro (auditoria) e gera aviso.

alter table public.comissao add column definida_pelo_carlos boolean not null default false;

create or replace function public.definir_comissao(p_comissao uuid, p_prestador uuid, p_valor numeric) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_valor is null or p_valor < 0 then
    raise exception 'Valor inválido' using errcode = '22023';
  end if;
  if p_prestador is null or not exists (select 1 from public.prestador
                                        where id = p_prestador and funcao <> 'motorista') then
    raise exception 'Escolha a pessoa de banho e tosa' using errcode = '22023';
  end if;
  update public.comissao set prestador_id = p_prestador, valor = round(p_valor, 2), pendente = false,
                             definida_pelo_carlos = true
  where id = p_comissao;
  if not found then
    raise exception 'Comissão não encontrada' using errcode = '22023';
  end if;
end $$;

-- gravar_comissoes passa a usar a trava da escala da van e dia (corrida com a troca de escala)
create or replace function priv.gravar_comissoes(p_atendimento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_at     public.atendimento;
  v_equipe uuid[];
  r        record;
  v_lib    uuid[];
  v_valor  numeric;
begin
  select * into v_at from public.atendimento where id = p_atendimento for update;
  if v_at.id is null or v_at.situacao <> 'finalizado' or v_at.comissoes_gravadas_em is not null then
    return;
  end if;

  -- mesma trava da escala: finalizar e corrigir a escala ao mesmo tempo não deixam comissão da pessoa antiga
  perform priv.travar_escala(v_at.van_id, v_at.data);
  select coalesce(array_agg(prestador_id), '{}') into v_equipe
  from public.escala where data = v_at.data and van_id = v_at.van_id and funcao <> 'motorista';

  for r in
    -- serviços feitos que geram comissão
    select i.id as item_id, i.pet_id, t.id as tipo_id, t.valor as padrao
    from public.atendimento_item i
    join public.tipo_comissao t on t.servico_id = i.servico_id and t.ativo and not t.marcada_pela_equipe
                               and t.empresa_id = i.empresa_id
    where i.atendimento_id = v_at.id and i.feito is distinct from false
    union all
    -- G: pet marcado pela equipe (item feito do pet com g)
    -- PROVISÓRIA (D-032): o G é o tipo ativo marcado pela equipe (o mais antigo, se houver mais de um)
    select null, g.pet_id, t.id, t.valor
    from (select distinct pet_id from public.atendimento_item
          where atendimento_id = v_at.id and g and feito is distinct from false) g
    cross join lateral (select id, valor from public.tipo_comissao
                        where empresa_id = v_at.empresa_id and ativo and marcada_pela_equipe
                        order by created_at, id limit 1) t
  loop
    continue when exists (select 1 from public.comissao
                          where atendimento_id = v_at.id and pet_id = r.pet_id and tipo_comissao_id = r.tipo_id);

    select coalesce(array_agg(pc.prestador_id), '{}') into v_lib
    from public.prestador_comissao pc
    join public.prestador p on p.id = pc.prestador_id and p.funcao <> 'motorista'
    where pc.tipo_comissao_id = r.tipo_id and pc.prestador_id = any (v_equipe);

    if cardinality(v_equipe) = 0 or cardinality(v_lib) > 1 then
      insert into public.comissao (empresa_id, atendimento_id, atendimento_item_id, pet_id, tipo_comissao_id,
                                   prestador_id, valor, pendente)
      values (v_at.empresa_id, v_at.id, r.item_id, r.pet_id, r.tipo_id, null, r.padrao, true);
    elsif cardinality(v_lib) = 1 then
      select coalesce(pc.valor, r.padrao) into v_valor
      from public.prestador_comissao pc where pc.prestador_id = v_lib[1] and pc.tipo_comissao_id = r.tipo_id;
      if v_valor > 0 then
        insert into public.comissao (empresa_id, atendimento_id, atendimento_item_id, pet_id, tipo_comissao_id,
                                     prestador_id, valor, pendente)
        values (v_at.empresa_id, v_at.id, r.item_id, r.pet_id, r.tipo_id, v_lib[1], v_valor, false);
      end if;
    end if;
  end loop;
  update public.atendimento set comissoes_gravadas_em = now() where id = v_at.id;
end $$;

-- Correção direta do Carlos na comissão também conta como "definida à mão"
create function priv.comissao_definida_a_mao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if priv.is_admin() then
    new.definida_pelo_carlos := true;
  end if;
  return new;
end $$;
create trigger trg_comissao_definida_a_mao before update of prestador_id, valor on public.comissao
  for each row execute function priv.comissao_definida_a_mao();

-- Refaz as comissões automáticas dos atendimentos finalizados de uma van e dia. Devolve quantos atendimentos.
create function priv.refazer_comissoes(p_data date, p_van uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_id  uuid;
begin
  select coalesce(array_agg(id), '{}') into v_ids from public.atendimento
  where data = p_data and van_id = p_van and situacao = 'finalizado' and comissoes_gravadas_em is not null;
  if cardinality(v_ids) = 0 then
    return 0;
  end if;
  -- PROVISÓRIA (D-049): o valor refeito é o do cadastro de hoje; comissão de tipo já desativado não é apagada
  delete from public.comissao c where c.atendimento_id = any (v_ids) and not c.definida_pelo_carlos
    and exists (select 1 from public.tipo_comissao t where t.id = c.tipo_comissao_id and t.ativo);
  update public.atendimento set comissoes_gravadas_em = null where id = any (v_ids);
  foreach v_id in array v_ids loop
    perform priv.gravar_comissoes(v_id);   -- não recria o que o Carlos definiu (mesmo pet e tipo)
  end loop;
  return cardinality(v_ids);
end $$;
revoke execute on function priv.refazer_comissoes(date, uuid) from public, anon, authenticated;

create function priv.escala_refaz_comissoes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_n int := 0;
  r   record;
begin
  -- só a pessoa de banho e tosa conta (motorista nunca tem comissão)
  if tg_op = 'UPDATE' and (new.prestador_id, new.funcao = 'motorista', new.van_id, new.data)
                          is not distinct from (old.prestador_id, old.funcao = 'motorista', old.van_id, old.data) then
    return null;   -- nada mudou (ou só banhista ↔ tosador da mesma pessoa)
  end if;
  for r in
    select distinct x.data, x.van_id, x.empresa_id from (
      select new.data, new.van_id, new.empresa_id where tg_op <> 'DELETE' and new.funcao <> 'motorista'
      union all
      select old.data, old.van_id, old.empresa_id where tg_op <> 'INSERT' and old.funcao <> 'motorista'
    ) x
  loop
    perform priv.travar_escala(r.van_id, r.data);
    v_n := priv.refazer_comissoes(r.data, r.van_id);
    if v_n > 0 and not exists (select 1 from public.aviso where tipo = 'comissoes_refeitas' and van_id = r.van_id
                                 and data = r.data and resolvido_em is null) then
      insert into public.aviso (empresa_id, tipo, van_id, data, texto)
      values (r.empresa_id, 'comissoes_refeitas', r.van_id, r.data,
              format('%s em %s: a escala mudou e as comissões de %s atendimento(s) foram refeitas (as definidas à mão ficaram).',
                     (select nome from public.van where id = r.van_id), to_char(r.data, 'DD/MM'), v_n));
    end if;
  end loop;
  return null;
end $$;
revoke execute on function priv.escala_refaz_comissoes() from public, anon, authenticated;

create trigger trg_escala_refaz_comissoes after insert or update or delete on public.escala
  for each row execute function priv.escala_refaz_comissoes();
