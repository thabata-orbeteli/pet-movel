# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-138.

## Nível A

## Nível B

## D-138 · B · 2026-12-09 · U17 Suprimento e Conferi o caixa
Dúvida: o nome novo e os detalhes do "Conferi o caixa" que o pedido não diz.
Escolhi: (o nome "Suprimento" e o teto de R$ 500 são da Thábata; o tipo no banco continua `dinheiro_carlos`.) "Conferi o caixa" fica sempre visível no caixa aberto: "Bate" manda o saldo que a tela mostra; "Não bate" pede primeiro para conferir se falta lançamento ("Falta lançamento" volta para o caixa; "Está tudo lançado" pede quanto tem na van). O banco compara com o saldo calculado na hora (negativo conta como R$ 0) e, se não bater, manda ao sino "contou R$ X, o sistema calculou R$ Y (falta/sobra de R$ Z)". Pode conferir de novo: vale a última, e cada conferência diferente gera um aviso. Com o caixa já fechado pelo Carlos, a conferência é guardada do mesmo jeito. Não trava o "Conferir e fechar" do Carlos (D-127 fica): ele vê "Equipe conferiu às HH:MM: bateu" ou a diferença em Caixas do dia.
Alternativa: o Carlos só fechar depois de a equipe conferir.
Se estiver errado: textos na tela (barato); travar o fechamento = uma condição em `fechar_caixa` (migration nova).
Arquivos: supabase/migrations/20261209000107_conferi_o_caixa.sql, supabase/tests/database/092_conferi_o_caixa.test.sql, web/src/paginas/VanCaixa.tsx, web/src/paginas/CaixasDoDia.tsx
Situação: aguardando Thábata

## Resolvidas

