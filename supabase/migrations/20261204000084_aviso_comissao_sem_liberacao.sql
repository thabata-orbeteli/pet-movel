-- 0084 · Aviso de comissão sem liberação (S05, D-115.2, Thábata 04/12)
-- "A liberação de G e de hidratação é por pessoa e o Carlos decide (ex.: Angélica sim, Larissa não; nem toda
-- banhista tem G). Avisar o Carlos quando a pessoa da escala fizer G ou hidratação sem a comissão liberada."
-- priv.gravar_comissoes igual à 0034, mais: quando há gente de banho e tosa na escala e ninguém dela tem a comissão
-- liberada, a comissão continua não sendo gerada (regra da T22) e entra um aviso "comissao_sem_liberacao" para o
-- Carlos (um por atendimento, com os tipos e os nomes da escala).

create or replace function priv.gravar_comissoes(p_atendimento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_at     public.atendimento;
  v_equipe uuid[];
  r        record;
  v_lib    uuid[];
  v_valor  numeric;
  v_sem    text[] := '{}';   -- comissões feitas sem ninguém da escala liberado (aviso ao Carlos; S05)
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
    select i.id as item_id, i.pet_id, t.id as tipo_id, t.valor as padrao, t.nome as tipo_nome
    from public.atendimento_item i
    join public.tipo_comissao t on t.servico_id = i.servico_id and t.ativo and not t.marcada_pela_equipe
                               and t.empresa_id = i.empresa_id
    where i.atendimento_id = v_at.id and i.feito is distinct from false
    union all
    -- G: pet marcado pela equipe (item feito do pet com g)
    -- PROVISÓRIA (D-032): o G é o tipo ativo marcado pela equipe (o mais antigo, se houver mais de um)
    select null, g.pet_id, t.id, t.valor, t.nome
    from (select distinct pet_id from public.atendimento_item
          where atendimento_id = v_at.id and g and feito is distinct from false) g
    cross join lateral (select id, valor, nome from public.tipo_comissao
                        where empresa_id = v_at.empresa_id and ativo and marcada_pela_equipe
                        order by created_at, id limit 1) t
  loop
    continue when exists (select 1 from public.comissao
                          where atendimento_id = v_at.id and pet_id = r.pet_id and tipo_comissao_id = r.tipo_id);

    select coalesce(array_agg(pc.prestador_id), '{}') into v_lib
    from public.prestador_comissao pc
    join public.prestador p on p.id = pc.prestador_id and p.funcao <> 'motorista'
    where pc.tipo_comissao_id = r.tipo_id and pc.prestador_id = any (v_equipe);

    if cardinality(v_equipe) > 0 and cardinality(v_lib) = 0 and not (r.tipo_nome = any (v_sem)) then
      v_sem := v_sem || r.tipo_nome;
    end if;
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
  -- D-115.2: a pessoa da escala fez G, hidratação ou outra comissão que ninguém da escala tem liberada:
  -- fica sem comissão e o Carlos é avisado (um aviso por atendimento; refazer não repete o aviso aberto)
  if cardinality(v_sem) > 0 and not exists (select 1 from public.aviso av where av.atendimento_id = v_at.id
                                             and av.tipo = 'comissao_sem_liberacao' and av.resolvido_em is null) then
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (v_at.empresa_id, 'comissao_sem_liberacao', v_at.id, v_at.van_id, v_at.data,
            'Sem comissão de ' || array_to_string(v_sem, ', ') || ': ninguém da escala tem essa comissão liberada ('
            || (select string_agg(p.nome, ', ' order by p.nome) from public.prestador p where p.id = any (v_equipe))
            || '). Libere em Prestadores › comissões e refaça, ou defina a comissão à mão.');
  end if;
  update public.atendimento set comissoes_gravadas_em = now() where id = v_at.id;
end $$;
