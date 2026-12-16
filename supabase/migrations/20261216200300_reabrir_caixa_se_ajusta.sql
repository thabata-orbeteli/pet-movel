-- 200300 · Reabrir um caixa refaz o saldo inicial dele (achado no QA de 16/12): até aqui, reabrir só refazia os
-- caixas seguintes, e o reaberto continuava com o saldo inicial de quando foi fechado, mesmo que o dia anterior
-- tivesse mudado depois. Agora, ao reabrir, a cadeia começa no caixa anterior (o reaberto e os seguintes abertos
-- passam a contar o que entrou e saiu antes). Fechar continua refazendo só os seguintes.
create or replace function priv.caixa_refaz_seguintes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ant uuid;
begin
  if old.fechado_em is not null and new.fechado_em is null then
    select id into v_ant from public.caixa_van
    where empresa_id = new.empresa_id and van_id = new.van_id and data < new.data
    order by data desc limit 1;
    perform priv.recalcular_caixas_seguintes(coalesce(v_ant, new.id));
  elsif new.fechado_em is distinct from old.fechado_em or new.saldo_conferido is distinct from old.saldo_conferido
     or new.reposicao is distinct from old.reposicao then
    perform priv.recalcular_caixas_seguintes(new.id);
  end if;
  return null;
end $$;
revoke execute on function priv.caixa_refaz_seguintes() from public, anon, authenticated;
