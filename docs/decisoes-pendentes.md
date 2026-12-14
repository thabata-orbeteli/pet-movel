# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-193.

## Nível A

## Nível B

## D-193 · B · 2026-12-14 · E-mail da empresa no app (envio)
Dúvida: quem tem e-mail e não tem WhatsApp entra na fila de cobrança/extrato?
Escolhi: não. O e-mail é um botão a mais ao lado do WhatsApp; a fila e as pendências continuam como estão (WhatsApp obrigatório no contato pagador e no prestador). O extrato em imagem (quem recebe por hora) continua só pelo WhatsApp.
Alternativa: aceitar só e-mail na fila e mandar a imagem como anexo.
Se estiver errado: pequeno (filaDeEnvio/filaExtratos e o anexo na função).
Arquivos: web/src/componentes/BotaoEmail.tsx, web/src/paginas/EnviarCobrancas.tsx, web/src/componentes/EnvioExtratos.tsx
Situação: aguardando Thábata
