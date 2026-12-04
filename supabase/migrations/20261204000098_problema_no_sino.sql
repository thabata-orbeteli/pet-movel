-- 0098 · "Problema" da van também cai no sino do Carlos (Thábata 04/12)
-- Antes o recado marcado como Problema só aparecia destacado no card do Planejamento. Agora, quando um
-- atendimento passa a ter recado_problema (na finalização, de qualquer caminho), nasce um aviso no sino.
-- Um aviso por atendimento: finalização repetida (outro celular) não duplica.

create function priv.aviso_problema() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_van     text;
  v_cliente text;
begin
  if new.recado_problema and not coalesce(old.recado_problema, false)
     and not exists (select 1 from public.aviso a where a.atendimento_id = new.id and a.tipo = 'problema') then
    select nome into v_van from public.van where id = new.van_id;
    select nome into v_cliente from public.cliente where id = new.cliente_id;
    insert into public.aviso (empresa_id, tipo, atendimento_id, van_id, data, texto)
    values (new.empresa_id, 'problema', new.id, new.van_id, new.data,
            format('Problema · %s · %s em %s: %s', coalesce(v_van, 'van'), coalesce(v_cliente, 'cliente'),
                   to_char(new.data, 'DD/MM'),
                   coalesce(nullif(btrim(coalesce(new.recado_equipe, '')), ''), 'a equipe não deixou recado')));
  end if;
  return new;
end $$;
revoke execute on function priv.aviso_problema() from public, anon, authenticated;

create trigger atendimento_aviso_problema
  after insert or update of recado_problema on public.atendimento
  for each row when (new.recado_problema) execute function priv.aviso_problema();
