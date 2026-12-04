# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Respostas da Thábata nas decisões (04/12, tarde) — fazer primeiro

Os textos completos estão em `docs/decisoes-pendentes.md` (cada tarefa tira a sua decisão de lá e leva a regra para `docs/requisitos.md`).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U01 | em andamento 2026-12-04 12:40 | S09 | Opus + revisão | **D-123 item 2:** o ajuste à mão do Carlos na semana do prestador (campo "ajuste", com motivo) **entra na NF do mês e no resultado**, como o extra (na van escolhida para o extra ou na van da semana). Migration nova em `priv.partes_ganho` (e `congelar_ganho`) e `nf_do_mes`; tela da NF sem o ajuste "ao lado" | pgTAP: ajuste soma na NF e no ganho por van; semanas já pagas sem `vans_ganho` com ajuste refeitas certo; front verde |
| U04 | pendente | — | Sonnet | **D-108 item 2:** "Pararam" com **90 dias** sem atendimento (em vez de 60) em `public.relatorio_clientes`; só a lista do relatório, o cadastro não muda | pgTAP com 89 e 91 dias |
| U05 | pendente | — | Opus | **D-092:** o botão "Problema" na finalização só libera depois de escrever o recado (tela da van) e o banco recusa problema sem recado (`finalizar_atendimento`/recado_problema; toque offline já gravado sem recado: guardar e avisar, não perder) | pgTAP: problema sem recado recusado; teste da tela |
| U06 | pendente | — | Sonnet | **D-044:** "Conferir e fechar" do caixa sem pedir o dinheiro contado: mostra o saldo calculado e fecha (reposição da emergência e observação continuam opcionais) | Teste da tela; build |
| U07 | pendente | U01, U02, U03, U04, U05, U06 | Sonnet | Levar para `docs/requisitos.md` a regra das decisões **aprovadas** (D-124, D-120, D-118, D-117, D-116, D-113, D-111, D-109, D-107, D-105, D-104 e as demais com "aprovada") e tirá-las de `docs/decisoes-pendentes.md` | Arquivo de decisões só com o que ainda espera resposta |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| R83 | pendente | — | Sonnet | **A6:** feriados municipais de 2027 (pesquisados em 04/12 a pedido da Thábata; fonte: calendário de feriados do TJSP de 2024 publicado pela OAB SP, com as datas fixas por lei e Corpus Christi móvel). Cadastrar como `municipal` com a cidade: **Santo André** 08/04/2027 (qui) Aniversário da cidade e 27/05/2027 (qui) Corpus Christi; **São Caetano do Sul** 27/05/2027 (qui) Corpus Christi e 28/07/2027 (qua) Aniversário/Fundação da cidade; **São Bernardo do Campo** 27/05/2027 (qui) Corpus Christi e 20/08/2027 (sex) Aniversário da cidade. A Sexta-feira Santa (26/03) e a Consciência Negra (20/11) já estão no seed como nacionais. Migration nova (o seed das datas fica igual) ou seed, como for o padrão do projeto; aviso no planejamento já existe para feriado. | Feriados cadastrados (pgTAP conferindo as 7 linhas) e aviso no planejamento |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
