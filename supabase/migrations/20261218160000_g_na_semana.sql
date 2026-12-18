-- G pago na própria semana (Thábata 18/12/2026): "os Gs eu quero pagar dentro da semana mesmo, cada um dentro
-- da sua própria semana", não mais na semana do último sábado do mês (substitui R65 / 0072).
-- - priv.pagamento_g(dia) passa a ser o sábado da semana de pagamento do atendimento. Tudo que já usa a função
--   (dias_semana, partes_dias, resumo_semana, pessoa_semana, ajustes) segue sozinho: o G continua numa linha
--   própria ("G: N × R$ X"), agora na semana em que foi feito.
-- - Vale para atendimentos a partir da semana de 30/11/2026 (a primeira dos dados reais). O que é de antes
--   continua na regra antiga, para não mexer em semanas de novembro já pagas.
-- - Semana já paga sem o G (ex.: 30/11 a 05/12 e 07/12 a 12/12): o G dela vira acerto na semana em aberto
--   (regra de sempre das correções de semana paga), então nada se perde e nada é pago duas vezes.
create or replace function priv.pagamento_g(p_dia date) returns date
language sql immutable set search_path = '' as $$
  select case when priv.semana_de(p_dia) >= date '2026-11-30' then priv.semana_de(p_dia) + 5
              else priv.ultimo_sabado(priv.semana_de(p_dia) + 5) end
$$;
