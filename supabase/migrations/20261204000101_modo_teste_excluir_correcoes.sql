-- 0101 · Fase de testes (U15): correções da exclusão (revisão da 0099)
-- 1. Excluir um ajuste de fatura recalcula a fatura (fatura.ajustes = soma dos que ficam, total, situação) e o
--    saldo anterior dos meses seguintes.
-- 2. Excluir uma fatura refaz o saldo anterior dos meses seguintes do cliente e a situação das faturas dele.
-- 3. Excluir um vale do caixa parte do movimento de caixa (que leva o vale): o movimento não fica órfão (depois de
--    encerrada a fase de testes, movimento_vale_fixo impediria apagá-lo). A prévia mostra o mesmo.

create or replace function priv.mt_apagar(p_emp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform set_config('pet.modo_teste_excluindo', 'on', true);
  drop table if exists pg_temp.mt_escala;
  create temporary table mt_escala on commit drop as
    select distinct e.data, e.van_id from public.escala e
    join pg_temp.mt_alvo m on m.tabela = 'escala' and m.id = e.id
    where e.funcao <> 'motorista';
  -- faturas que perdem ajustes e faturas apagadas (cliente e mês, para refazer depois)
  drop table if exists pg_temp.mt_fatura;
  create temporary table mt_fatura on commit drop as
    select distinct f.id, f.cliente_id, f.mes from public.fatura f
    where f.empresa_id = p_emp
      and (f.id in (select m.id from pg_temp.mt_alvo m where m.tabela = 'fatura')
           or f.id in (select aj.fatura_id from public.fatura_ajuste aj
                       join pg_temp.mt_alvo m on m.tabela = 'fatura_ajuste' and m.id = aj.id));

  for r in select distinct m.nivel, m.tabela from pg_temp.mt_alvo m order by m.nivel desc, m.tabela loop
    execute format('delete from public.%I t where t.empresa_id = $1
                    and t.id in (select x.id from pg_temp.mt_alvo x where x.tabela = %L and x.nivel = %s)',
                   r.tabela, r.tabela, r.nivel) using p_emp;
  end loop;

  for r in select s.data, s.van_id from pg_temp.mt_escala s
           where exists (select 1 from public.van v where v.id = s.van_id) loop
    perform priv.travar_escala(r.van_id, r.data);
    perform priv.refazer_comissoes(r.data, r.van_id);
  end loop;

  -- faturas: ajustes que sobraram, total, saldos dos meses seguintes e situação (como ajustar_fatura e o gatilho
  -- pagamento_refaz_saldos); só para cliente que continua existindo
  if exists (select 1 from pg_temp.mt_fatura) then
    perform pg_advisory_xact_lock(hashtextextended('faturas:' || p_emp::text, 0));
  end if;
  for r in select x.id, x.cliente_id, x.mes from pg_temp.mt_fatura x
           where exists (select 1 from public.fatura f where f.id = x.id) loop
    update public.fatura f set ajustes = coalesce((select sum(aj.valor) from public.fatura_ajuste aj where aj.fatura_id = f.id), 0)
    where f.id = r.id;
    perform priv.recalcular_fatura(p_emp, r.cliente_id, r.mes);
  end loop;
  for r in select distinct x.cliente_id, min(x.mes) as mes from pg_temp.mt_fatura x
           where exists (select 1 from public.cliente c where c.id = x.cliente_id)
           group by x.cliente_id loop
    perform priv.refazer_saldos(r.cliente_id, (r.mes + interval '1 month')::date);
    update public.fatura f set situacao = priv.calcular_situacao(f)
    where f.cliente_id = r.cliente_id and f.situacao is distinct from priv.calcular_situacao(f);
  end loop;
  perform set_config('pet.modo_teste_excluindo', 'off', true);
end $$;

create or replace function priv.mt_partida(p_emp uuid, p_tabela text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ok  boolean;
  v_mov uuid;
begin
  if not exists (select 1 from priv.modo_teste_tipo t where t.tabela = p_tabela) then
    raise exception 'Esse tipo de registro não se exclui' using errcode = '22023';
  end if;
  execute format('select exists (select 1 from public.%I t where t.id = $1 and t.empresa_id = $2)', p_tabela)
    into v_ok using p_id, p_emp;
  if not v_ok then
    raise exception 'Registro não encontrado' using errcode = 'P0002';
  end if;
  -- vale do caixa: parte do movimento de caixa, que leva o vale junto (o movimento não fica órfão)
  if p_tabela = 'vale' then
    select v.movimento_caixa_id into v_mov from public.vale v where v.id = p_id and v.empresa_id = p_emp;
    if v_mov is not null then
      p_tabela := 'movimento_caixa';
      p_id := v_mov;
    end if;
  end if;
  perform priv.mt_preparar();
  insert into pg_temp.mt_alvo (tabela, id, nivel) values (p_tabela, p_id, 0);
  perform priv.mt_expandir(p_emp);
end $$;

revoke execute on function priv.mt_apagar(uuid), priv.mt_partida(uuid, text, uuid) from public, anon, authenticated;
