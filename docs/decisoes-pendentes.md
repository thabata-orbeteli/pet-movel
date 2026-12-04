# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-127.

## Nível A

## Nível B

## D-127 · B · 2026-12-04 · U06 Fechar o caixa sem o contado
Dúvida: sem o dinheiro contado, o que fica como saldo de fechamento (que passa para o dia seguinte)?
Escolhi: o banco guarda o saldo que ele mesmo calcula na hora de fechar (não o da tela, que pode estar um pouco atrás). Se o calculado der negativo (lançamento errado), fica R$ 0. Caixas já fechados com contado continuam mostrando a diferença. O rótulo virou "Fechado · saldo R$ …".
Alternativa: guardar o saldo negativo (precisaria tirar a trava "saldo ≥ 0" da tabela).
Se estiver errado: `fechar_caixa` (migration nova) e um texto da tela.
Arquivos: supabase/migrations/20261204000094_fechar_caixa_sem_contar.sql, web/src/paginas/CaixasDoDia.tsx
Situação: aguardando Thábata

## D-126 · B · 2026-12-04 · U05 "Problema" sem recado no banco
Dúvida: a D-092 pede o recado para liberar o "Problema". O banco também deve recusar?
Escolhi: só a tela exige (o botão fica desligado sem recado e desmarca se o recado for apagado). O banco continua aceitando "problema" sem recado: recusar travaria a finalização inteira de uma ação já guardada na fila offline de um celular com a versão antiga do app. Esse caso raro continua aparecendo no planejamento como "Problema (a equipe não deixou recado)".
Alternativa: o banco recusar (a finalização dessa ação fica parada com erro no celular até a equipe descartar).
Se estiver errado: um `if` em `finalizar_atendimento` (migration nova).
Arquivos: web/src/paginas/VanDia.tsx, web/src/paginas/VanDia.test.tsx
Situação: aguardando Thábata

## D-125 · B · 2026-12-04 · S09 Ajuste à mão na fatura
Escolhi:
1. Na tela da fatura do cliente, bloco "Ajustes da fatura" com "Ajustar a fatura": valor, "É desconto" e motivo (obrigatório). O ajuste entra no total da fatura, no em aberto e no saldo do mês seguinte; o **motivo aparece para o cliente** no texto da cobrança e na página da fatura (ex.: "- Saldo de dezembro - R$ 150,00").
2. Errou: lance outro ajuste com o valor contrário (não há "apagar"; fica o histórico).
3. O ajuste não é faturamento do mês: o "faturado" do fechamento, o resultado por van e os relatórios continuam só com os serviços. Em "maiores faturas" (Relatórios › Clientes) a fatura aparece com o ajuste.
4. Desconto maior que os serviços (serviço cancelado depois do desconto): a fatura fica em R$ 0, sem erro.
5. Mês fechado não aceita ajuste (reabrir o mês antes).
Limite: o ajuste se lança na tela de uma fatura que já existe; quem ficou devendo dezembro e não tiver atendimento em janeiro ainda não aparece na lista de faturas (o banco já cria a fatura pelo ajuste; falta um botão na ficha do cliente, se precisar).
Se estiver errado: `web/src/componentes/AjustesFatura.tsx`, `web/src/lib/cobranca.ts`; regras na migration 0085.
Situação: aguardando Thábata

## Resolvidas

