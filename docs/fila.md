# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| R76 | bloqueada: decisão da Thábata (D-115.1) | — | Opus | **A3:** "G por padrão" do pet é gravado e nada o usa (sugestão: a finalização da van já vem com o G marcado, podendo desmarcar) | pgTAP: a van lê só o sim/não do pet dela; teste da finalização |
| R77 | bloqueada: decisão da Thábata (D-115.2) | — | Opus | **A5:** hidratação e G feitos por banhista não geram comissão (no seed só o tosador tem liberação), sem aviso: liberar às banhistas e avisar o Carlos quando a pessoa da escala não tem a comissão liberada | pgTAP do aviso; seed com as liberações |
| R82 | bloqueada: decisão da Thábata (D-115.3) | — | Opus | **A10:** `log_alteracao` é 76% do crescimento do banco: não auditar `atendimento_evento` e definir retenção do log | Bytes por atendimento menores; regra registrada |
| R83 | bloqueada: datas confirmadas pelo Carlos | — | Sonnet | **A6:** feriados municipais de São Bernardo do Campo, Santo André e São Caetano do Sul de 2027 (não inventar datas) | Feriados cadastrados e aviso no planejamento |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
