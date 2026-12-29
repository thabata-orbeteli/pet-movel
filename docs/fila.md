# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Tarefas

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U125 | pendente | — | Opus | Cinco consertos da rodada de 28/12 (Thábata 29/12), numa publicação só; prévia em prints antes e publicar só com o ok dela. (1) Lembretes — FEITO na branch `previa/lembretes`, com o novo texto (sem "Grato", período no lugar do horário), esperando o ok: (`lib/lembretes.ts`): "Amanhã" só quando o dia é mesmo o seguinte ao de hoje; senão, só o dia da semana e a data, também no texto próprio da empresa. (2) Cliente com serviço finalizado sem preço: "Falta pôr preço" em vez de "Pago" (Relatórios › Clientes, planilha, PDF, filtro e contagem de pagos) e de "Em dia" (ficha do cliente). (3) Painel › Dia (`painel/VisaoDia.tsx`): separar caixa não aberto, aberto e fechado. (4) Reservas de férias (`Reservas.tsx`): colunas da tabela coladas no celular e no computador. (5) Extrato da semana: o texto usa as mesmas datas da imagem (domingo só quando houve trabalho nele). | Cada conserto com teste e conferido no navegador, no celular e no computador; prévia enviada à Thábata |
