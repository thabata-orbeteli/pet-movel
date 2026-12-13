-- 0156 · Suprimento só pelo Carlos (U44; Thábata 13/12)
-- A van deixa de lançar suprimento: registrar_dinheiro_carlos (só a van usava, pela fila offline) passa a recusar
-- sempre, com erro definitivo (o que já estava guardado no celular vai para "não aceitas"). O teto de R$ 500 da
-- van (D-134) deixa de existir. O Carlos continua lançando por lancar_dinheiro_carlos (Caixas do dia), sem mudança.
-- A assinatura fica para o celular com versão antiga receber a recusa em vez de "função não encontrada".

create or replace function public.registrar_dinheiro_carlos(p_id uuid, p_valor numeric, p_hora_celular timestamptz,
                                                            p_descricao text default null)
returns text
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Só o Carlos lança suprimento' using errcode = 'P0001';
end $$;

revoke execute on function public.registrar_dinheiro_carlos(uuid, numeric, timestamptz, text) from public, anon;
grant execute on function public.registrar_dinheiro_carlos(uuid, numeric, timestamptz, text) to authenticated;
