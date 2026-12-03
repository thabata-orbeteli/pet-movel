-- 0049 · Brecha B1 da T62 (R44): o gatilho "semana paga não muda" de prestador_valor rodava antes da RLS e
-- respondia "A semana de … já foi paga" para a van, para o celular perdido e para o admin de outra empresa
-- (oráculo de dado de prestador). Agora:
-- - quem escreve pela API e não é admin ativo da empresa da linha: o gatilho não olha nada e a RLS recusa;
-- - a semana paga é procurada só na empresa da linha (admin B com id de prestador da A cai na chave
--   estrangeira presa à empresa, igual a um id que não existe).
-- O dono do banco e o service_role (sem auth.uid()) continuam travados como antes.

create or replace function priv.valor_depois_do_pago() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ultima date;
begin
  if auth.uid() is not null and (not priv.is_admin() or priv.empresa_id() is distinct from new.empresa_id) then
    return new;   -- a RLS recusa
  end if;
  select max(s.semana) into v_ultima from public.semana_pagamento s
  where s.empresa_id = new.empresa_id and s.prestador_id = new.prestador_id and s.pago_em is not null;
  if v_ultima is not null and new.vigencia_inicio <= v_ultima + 5 then
    raise exception 'A semana de % já foi paga: o valor novo vale a partir de %',
      to_char(v_ultima, 'DD/MM'), to_char(v_ultima + 6, 'DD/MM') using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function priv.valor_depois_do_pago() from public, anon, authenticated;
