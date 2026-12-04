-- 0096 · "Está diferente" na van com listas por função (Thábata 04/12)
-- A van escolhe o motorista e o profissional em listas separadas, cada uma só com quem tem aquela função.
-- Para isso a view da equipe passa a ter a função (banhista, tosador, motorista). Nenhum valor, Pix, telefone
-- ou comissão: a van já via a função de quem está na escala do dia.

create or replace view public.v_prestador_equipe with (security_barrier) as
  select p.id, p.nome, p.funcao
  from public.prestador p
  where p.empresa_id = (select priv.empresa_id()) and p.ativo;
revoke all on public.v_prestador_equipe from anon, authenticated;
grant select on public.v_prestador_equipe to authenticated;
