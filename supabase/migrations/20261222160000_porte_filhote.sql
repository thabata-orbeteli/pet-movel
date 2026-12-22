-- U95 (Tata 22/12) · Filhote muda de porte com a idade
-- Só pet ativo com raça que tem porte padrão (SRD fora) e com data de nascimento.
-- Porte pela idade, em meses completos, até chegar no da raça:
--   raça P  = P
--   raça M  = P até 4 meses, depois M
--   raça G  = P até 3, M de 3 a 6, G depois
--   raça GG = P até 3, M de 3 a 5, G de 5 a 9, GG depois
-- Roda 1x por dia (pg_cron). Cada mudança vira aviso "Pode esperar" (tipo porte_filhote) para o Carlos.
-- Se o Carlos mudar o porte à mão, o app para de mexer naquele pet (pet.porte_manual). Trocar a raça solta a trava.
-- O porte é só sugestão: preço próprio do pet continua valendo.

alter table public.pet add column porte_manual boolean not null default false;
comment on column public.pet.porte_manual is 'U95: porte mudado à mão; a rotina do filhote não mexe mais neste pet';

create or replace function priv.meses_completos(p_nasc date, p_hoje date) returns int
language sql immutable set search_path = '' as $$
  select (extract(year from age(p_hoje, p_nasc)) * 12 + extract(month from age(p_hoje, p_nasc)))::int
$$;
revoke all on function priv.meses_completos(date, date) from public;

-- Meses em que o pet chega no porte da raça (depois disso a rotina não mexe mais)
create or replace function priv.meses_porte_adulto(p_porte_raca public.porte) returns int
language sql immutable set search_path = '' as $$
  select case p_porte_raca when 'P' then 0 when 'M' then 4 when 'G' then 6 when 'GG' then 9 end
$$;
revoke all on function priv.meses_porte_adulto(public.porte) from public;

create or replace function priv.porte_pela_idade(p_porte_raca public.porte, p_nasc date, p_hoje date) returns public.porte
language plpgsql immutable set search_path = '' as $$
declare m int := priv.meses_completos(p_nasc, p_hoje);
begin
  if p_porte_raca is null or p_nasc is null then return null; end if;
  return case p_porte_raca
    when 'P'  then 'P'
    when 'M'  then case when m < 4 then 'P' else 'M' end
    when 'G'  then case when m < 3 then 'P' when m < 6 then 'M' else 'G' end
    when 'GG' then case when m < 3 then 'P' when m < 5 then 'M' when m < 9 then 'G' else 'GG' end
  end::public.porte;
end $$;
revoke all on function priv.porte_pela_idade(public.porte, date, date) from public;

-- Trava: porte mudado à mão (fora da rotina e sem trocar a raça) => porte_manual. Trocar a raça solta a trava.
create or replace function priv.pet_porte_manual() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.raca_id is distinct from old.raca_id then
    new.porte_manual := false;
  elsif new.porte is distinct from old.porte and coalesce(current_setting('priv.porte_auto', true), '') <> 'on' then
    new.porte_manual := true;
  end if;
  return new;
end $$;
revoke all on function priv.pet_porte_manual() from public;
create trigger trg_pet_porte_manual before update of porte, raca_id on public.pet
  for each row execute function priv.pet_porte_manual();

-- Rotina diária: ajusta o porte dos filhotes ainda crescendo e avisa o Carlos. Devolve quantos mudaram.
create or replace function priv.rodar_porte_filhotes(p_hoje date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date := coalesce(p_hoje, (now() at time zone 'America/Sao_Paulo')::date);
  v_qtd int := 0;
  r record;
begin
  perform set_config('priv.porte_auto', 'on', true);
  for r in
    select p.id, p.empresa_id, p.nome, c.nome as cliente, priv.porte_pela_idade(ra.porte_padrao, p.nascimento, v_hoje) as novo
      from public.pet p
      join public.raca ra on ra.id = p.raca_id and ra.empresa_id = p.empresa_id
      join public.cliente c on c.id = p.cliente_id
     where p.ativo and not p.porte_manual
       and p.nascimento is not null and p.nascimento <= v_hoje
       and ra.porte_padrao is not null
       and priv.meses_completos(p.nascimento, v_hoje) <= priv.meses_porte_adulto(ra.porte_padrao)  -- adulto não muda em lote
       and p.porte is distinct from priv.porte_pela_idade(ra.porte_padrao, p.nascimento, v_hoje)
  loop
    update public.pet set porte = r.novo where id = r.id;
    insert into public.aviso (empresa_id, tipo, data, texto)
    values (r.empresa_id, 'porte_filhote', v_hoje,
            format('%s (%s) passou para %s pela idade. Se não estiver certo, mude o porte no cadastro do pet.', r.nome, r.cliente, r.novo));
    v_qtd := v_qtd + 1;
  end loop;
  perform set_config('priv.porte_auto', '', true);
  return v_qtd;
end $$;
revoke all on function priv.rodar_porte_filhotes(date) from public;

do $$
begin
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.unschedule(jobid) from cron.job where jobname = 'porte-filhotes';
    perform cron.schedule('porte-filhotes', '20 9 * * *', 'select priv.rodar_porte_filhotes(null)');  -- 6h20 em Brasília
  exception when others then
    raise notice 'não foi possível agendar com o pg_cron (%): porte dos filhotes não vai mudar sozinho', sqlerrm;
  end;
end $$;
