# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-194.

## Nível A

## Nível B

## D-193 · B · 2026-12-14 · E-mail da empresa no app (envio)
Dúvida: quem tem e-mail e não tem WhatsApp entra na fila de cobrança/extrato?
Escolhi: não. O e-mail é um botão a mais ao lado do WhatsApp; a fila e as pendências continuam como estão (WhatsApp obrigatório no contato pagador e no prestador). O extrato em imagem (quem recebe por hora) continua só pelo WhatsApp.
Alternativa: aceitar só e-mail na fila e mandar a imagem como anexo.
Se estiver errado: pequeno (filaDeEnvio/filaExtratos e o anexo na função).
Arquivos: web/src/componentes/BotaoEmail.tsx, web/src/paginas/EnviarCobrancas.tsx, web/src/componentes/EnvioExtratos.tsx
Situação: aguardando Thábata

## D-194 · B · 2026-12-14 · Mensal sem dia fixo: quando entra e quando fica atrasado
Dúvida: "cerca de um mês depois do último banho" é quando, exatamente, e quando o cliente conta como atrasado?
Escolhi: a vez = um mês depois do último atendimento não cancelado (um encaixe já marcado no futuro também conta). Entra na lista 7 dias antes da vez, para o Carlos planejar a semana; depois da vez sem ação, "Atrasado desde …". "Pular este mês" = volta um mês depois da vez (ou de hoje, se já atrasado). Na importação dos roxos, a vez sai da data anotada na agenda + 1 mês, empurrada até 01/01/2027.
Alternativa: entrar só no dia da vez (sem os 7 dias), ou contar só atendimento finalizado.
Se estiver errado: pequeno (o número 7 e a regra ficam em mensais_a_encaixar/mensal_vence, migration 0179).
Arquivos: supabase/migrations/20261214000179_cliente_mensal.sql, web/src/paginas/AEncaixar.tsx, web/src/componentes/AgendaFixa.tsx
Situação: aguardando Thábata
