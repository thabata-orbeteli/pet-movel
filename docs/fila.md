# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (12/12) — fazer primeiro

Regra em `docs/requisitos.md` (Clientes → Nota fiscal do cliente; Financeiro → Extrato do banco → Notas do mês). Nada de emissão nem integração com prefeitura.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U35 | em andamento 2026-12-15 18:27 | — | Opus | **Notas fiscais do mês** (`docs/requisitos.md` → Relatórios → Notas fiscais do mês; competência, contadora 15/12): em Relatórios, ao lado de "Pagamentos do mês para o contador", só admin. Total = faturamento dos atendimentos finalizados no mês (mesma conta dos Números gerais, sem ajustes). Uma linha por cliente marcado (`cliente_nf.emite_nf`, U60) com serviços finalizados no mês (nome, CPF/CNPJ formatado, valor; aviso "sem CPF" quando faltar) e a nota sem tomador com o restante; copiar e baixar .xlsx. Na tela Extrato do banco, o "Valor da NF de serviços" passa a mostrar esse total (com link para o relatório) em vez de clientes no banco + dinheiro das vans. | pgTAP: dois clientes marcados (um PF, um PJ) + nota sem tomador = faturamento do mês; atendimento não pago conta; ajuste de fatura não conta; marcado sem CPF aparece com aviso; testes e build passam |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética; **pular clientes na migração** (Thábata 05/12): o script gera primeiro uma planilha de conferência com todos os clientes do Pet Control (nome, pets, último atendimento, casamento com a AGENDA) e as colunas "Importar? (sim/não)" e "Motivo"; ela marca "não" nos clientes com nome errado ou sem uso, e o script, rodado de novo com a planilha, não importa esses clientes nem os pets deles e lista os pulados com o motivo (padrão "migração") num relatório final. Cliente já importado por engano sai pela tela Fase de testes | Testes com amostra passam |
