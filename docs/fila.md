# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (04/12, noite) — fazer primeiro

Regras que valem já (levar para `docs/requisitos.md` ao fazer). Detalhes não ditos pela Thábata = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U17 | em andamento 2026-12-09 15:30 | — | Opus | **Caixa da van: "Reforço de caixa" e "Conferi o caixa"** (Thábata 09/12, respostas às D-131 a D-137: aprovadas D-131, D-133, D-136, D-137; D-135 aprovada com estas trocas; D-134 aprovada (teto de R$ 1.000 pela van)). (1) Trocar o nome "Carlos deixou" por **"Reforço de caixa"** em tudo que o usuário vê (botão da van, Caixas do dia, lista de movimentos, resumo, "Não aceitas", avisos e relatórios); nomes no banco podem ficar. (2) O começo do caixa aparece como "sobrou do dia anterior" + "reforço de caixa". (3) **"Conferi o caixa"** na van, no fim do dia: mostra o saldo calculado; "Bate" grava a confirmação; "Não bate" pede o valor contado e manda ao sino do Carlos a diferença. Funciona sem sinal (fila). Em Caixas do dia, cada caixa mostra "equipe conferiu às HH:MM" ou a diferença; o "Conferir e fechar" do Carlos continua igual (D-127) e mostra a confirmação da equipe. Detalhes não ditos = decisão nível B. Regras já em `docs/requisitos.md` (Caixa da van). | pgTAP: van grava a confirmação só no caixa da própria van; diferença gera aviso; vitest das telas; build passa |
| U14 | bloqueada: Thábata vai analisar com o Carlos | — | Opus | **Aba Manutenção para os motoristas:** itens de manutenção com dias programados (ex.: calibrar pneu toda segunda, óleo a cada X), o motorista dá check no celular da van; item não feito vai para as pendências do Carlos (sino). Definir com o Carlos: lista de itens, frequência de cada um, quem dá o check, o que acontece se não fizer. | — |

## Respostas da Thábata nas decisões (04/12, tarde) — fazer primeiro

Os textos completos estão em `docs/decisoes-pendentes.md` (cada tarefa tira a sua decisão de lá e leva a regra para `docs/requisitos.md`).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética; **pular clientes na migração** (Thábata 05/12): o script gera primeiro uma planilha de conferência com todos os clientes do Pet Control (nome, pets, último atendimento, casamento com a AGENDA) e as colunas "Importar? (sim/não)" e "Motivo"; ela marca "não" nos clientes com nome errado ou sem uso, e o script, rodado de novo com a planilha, não importa esses clientes nem os pets deles e lista os pulados com o motivo (padrão "migração") num relatório final. Cliente já importado por engano sai pela tela Fase de testes | Testes com amostra passam |
