# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (04/12, noite) — fazer primeiro

Regras que valem já (levar para `docs/requisitos.md` ao fazer). Detalhes não ditos pela Thábata = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U10 | pendente | — | Opus | **Licenciamento e multas das vans.** Na tela das vans (cadastro), cada van ganha "vencimento do licenciamento" (data). Multas: tabela nova `multa_van` (van, data e hora da infração, local, descrição/auto, valor, vencimento, pago em, observação, foto opcional do auto no Storage), lista por van com "Marcar como paga". Avisos no sino: licenciamento 30 dias e 7 dias antes do vencimento; multa não paga 7 dias antes e no dia do vencimento (um aviso por marco, sem duplicar; gerados por função chamada ao abrir o Planejamento ou pelo cron já existente, o que for mais simples). Só administrador (a van não vê multas). pgTAP: permissões, avisos sem duplicar. | Carlos cadastra vencimento e multas, vê os avisos no sino; testes passam |
| U11 | pendente | U10 | Opus | **Relatório "Multas × motorista"** em Relatórios: multas do mês (pela data da infração) com data e hora, van, local, valor, situação e **quem era o motorista na escala daquela van naquele dia** (e o profissional); sem escala = "ninguém na escala". Baixa em .xlsx. Só administrador. pgTAP com escala de 2 vans. | Relatório mostra o motorista do dia de cada multa; testes passam |
| U12 | pendente | — | Opus (revisão Opus: caixa) | **Caixa da van: "Dinheiro do Carlos".** Entrada nova no caixa (além de "Recebi" de cliente): dinheiro que o Carlos deixou na van (troco, emergência). Na van, botão **"Carlos deixou"** com valor e observação opcional; o Carlos também lança em Caixas do dia. Soma no saldo do dia como entrada, não é faturamento nem recebimento de cliente (fora do resultado e das faturas; no fluxo de caixa não entra, é dinheiro da própria empresa mudando de lugar). Funciona sem sinal (fila da van). Tipo novo no enum `tipo_movimento` (migration nova), saldo e fechamento recalculados com ele; pgTAP do saldo. | Van e Carlos lançam, o saldo do caixa soma, nada muda no resultado; testes passam |
| U13 | pendente | — | Opus | **Botão "Pedir zona azul" no app da van.** Em cada atendimento (perto do endereço), um botão que manda um aviso ao sino do Carlos: "Van 1 pede zona azul · Cliente X · endereço · 10:32". Um toque, funciona sem sinal (fila da van), mostra "Pedido enviado" e não repete o pedido do mesmo atendimento por 30 min. O Carlos marca como visto quando ativar. pgTAP: van só pede para atendimento da própria van. | Toque na van vira aviso no sino; testes passam |
| U14 | bloqueada: Thábata vai analisar com o Carlos | — | Opus | **Aba Manutenção para os motoristas:** itens de manutenção com dias programados (ex.: calibrar pneu toda segunda, óleo a cada X), o motorista dá check no celular da van; item não feito vai para as pendências do Carlos (sino). Definir com o Carlos: lista de itens, frequência de cada um, quem dá o check, o que acontece se não fizer. | — |
| U15 | bloqueada: aguardando a Thábata dizer o que é o "procedimento" | — | Opus | **Excluir procedimento (fase de testes).** Opções perguntadas: serviço do cadastro, serviço lançado num atendimento, ou "Apagar dados de teste" de uma vez antes do uso real. | — |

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
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
