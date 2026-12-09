# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-137.

## Nível A

## Nível B

## D-134 · B · 2026-12-04 · U12 Caixa da van: teto do "Carlos deixou" pela van
Dúvida: o pedido não diz se a van pode registrar qualquer valor como dinheiro deixado pelo Carlos (um erro de digitação, R$ 5.000 em vez de R$ 50, aumenta o saldo e passa para o dia seguinte).
Escolhi: a van registra até R$ 1.000 por dia, somando o que ela mesma registrou no caixa do dia (o que o Carlos lança não conta nesse teto); acima disso, o banco recusa ("acima disso, o Carlos lança") e a ação vai para "Não aceitas". O Carlos lança sem teto em Caixas do dia. Pela van, mesmas regras do gasto: até 7 dias atrás e, com o caixa já fechado, fica guardado fora do saldo com aviso ao Carlos. Quando a van registra com o caixa aberto, o Carlos não recebe aviso no sino (vê na lista de Caixas do dia).
Alternativa: sem teto; ou teto por lançamento; ou aviso ao Carlos a cada registro da van.
Se estiver errado: troca de um número (ou de uma condição) na função registrar_dinheiro_carlos e na constante CARLOS_MAXIMO_VAN da tela (barato).
Arquivos: supabase/migrations/20261204000104_dinheiro_do_carlos.sql, web/src/paginas/VanCaixa.tsx
Situação: aguardando Thábata

## Resolvidas

