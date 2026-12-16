-- Juntar pets do mesmo cliente (Thábata 16/12): depois de juntar cadastros, sobra "Pet 1" (da importação) ao lado
-- do pet de verdade ("Shitzu"). juntar_pets(fica, sai) passa preços, agenda fixa, atendimentos e comissões do
-- que sai para o que fica e apaga o que sai. Mesma regra do juntar_clientes: se o que fica já tem o mesmo serviço
-- no mesmo lugar, a linha do que sai é descartada. previa_juntar_pets mostra antes quanto vai passar.
create function public.previa_juntar_pets(p_fica uuid, p_sai uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when priv.is_admin() then jsonb_build_object(
    'atendimentos', (select count(distinct atendimento_id) from public.atendimento_item where pet_id = p_sai and empresa_id = priv.empresa_id()),
    'agenda_fixa',  (select count(distinct recorrencia_id) from public.recorrencia_item where pet_id = p_sai and empresa_id = priv.empresa_id()),
    'precos',       (select count(*) from public.preco_cliente where pet_id = p_sai and empresa_id = priv.empresa_id())) end
$$;
revoke execute on function public.previa_juntar_pets(uuid, uuid) from public, anon;
grant execute on function public.previa_juntar_pets(uuid, uuid) to authenticated;

create function public.juntar_pets(p_fica uuid, p_sai uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_emp uuid := priv.empresa_id();
begin
  if not priv.is_admin() then
    raise exception 'Sem permissão' using errcode = '42501';
  end if;
  if p_fica is null or p_sai is null or p_fica = p_sai then
    raise exception 'Escolha dois pets diferentes' using errcode = '22023';
  end if;
  if (select count(distinct cliente_id) from public.pet where id in (p_fica, p_sai) and empresa_id = v_emp) <> 1
     or (select count(*) from public.pet where id in (p_fica, p_sai) and empresa_id = v_emp) <> 2 then
    raise exception 'Os dois pets têm que ser do mesmo cliente' using errcode = '22023';
  end if;
  perform set_config('app.projetando', 'sim', true);
  delete from public.preco_cliente x where x.pet_id = p_sai
    and exists (select 1 from public.preco_cliente y where y.cliente_id = x.cliente_id and y.pet_id = p_fica and y.servico_id = x.servico_id);
  update public.preco_cliente set pet_id = p_fica where pet_id = p_sai;
  delete from public.recorrencia_item x where x.pet_id = p_sai
    and exists (select 1 from public.recorrencia_item y where y.recorrencia_id = x.recorrencia_id and y.pet_id = p_fica and y.servico_id = x.servico_id);
  update public.recorrencia_item set pet_id = p_fica where pet_id = p_sai;
  delete from public.atendimento_item x where x.pet_id = p_sai
    and exists (select 1 from public.atendimento_item y where y.atendimento_id = x.atendimento_id and y.pet_id = p_fica and y.servico_id = x.servico_id);
  update public.atendimento_item set pet_id = p_fica where pet_id = p_sai;
  delete from public.comissao x where x.pet_id = p_sai
    and exists (select 1 from public.comissao y where y.atendimento_id = x.atendimento_id and y.pet_id = p_fica and y.tipo_comissao_id = x.tipo_comissao_id);
  update public.comissao set pet_id = p_fica where pet_id = p_sai;
  delete from public.pet where id = p_sai;
  perform set_config('app.projetando', '', true);
end $$;
revoke execute on function public.juntar_pets(uuid, uuid) from public, anon;
grant execute on function public.juntar_pets(uuid, uuid) to authenticated;
