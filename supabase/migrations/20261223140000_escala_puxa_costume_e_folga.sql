-- Escala da semana (Thábata 23/12)
--   1. Quem tem dia de costume entra sozinho na escala desta semana e da próxima, na van em que trabalhou por último
--      naquele dia da semana (senão, na última van em que trabalhou). Só ocupa lugar vazio.
--      Não entra: dia sem expediente, feriado inteiro (o Carlos escolhe se trabalha), quem marcou que não vem e quem nunca
--      esteve na escala nos últimos 60 dias (continua em "Vêm hoje", para o Carlos escolher a van).
--      Cada dia é puxado uma vez por pessoa (prestador.escala_puxada_ate): quem o Carlos tira da van não volta sozinho.
--   2. Dia sem expediente (cadastrado, ou dia da semana desmarcado na empresa) tira todos da escala, de hoje em diante.
--      Feriado não mexe em quem já está. Desfeito o "sem expediente", os de costume voltam.

alter table public.escala add column automatica boolean not null default false;
comment on column public.escala.automatica is 'Entrou sozinho pelo dia de costume (sai se o dia for desmarcado); trocar a pessoa à mão desmarca.';
alter table public.prestador add column escala_puxada_ate date;
comment on column public.prestador.escala_puxada_ate is 'Até que dia os dias de costume já viraram escala.';

create function priv.escala_trocada_a_mao() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.automatica := false;
  return new;
end $$;
revoke execute on function priv.escala_trocada_a_mao() from public;
create trigger trg_escala_trocada_a_mao before update of prestador_id on public.escala
  for each row when (new.prestador_id <> old.prestador_id) execute function priv.escala_trocada_a_mao();

-- Último dia que a escala puxa: o domingo da semana que vem
create function priv.escala_limite() returns date
language sql stable set search_path = '' as $$ select date_trunc('week', priv.hoje())::date + 13 $$;
revoke execute on function priv.escala_limite() from public;

-- Puxa um dia. p_prestador: só essa pessoa. p_so_novos: só quem ainda não teve esse dia puxado. Devolve quantos entraram.
create function priv.puxar_dia(p_empresa uuid, p_dia date, p_prestador uuid default null, p_so_novos boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r   record;
  v_n integer := 0;
begin
  if priv.dia_sem_trabalho(p_empresa, p_dia) is not null
     or exists (select 1 from public.feriado f where f.empresa_id = p_empresa and f.data = p_dia
                  and f.abrangencia not in ('municipal', 'empresa') and not coalesce(f.meio_expediente, false)) then
    return 0;
  end if;
  -- os lugares de cada pessoa, do preferido para o último; primeiro quem já fazia este dia da semana
  for r in
    select h.prestador_id, h.van_id, h.papel, p.funcao
    from (
      select e.prestador_id, e.van_id, case when e.funcao = 'motorista' then 'motorista' else 'banho' end as papel,
             max(e.data) filter (where extract(isodow from e.data) = extract(isodow from p_dia)) as mesmo_dia, max(e.data) as ultimo
      from public.escala e
      where e.empresa_id = p_empresa and e.data >= p_dia - 60 and e.data < p_dia
      group by 1, 2, 3
    ) h
    join public.prestador p on p.id = h.prestador_id and p.ativo
    join public.van v on v.id = h.van_id and v.ativa
    where extract(isodow from p_dia)::smallint = any (p.dias_costume)
      and (p_prestador is null or p.id = p_prestador)
      and (not p_so_novos or p.escala_puxada_ate is null or p.escala_puxada_ate < p_dia)
      and not exists (select 1 from public.disponibilidade d where d.prestador_id = p.id and d.data = p_dia and not d.vem)
    order by h.mesmo_dia desc nulls last, h.ultimo desc, p.nome, v.nome
  loop
    perform priv.travar_escala(r.van_id, p_dia);
    continue when exists (select 1 from public.escala where data = p_dia and prestador_id = r.prestador_id)
      or exists (select 1 from public.escala where data = p_dia and van_id = r.van_id and (funcao = 'motorista') = (r.papel = 'motorista'));
    insert into public.escala (empresa_id, data, van_id, prestador_id, funcao, automatica)
    values (p_empresa, p_dia, r.van_id, r.prestador_id,
            case when r.papel = 'motorista' then 'motorista' when r.funcao = 'motorista' then 'banhista' else r.funcao end::public.funcao_prestador, true);
    update public.escala set confirmado_em = null where data = p_dia and van_id = r.van_id and confirmado_em is not null;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function priv.puxar_dia(uuid, date, uuid, boolean) from public;

-- Ao abrir a Agenda ou a Escala: puxa os dias que ainda não foram puxados. Devolve quantos entraram.
create function public.puxar_escala() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := priv.empresa_id();
  v_dia     date;
  v_n       integer := 0;
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('puxar_escala:' || v_empresa::text, 0));
  if not exists (select 1 from public.prestador p where p.empresa_id = v_empresa and p.ativo and p.dias_costume <> '{}'
                   and (p.escala_puxada_ate is null or p.escala_puxada_ate < priv.escala_limite())) then
    return 0;
  end if;
  for v_dia in select d::date from generate_series(priv.hoje()::timestamp, priv.escala_limite()::timestamp, interval '1 day') d loop
    v_n := v_n + priv.puxar_dia(v_empresa, v_dia, null, true);
  end loop;
  update public.prestador set escala_puxada_ate = priv.escala_limite()
  where empresa_id = v_empresa and ativo and dias_costume <> '{}' and escala_puxada_ate is distinct from priv.escala_limite();
  return v_n;
end $$;
revoke execute on function public.puxar_escala() from public, anon;
grant execute on function public.puxar_escala() to authenticated;

-- Marcar um dia de costume já põe a pessoa na escala; desmarcar tira só o que entrou sozinho, de amanhã em diante.
create function priv.costume_mudou() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_dia date;
begin
  delete from public.escala e
  where e.prestador_id = new.id and e.automatica and e.confirmado_em is null and e.data > priv.hoje()
    and extract(isodow from e.data)::smallint = any (old.dias_costume)
    and not (extract(isodow from e.data)::smallint = any (new.dias_costume));
  if new.ativo then
    for v_dia in
      select d::date from generate_series(priv.hoje()::timestamp, priv.escala_limite()::timestamp, interval '1 day') d
      where extract(isodow from d)::smallint = any (new.dias_costume) and not (extract(isodow from d)::smallint = any (old.dias_costume))
    loop
      perform priv.puxar_dia(new.empresa_id, v_dia, new.id);
    end loop;
  end if;
  return null;
end $$;
revoke execute on function priv.costume_mudou() from public;
create trigger trg_prestador_costume_mudou after update of dias_costume on public.prestador
  for each row when (new.dias_costume is distinct from old.dias_costume) execute function priv.costume_mudou();

-- Sem expediente: tira todos do dia; deixou de ser: os de costume voltam
create function priv.folga_tira_da_escala() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_dia date;
  v_emp uuid := coalesce(new.empresa_id, old.empresa_id);
begin
  for v_dia in
    select distinct x from unnest(array[case when tg_op <> 'DELETE' then new.data end, case when tg_op <> 'INSERT' then old.data end]) x
    where x >= priv.hoje()
  loop
    if priv.dia_sem_trabalho(v_emp, v_dia) is not null then
      delete from public.escala where empresa_id = v_emp and data = v_dia;
    elsif tg_op <> 'INSERT' and old.data = v_dia and old.abrangencia = 'empresa' and not coalesce(old.meio_expediente, false)
          and v_dia <= priv.escala_limite() then
      perform priv.puxar_dia(v_emp, v_dia);
    end if;
  end loop;
  return null;
end $$;
revoke execute on function priv.folga_tira_da_escala() from public;
create trigger trg_feriado_folga_escala after insert or update or delete on public.feriado
  for each row execute function priv.folga_tira_da_escala();

create function priv.dias_trabalho_tira_da_escala() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.escala e
  where e.empresa_id = new.id and e.data >= priv.hoje() and priv.dia_sem_trabalho(new.id, e.data) is not null;
  return null;
end $$;
revoke execute on function priv.dias_trabalho_tira_da_escala() from public;
create trigger trg_empresa_dias_trabalho_escala after update of dias_trabalho on public.empresa
  for each row when (new.dias_trabalho is distinct from old.dias_trabalho) execute function priv.dias_trabalho_tira_da_escala();

-- As folgas que já estavam cadastradas
delete from public.escala e where e.data >= priv.hoje() and priv.dia_sem_trabalho(e.empresa_id, e.data) is not null;
