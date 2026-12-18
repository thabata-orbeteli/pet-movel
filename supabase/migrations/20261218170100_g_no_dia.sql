-- G no dia em que foi feito (Thábata 18/12/2026, depois da 20261218160000): "quero que o G apareça dia a dia
-- também, não do mês". Desde a semana de 30/11/2026, priv.pagamento_g(dia) devolve o próprio dia do
-- atendimento: no dia a dia da semana (dias_semana) o G fica no dia em que foi feito, e continua pago na mesma
-- semana (o dia está sempre dentro dela). Antes de 30/11, regra antiga (último sábado do mês, R65).
create or replace function priv.pagamento_g(p_dia date) returns date
language sql immutable set search_path = '' as $$
  select case when priv.semana_de(p_dia) >= date '2026-11-30' then p_dia
              else priv.ultimo_sabado(priv.semana_de(p_dia) + 5) end
$$;
