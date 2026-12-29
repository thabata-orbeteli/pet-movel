# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Tarefas

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U127 | em andamento 2026-12-29 03:28 | — | Opus | Agenda: "Editar" separado de "Cancelar ou reagendar" (Thábata 29/12). **Já está quase pronto na branch `previa/cancelar-quinzena`; não refazer.** Prévia aprovada e publicação autorizada por ela (28/12, 22h40), com tudo testado. Regra: "Editar" = van, pets, serviços, horário, endereço, observação (sem data); "Cancelar ou reagendar" = Cancelar esta data / Reagendar esta data / Cancelar e alterar a quinzena (só quinzenal; a quinzena passa a contar da data escolhida). Falta: trazer a main para a branch; teste pgTAP de `mudar_quinzena` (dia já trocado de van sai; dias anteriores ficam; van e posição nas datas novas; recusas); teste da tela para alterar a quinzena; trocar "Observação só deste dia" por "somente desta data"; atualizar "Agenda e recorrência" e o item "Agenda" (Cancelar/Reagendar ou editar) em `requisitos.md`. | Suítes do front e do banco verdes; telas iguais à prévia aprovada (`previas/cancelar-quinzena/v3-tres-opcoes.png` e `v2-*.png`; os nomes ficaram mais curtos depois dos prints, valem os da branch), conferidas no celular e no computador; migration com número maior que a última da main, publicada antes da tela; publicado e prints enviados à Thábata. Teste vermelho: não publicar e avisar |
