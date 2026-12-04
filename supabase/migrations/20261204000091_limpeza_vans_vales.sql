-- 0091 · Limpeza do que o resultado não lê mais (S08, da revisão da S03)
-- Desde a 0082 o resultado por van e a NF do mês usam só o ganho congelado (congelado.vans_ganho, priv.ganho_van).
-- Ninguém lê mais:
-- - a repartição do total pago por van (congelado.vans e vans_base): gatilho congelar_vans, priv.repartir_semana,
--   priv.partes_pago e priv.prestadores_van (o antigo "prestadores por van" do faturamento, T65/0055);
-- - os vales congelados por van da R63 (0071): priv.partes_vales, priv.vales_congelados, priv.congelar_vales
--   (o gatilho já saiu na 0082), priv.vales_pagos_van e priv.vales_sem_pagamento.
-- O fluxo de caixa (0061) usa congelado.total e os vales do mês direto da tabela vale; não muda.
-- As chaves vans/vans_base/vans_vales já gravadas nas semanas pagas ficam como estão (não se apaga dado);
-- semanas pagas daqui em diante não as recebem mais. Nenhum valor mostrado muda.

drop trigger congelar_vans on public.semana_pagamento;

drop function priv.congelar_vans();
drop function priv.prestadores_van(uuid, date);
drop function priv.partes_pago(uuid, uuid, date);
drop function priv.repartir_semana(uuid, uuid, date, jsonb, uuid);

drop function priv.congelar_vales();
drop function priv.vales_pagos_van(uuid, date);
drop function priv.vales_sem_pagamento(uuid, date);
drop function priv.vales_congelados(uuid, uuid, date);
drop function priv.partes_vales(uuid, uuid, date, jsonb);
