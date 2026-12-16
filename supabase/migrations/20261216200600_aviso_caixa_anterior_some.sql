-- 200600 · Menos ruído no sino (QA 16/12): o aviso "O caixa de DD/MM não foi fechado" some sozinho quando esse caixa é
-- fechado. Em dezembro o Carlos lança caixas fora de ordem e fecha depois; o saldo dos seguintes já se refaz (1002/200300),
-- então o aviso não tem mais o que pedir. Limpa também os que já estão abertos com o anterior fechado.
create or replace function priv.caixa_fechado_tira_aviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.aviso av
  where av.tipo = 'caixa_anterior_aberto' and av.van_id = new.van_id and av.resolvido_em is null
    and av.data = (select min(c.data) from public.caixa_van c where c.van_id = new.van_id and c.data > new.data);
  return null;
end $$;
revoke execute on function priv.caixa_fechado_tira_aviso() from public, anon, authenticated;

create trigger caixa_fechado_tira_aviso
after update of fechado_em on public.caixa_van
for each row when (old.fechado_em is null and new.fechado_em is not null)
execute function priv.caixa_fechado_tira_aviso();

delete from public.aviso av
where av.tipo = 'caixa_anterior_aberto' and av.resolvido_em is null
  and exists (select 1 from public.caixa_van c
              where c.van_id = av.van_id and c.data < av.data and c.fechado_em is not null
                and c.data = (select max(c2.data) from public.caixa_van c2 where c2.van_id = av.van_id and c2.data < av.data));
