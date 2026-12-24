-- Acerto pontual pedido pela Thábata em 24/12: o vale da Van 2 de 23/12 foi apagado no Pagamento semanal antes da
-- 20261224170000 e ficou preso no caixa. Tira só esse movimento. Não muda regra nem outro vale.
-- Só age se houver exatamente 1 vale nesse caixa, já apagado, com o caixa aberto; senão não muda nada e diz por quê.
do $$
declare v_total int; v_vale uuid; v_mov uuid; v_apagado timestamptz; v_fechado timestamptz;
begin
  select count(*) into v_total
  from public.movimento_caixa m
  join public.caixa_van c on c.id = m.caixa_van_id
  join public.van n on n.id = c.van_id
  where m.tipo = 'vale' and c.data = date '2026-12-23' and n.nome = 'Van 2';
  if v_total <> 1 then
    raise notice 'ACERTO 23/12: nada mudou, % vale(s) neste caixa (esperava 1)', v_total;
    return;
  end if;
  select v.id, m.id, v.apagado_em, c.fechado_em into v_vale, v_mov, v_apagado, v_fechado
  from public.movimento_caixa m
  join public.caixa_van c on c.id = m.caixa_van_id
  join public.van n on n.id = c.van_id
  join public.vale v on v.movimento_caixa_id = m.id
  where m.tipo = 'vale' and c.data = date '2026-12-23' and n.nome = 'Van 2'
  for update of c;
  if v_apagado is null then
    raise notice 'ACERTO 23/12: nada mudou, o vale ainda vale no Pagamento semanal';
    return;
  end if;
  if v_fechado is not null then
    raise notice 'ACERTO 23/12: nada mudou, o caixa está fechado';
    return;
  end if;
  update public.vale set movimento_caixa_id = null where id = v_vale;
  delete from public.movimento_caixa where id = v_mov;
  raise notice 'ACERTO 23/12: feito, 1 vale tirado do caixa';
end $$;
