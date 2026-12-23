-- U121 · Escala da semana de montar (Painel › Semana e Prestadores › Escala da semana)
-- - prestador.dias_costume: dias em que a pessoa costuma vir (1 = segunda … 7 = domingo), sem van. Vazio = freelance.
-- - mover_escala: leva alguém de uma van/dia para outra; quem estava no lugar volta para o lugar de origem (troca).
-- - marcar_nao_vem: grava a falta e tira a pessoa da escala do dia, numa transação só.
-- - copiar_escala_semana: repete a semana passada só nos lugares vazios, de hoje em diante.
-- As três são security invoker: quem escreve em escala e disponibilidade continua sendo só o administrador (RLS).

alter table public.prestador add column dias_costume smallint[] not null default '{}'
  constraint prestador_dias_costume_validos check (dias_costume <@ '{1,2,3,4,5,6,7}'::smallint[]);
comment on column public.prestador.dias_costume is 'Dias em que costuma vir (1 = segunda … 7 = domingo). Vazio = freelance, só quando o Carlos chama.';

create function public.mover_escala(
  p_prestador uuid, p_papel text, p_data date, p_van uuid, p_de_data date default null, p_de_van uuid default null
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_ocupante uuid;
  v_origem   boolean;
begin
  if p_de_data = p_data and p_de_van = p_van then
    return;
  end if;
  -- a tela pode estar velha: só há troca se a pessoa ainda está no lugar de onde saiu
  select exists (select 1 from public.escala
                 where data = p_de_data and van_id = p_de_van and prestador_id = p_prestador
                   and (funcao = 'motorista') = (p_papel = 'motorista')) into v_origem;
  select prestador_id into v_ocupante from public.escala
  where data = p_data and van_id = p_van and (funcao = 'motorista') = (p_papel = 'motorista') and prestador_id <> p_prestador
  order by created_at, id limit 1;

  if v_origem and p_de_data <> p_data then
    perform public.salvar_escala(p_de_data, p_de_van, p_papel, null);
  end if;
  perform public.salvar_escala(p_data, p_van, p_papel, p_prestador);

  if v_origem and v_ocupante is not null
     and not exists (select 1 from public.escala where data = p_de_data and prestador_id = v_ocupante)
     and not exists (select 1 from public.disponibilidade where data = p_de_data and prestador_id = v_ocupante and not vem) then
    perform public.salvar_escala(p_de_data, p_de_van, p_papel, v_ocupante);
  end if;
end $$;

create function public.marcar_nao_vem(p_prestador uuid, p_data date, p_motivo text default null) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_van uuid;
begin
  insert into public.disponibilidade (prestador_id, data, vem, comentario)
  values (p_prestador, p_data, false, nullif(btrim(p_motivo), ''))
  on conflict (prestador_id, data) do update set vem = false, comentario = excluded.comentario;
  delete from public.escala where data = p_data and prestador_id = p_prestador returning van_id into v_van;
  if v_van is not null then
    update public.escala set confirmado_em = null where data = p_data and van_id = v_van;
  end if;
end $$;

-- Devolve quantas pessoas entraram. Pula: dia que já passou, dia sem trabalho e feriado inteiro (menos o municipal),
-- lugar já preenchido, quem já está noutra van no dia e quem marcou que não vem.
create function public.copiar_escala_semana(p_segunda date) returns integer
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
    join public.empresa e on e.id = s.empresa_id
    where s.data between p_segunda - 7 and p_segunda - 1
      and s.data + 7 >= priv.hoje()
      and extract(isodow from s.data)::smallint = any (e.dias_trabalho)
      and not exists (select 1 from public.feriado f
                      where f.empresa_id = s.empresa_id and f.data = s.data + 7
                        and f.abrangencia <> 'municipal' and not coalesce(f.meio_expediente, false))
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

revoke execute on function public.mover_escala(uuid, text, date, uuid, date, uuid) from public, anon;
revoke execute on function public.marcar_nao_vem(uuid, date, text) from public, anon;
revoke execute on function public.copiar_escala_semana(date) from public, anon;
grant execute on function public.mover_escala(uuid, text, date, uuid, date, uuid) to authenticated;
grant execute on function public.marcar_nao_vem(uuid, date, text) to authenticated;
grant execute on function public.copiar_escala_semana(date) to authenticated;
