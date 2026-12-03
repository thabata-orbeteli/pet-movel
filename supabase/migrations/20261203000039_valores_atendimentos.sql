-- 0039 · Valores dos atendimentos para as telas do Carlos (T42)
-- valores_atendimentos(ids): só admin. Uma linha por serviço que conta (feito diferente de false) de
-- atendimento não cancelado: depois de finalizado, o valor gravado (nulo = sem preço; ajustado e motivo);
-- antes, o previsto pelo preço vigente na data (requisito Preços, "Antes de finalizar"). Uma ida só ao
-- banco para o planejamento do dia e para a ficha do cliente (valor_previsto da 0038 é um por vez).

create function public.valores_atendimentos(p_atendimentos uuid[])
returns table (atendimento_id uuid, atendimento_item_id uuid, valor numeric, gravado boolean,
               ajustado boolean, motivo text, valor_original numeric)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if cardinality(coalesce(p_atendimentos, '{}')) > 500 then
    raise exception 'Atendimentos demais de uma vez' using errcode = '22023';
  end if;
  return query
  select a.id, i.id,
         case when g.gravado then v.valor else public.preco_vigente(i.pet_id, i.servico_id, a.data) end,
         g.gravado,
         g.gravado and coalesce(v.ajustado, false),
         case when g.gravado then v.motivo end,
         case when g.gravado then v.valor_original end
  from public.atendimento a
  join public.atendimento_item i on i.atendimento_id = a.id and i.feito is distinct from false
  left join public.atendimento_item_valor v on v.atendimento_item_id = i.id
  cross join lateral (select a.situacao = 'finalizado' and v.id is not null as gravado) g
  where a.id = any (coalesce(p_atendimentos, '{}')) and a.empresa_id = priv.empresa_id()
    and a.situacao <> 'cancelado';
end $$;

revoke execute on function public.valores_atendimentos(uuid[]) from public, anon;
grant execute on function public.valores_atendimentos(uuid[]) to authenticated;
