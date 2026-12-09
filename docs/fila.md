# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (09/12) — aba Previsão e contas a pagar

Regras já escritas em `docs/requisitos.md` (Financeiro → "Contas a pagar, cartão e notas fiscais" e "Meta, retirada e capital de giro"; Relatórios → aba "Previsão" e itens seguintes). Valores reais (retirada, pró-labore) não entram no repositório: o Carlos digita no sistema. Detalhes não ditos = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U22 | em andamento 2026-12-09 18:18 | — | Sonnet | **Categorias novas de despesa:** migration que renomeia/divide as categorias atuais para a lista nova dos requisitos (Laços/bandanas/toalhas → Toalhas + Laços e bandanas; Manutenção → Mecânica + Manutenção e equipamentos; Rastreador entra em Sistemas e telefone; novas: Água e limpeza, Tarifas e financiamento, Multas e licenciamento). Lançamentos existentes ficam na categoria renomeada; a antiga que sobra é desativada, não apagada. Seed atualizado. | Lista nova nas telas; lançamentos antigos preservados; testes passam |
| U23 | pendente | U22 | Opus | **Contas a pagar:** vencimento, pago em, forma, fornecedor e NF no lançamento; cadastros Fornecedores e Contas fixas; job do dia 1 que cria as contas fixas do mês; avisos no sino (3 dias antes e no dia); tela "Contas a pagar" com "Marcar como paga" (livre em mês fechado); fluxo de caixa pela data do pagamento. Revisão Opus (dinheiro). | Conta fixa gera a conta do mês uma vez só; aviso sem duplicar; fluxo de caixa ignora não pagas; testes passam |
| U24 | pendente | U23 | Opus | **Importar fatura do cartão (.xlsx Data/Descrição/Valor/C-D):** tela de conferência com colunas fornecedor (sugerido; novo é cadastrado na hora com o CNPJ), CNPJ, NF, categoria sugerida (histórico + palavras-chave), parcela lida da descrição, van; salvar tudo numa transação; C vira valor negativo; total vira conta a pagar "Fatura do cartão {mês}"; aviso de fatura do mesmo mês já importada; baixar a fatura conferida em .xlsx para o contador (Data, Descrição, Fornecedor, CNPJ, NF, Categoria, Van, Valor, C/D). A Thábata vai mandar um exemplo da planilha: conferir o formato quando chegar. Amostra sintética em `scripts/amostras/`. | Importação da amostra bate D − C com o total; pagar a fatura não duplica despesa; testes passam |
| U25 | pendente | — | Opus | **Meta do mês e acompanhamento** (aba "Previsão" em Relatórios): dias úteis (seg–sáb sem feriado nacional/estadual), custo por dia útil sugerido pelos meses fechados e editável, meta calculada ou digitada (tabela `meta_mes`), meta por dia e por van, tabela dia × van com faturado × meta × diferença, dia não útil = "a mais", acumulado e projeção; cartão "Ontem: faturado × meta" no Planejamento (só administrador). | Contas conferidas com caso de teste (mês com 4 e com 5 sábados, feriado); van não lê meta; testes passam |
| U26 | pendente | U22 | Opus | **Indicadores, histórico de 12 meses e despesas por categoria** (aba "Previsão"): dias trabalhados com fração, procedimentos, faturamento e custo por dia e por procedimento, ticket médio, lucro por procedimento, dias perdidos por van, faturamento por dia da semana; 12 meses lado a lado com média; despesas por categoria com % e média; .xlsx. | Valores batem com caso de teste; exportação funciona; testes passam |
| U27 | pendente | — | Opus | **Retirada do sócio e Capital Pet:** retirada padrão e pró-labore em dados da empresa (só administrador); sugestão do mês (padrão ou resultado, se menor; zero se negativo); confirmação "Peguei isso"/valor digitado; pró-labore × distribuição; Capital Pet mês a mês e acumulado; retirada dividida pelas vans no resultado por van; retirada no fluxo de caixa. Revisão Opus. | Van não lê nada disso; caso de teste com mês abaixo do padrão; testes passam |
| U28 | pendente | U23 | Sonnet | **Pagamentos do mês para o contador:** relatório e .xlsx por data de pagamento (data, fornecedor, CNPJ, descrição, categoria, forma, valor, NF), com fatura do cartão e prestadores pagos; linha sem NF destacada. | Exportação abre e soma; testes passam |
| U29 | pendente | U25, U23 | Opus | **Previsão do próximo mês:** faturamento esperado pela agenda projetada × preço vigente, contra a meta do próximo mês, e contas a pagar já conhecidas (fixas e fatura). | Caso de teste confere; testes passam |
| U30 | bloqueada: começar em janeiro, depois de um mês de lançamentos reais (Thábata 09/12) | U23, U27 | Opus | **Giro da empresa:** saldo da conta digitado no fechamento + a receber − a pagar (contas e fatura não pagas, semanas em aberto, multas em aberto); variação contra o mês anterior. | — |

## Pedidos da Thábata (04/12, noite) — fazer primeiro

Regras que valem já (levar para `docs/requisitos.md` ao fazer). Detalhes não ditos pela Thábata = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U21 | pendente | — | Sonnet | **Lista suspensa sempre que possível** (Thábata 09/12): trocar por `ListaBusca` as escolhas em botões das telas do Carlos e do financeiro (porte e espécie no pet e em Preços, sexo, forma de cobrança, forma de pagamento em Despesas/Pagamento semanal, perfil em Acessos, etc.). Fica em botão: app da van (um toque), sim/não e ações. | Nenhuma escolha de cadastro/lista fixa em botões fora da van; testes passam |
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
