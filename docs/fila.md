# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Respostas da Thábata (04/12) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| S06 | em andamento 2026-12-04 12:19 | — | Opus | **D-115.3:** não registrar no histórico de alterações os toques da van (`atendimento_evento`; ficam no atendimento) e guardar o histórico por **1 ano** (apagar o mais antigo num agendamento diário) | pgTAP: toque não gera linha no log; linha com mais de 1 ano some na limpeza; a limpeza não apaga nada mais novo |
| S09 | em andamento 2026-12-04 12:20 | — | Opus + revisão | **D-115.4 (falta no sistema):** a Thábata quer o saldo de quem fica devendo dezembro como "ajuste à mão na fatura de janeiro", mas hoje só dá para ajustar o valor de um serviço, não a fatura. Migration nova: `fatura_ajuste` (fatura, valor com sinal, motivo obrigatório, quem e quando; só admin; `preparar_tabela`, `politica_admin`, `fk_empresa`; recusa em mês fechado) somado ao total da fatura em `gerar_faturas` e no em aberto; aparece no texto da cobrança ("Ajuste: saldo de dezembro · R$ …"), na página pública e na tela da fatura do cliente ("Ajuste na fatura", com motivo). A van nunca lê | pgTAP: ajuste soma no total e no em aberto, sai no mês seguinte como saldo; sem motivo recusa; mês fechado recusa; van e anon não leem. Teste de componente da tela e do texto da cobrança |
| S08 | pendente | — | Opus | **Limpeza (da revisão da S03):** `congelado.vans`/`vans_base` (`priv.congelar_vans`, `priv.repartir_semana`, `priv.prestadores_van`, `priv.partes_pago`) e as funções de vales da R63 (`partes_vales`, `vales_congelados`, `congelar_vales`, `vales_pagos_van`, `vales_sem_pagamento`) não são mais lidos pelo resultado; conferir quem ainda usa (fluxo de caixa, faturamento_prestadores_van) e tirar o que sobrou, sem mudar nenhum valor | Suíte verde; nenhum resultado muda |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| R83 | bloqueada: datas confirmadas pelo Carlos | — | Sonnet | **A6:** feriados municipais de São Bernardo do Campo, Santo André e São Caetano do Sul de 2027 (não inventar datas) | Feriados cadastrados e aviso no planejamento |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
