-- Feriado: o Carlos diz se vai trabalhar (Thábata 23/12)
--   feriado.trabalha: nulo = ainda não disse (como antes: avisa, e ninguém entra sozinho na escala);
--     false = igual a "sem expediente": sai da escala, a Agenda não aceita marcar e não há vaga;
--     true  = dia normal na escala: os de costume entram. A meta não muda: feriado continua fora dos dias úteis.
--   Vale para feriado nacional e estadual. Municipal não para a empresa, e o dia da empresa já diz o expediente.

alter table public.feriado add column trabalha boolean;
comment on column public.feriado.trabalha is 'Feriado nacional ou estadual: true = vai trabalhar, false = não vai, nulo = ainda não disse.';

create or replace function priv.dia_sem_trabalho(p_empresa uuid, p_dia date) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select f.nome from public.feriado f
      where f.empresa_id = p_empresa and f.data = p_dia
        and ((f.abrangencia = 'empresa' and not f.meio_expediente)
             or (f.abrangencia in ('nacional', 'estadual') and f.trabalha is false))
      order by f.nome limit 1),
    case when not (extract(isodow from p_dia)::smallint = any (
                     coalesce((select e.dias_trabalho from public.empresa e where e.id = p_empresa), '{1,2,3,4,5,6}'::smallint[])))
         then (array['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'])
                [extract(isodow from p_dia)::int] end)
$$;

-- Ninguém entra na escala: dia sem trabalho, ou feriado em que o Carlos ainda não disse que trabalha
create function priv.escala_nao_puxa(p_empresa uuid, p_dia date) returns boolean
language sql stable security definer set search_path = '' as $$
  select priv.dia_sem_trabalho(p_empresa, p_dia) is not null
      or exists (select 1 from public.feriado f where f.empresa_id = p_empresa and f.data = p_dia
                   and f.abrangencia in ('nacional', 'estadual') and f.trabalha is not true)
$$;
revoke execute on function priv.escala_nao_puxa(uuid, date) from public, anon;
grant execute on function priv.escala_nao_puxa(uuid, date) to authenticated;  -- copiar_escala_semana é invoker

create or replace function priv.puxar_dia(p_empresa uuid, p_dia date, p_prestador uuid default null, p_so_novos boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r   record;
  v_n integer := 0;
begin
  if priv.escala_nao_puxa(p_empresa, p_dia) then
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

create or replace function priv.folga_tira_da_escala() returns trigger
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
    -- deixou de ser folga, o Carlos disse que trabalha ou o feriado foi apagado (mudar só o nome não puxa de novo)
    elsif v_dia <= priv.escala_limite() and old.data = v_dia   -- em INSERT, old é nulo e não puxa
          and ((tg_op = 'DELETE' and old.abrangencia <> 'municipal')
               or (tg_op = 'UPDATE' and old.abrangencia = 'empresa' and not old.meio_expediente)
               or (tg_op = 'UPDATE' and old.abrangencia in ('nacional', 'estadual') and new.trabalha is true and old.trabalha is not true)) then
      perform priv.puxar_dia(v_emp, v_dia);
    end if;
  end loop;
  return null;
end $$;

-- Copiar a semana passada: mesma regra
create or replace function public.copiar_escala_semana(p_segunda date) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  r   record;
  v_n integer := 0;
begin
  if extract(isodow from p_segunda) <> 1 then
    raise exception 'A semana começa na segunda' using errcode = '22023';
  end if;
  for r in
    select s.data + 7 as dia, s.van_id, s.prestador_id,
           case when s.funcao = 'motorista' then 'motorista' else 'banho' end as papel
    from public.escala s
    join public.van v on v.id = s.van_id and v.ativa
    join public.prestador p on p.id = s.prestador_id and p.ativo
    where s.data between p_segunda - 7 and p_segunda - 1
      and s.data + 7 >= priv.hoje()
      and not priv.escala_nao_puxa(s.empresa_id, s.data + 7)
    order by s.data, v.nome, s.funcao
  loop
    continue when exists (select 1 from public.escala where data = r.dia and prestador_id = r.prestador_id)
      or exists (select 1 from public.escala
                 where data = r.dia and van_id = r.van_id and (funcao = 'motorista') = (r.papel = 'motorista'))
      or exists (select 1 from public.disponibilidade where data = r.dia and prestador_id = r.prestador_id and not vem);
    perform public.salvar_escala(r.dia, r.van_id, r.papel, r.prestador_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
