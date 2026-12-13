-- U46 · Anexar o cupom depois (Thábata 13/12): gasto da própria van, dos últimos 7 dias, ainda sem foto, ganha a foto
-- pela fila offline. Valor e categoria não mudam; vale com o caixa fechado (não muda o saldo). Não troca foto existente.
-- O id da ação (gerado no celular) fica em `cupom_acao_id`: reenvio do mesmo id responde 'repetido'.

alter table public.movimento_caixa
  add column cupom_acao_id uuid unique,
  add column cupom_anexado_em timestamptz,
  add constraint movimento_cupom_anexado check (cupom_acao_id is null or (foto is not null and tipo = 'gasto'));

create function public.anexar_foto_gasto(p_id uuid, p_movimento uuid, p_foto text, p_hora_celular timestamptz)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_van     uuid := priv.van_id();
  v_empresa uuid := priv.empresa_id();
  v_mov     public.movimento_caixa;
  v_dia     date;
begin
  if v_van is null then
    raise exception 'Só o celular da van usa o caixa' using errcode = '42501';
  end if;
  if p_id is null or p_movimento is null or p_hora_celular is null then
    raise exception 'Ação incompleta' using errcode = '22023';
  end if;
  if exists (select 1 from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
              where m.cupom_acao_id = p_id and m.empresa_id = v_empresa and c.van_id = v_van) then
    return 'repetido';
  end if;
  select m.* into v_mov from public.movimento_caixa m join public.caixa_van c on c.id = m.caixa_van_id
   where m.id = p_movimento and m.empresa_id = v_empresa and c.van_id = v_van
   for update of m;
  if v_mov.id is null then
    raise exception 'Gasto não encontrado' using errcode = '22023';
  end if;
  if v_mov.tipo <> 'gasto' then
    raise exception 'Só gasto tem foto do cupom' using errcode = '22023';
  end if;
  select data into v_dia from public.caixa_van where id = v_mov.caixa_van_id;
  if v_dia < priv.hoje() - 7 then
    raise exception 'Gasto com mais de 7 dias: mostre o cupom ao Carlos' using errcode = '22023';
  end if;
  if v_mov.foto is not null then
    raise exception 'Este gasto já tem foto do cupom' using errcode = '22023';
  end if;
  -- a foto só pode estar na pasta da própria van (mesma regra do registrar_gasto)
  if p_foto is null or length(p_foto) > 200 or p_foto !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]+$'
     or p_foto not like v_empresa::text || '/' || v_van::text || '/%' then
    raise exception 'Foto do cupom inválida' using errcode = '22023';
  end if;
  update public.movimento_caixa
     set foto = p_foto, cupom_acao_id = p_id, cupom_anexado_em = now()
   where id = v_mov.id;
  return 'aplicado';
end $$;
revoke execute on function public.anexar_foto_gasto(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.anexar_foto_gasto(uuid, uuid, text, timestamptz) to authenticated;
