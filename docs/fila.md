# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (12/12) — fazer primeiro

Regra em `docs/requisitos.md` (Clientes → Nota fiscal do cliente; Financeiro → Extrato do banco → Notas do mês). Nada de emissão nem integração com prefeitura.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U35 | bloqueada: Thábata confirma com o contador se a nota é por recebimento (regime de caixa) ou por serviço prestado | — | Opus | **Notas do mês:** migration nova em `cliente` com `emite_nf` (padrão false), `nf_documento` (CPF ou CNPJ, só dígitos, validado pelos dígitos verificadores; obrigatório quando `emite_nf`) e `nf_nome`; equipe da van sem acesso (teste). No cadastro do cliente, "Emitir NF: sim/não" com os campos. Na tela Extrato do banco, abaixo do "Valor da NF de serviços", o quadro "Notas do mês": uma linha por cliente marcado com pagamento no mês (nome, CPF/CNPJ formatado, valor) e a nota sem tomador com o restante; aviso se as individuais passarem do total; copiar e baixar .xlsx. | pgTAP: dois clientes marcados (um PF, um PJ) + nota sem tomador = valor da NF; CPF/CNPJ inválido recusado; van não lê os campos; testes e build passam |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética; **pular clientes na migração** (Thábata 05/12): o script gera primeiro uma planilha de conferência com todos os clientes do Pet Control (nome, pets, último atendimento, casamento com a AGENDA) e as colunas "Importar? (sim/não)" e "Motivo"; ela marca "não" nos clientes com nome errado ou sem uso, e o script, rodado de novo com a planilha, não importa esses clientes nem os pets deles e lista os pulados com o motivo (padrão "migração") num relatório final. Cliente já importado por engano sai pela tela Fase de testes | Testes com amostra passam |
