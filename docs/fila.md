# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Respostas da Thábata (04/12) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| S04 | em andamento 2026-12-04 12:15 | — | Opus | **D-115.1:** tirar o "G por padrão" da ficha do pet (tela, funções e o que a van lê). A equipe marca o G na finalização; o Carlos inclui o G depois pelo "Corrigir serviços" (conferir que dá; se não der, fazer) | pgTAP: a van não lê mais o campo; teste de componente da ficha sem o campo; "Corrigir serviços" inclui G |
| S05 | pendente | — | Opus | **D-115.2:** a liberação de G e de hidratação é por pessoa (Prestadores › comissões liberadas; o Carlos decide). No seed: G liberado para Angélica, Larissa e Tamires (as banhistas que recebem G na planilha de novembro) e hidratação só para o tosador. Aviso ao Carlos quando a pessoa da escala fizer G ou hidratação sem a comissão liberada (uma vez por atendimento) | pgTAP do aviso; seed com as liberações |
| S06 | pendente | — | Opus | **D-115.3:** não registrar no histórico de alterações os toques da van (`atendimento_evento`; ficam no atendimento) e guardar o histórico por **1 ano** (apagar o mais antigo num agendamento diário) | pgTAP: toque não gera linha no log; linha com mais de 1 ano some na limpeza; a limpeza não apaga nada mais novo |
| S08 | pendente | — | Opus | **Limpeza (da revisão da S03):** `congelado.vans`/`vans_base` (`priv.congelar_vans`, `priv.repartir_semana`, `priv.prestadores_van`, `priv.partes_pago`) e as funções de vales da R63 (`partes_vales`, `vales_congelados`, `congelar_vales`, `vales_pagos_van`, `vales_sem_pagamento`) não são mais lidos pelo resultado; conferir quem ainda usa (fluxo de caixa, faturamento_prestadores_van) e tirar o que sobrou, sem mudar nenhum valor | Suíte verde; nenhum resultado muda |
| S07 | pendente | — | Sonnet | **D-112:** backup guardado por **90 dias** (`retention-days: 90`). O workflow confere o espaço de artefatos do repositório (limite do GitHub Free: 500 MB somados) e avisa no log quando passar de 80%; se acontecer, registrar nível B propondo diárias por 30 dias e uma por semana até 90. **D-115.4 e 115.5** em `docs/requisitos.md` e `docs/publicacao.md`: o saldo de quem fica devendo dezembro entra como ajuste à mão na fatura de janeiro (sem campo de saldo inicial); lançar no sistema a partir de janeiro e fechar janeiro pelo sistema no começo de fevereiro | Workflow válido; documentos atualizados |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| R83 | bloqueada: datas confirmadas pelo Carlos | — | Sonnet | **A6:** feriados municipais de São Bernardo do Campo, Santo André e São Caetano do Sul de 2027 (não inventar datas) | Feriados cadastrados e aviso no planejamento |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
