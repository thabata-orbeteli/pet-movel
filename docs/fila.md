# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética; **pular clientes na migração** (Thábata 05/12): o script gera primeiro uma planilha de conferência com todos os clientes do Pet Control (nome, pets, último atendimento, casamento com a AGENDA) e as colunas "Importar? (sim/não)" e "Motivo"; ela marca "não" nos clientes com nome errado ou sem uso, e o script, rodado de novo com a planilha, não importa esses clientes nem os pets deles e lista os pulados com o motivo (padrão "migração") num relatório final. Cliente já importado por engano sai pela tela Fase de testes | Testes com amostra passam |

## Ajustes de layout pedidos pela Thábata (20/12)

Rodar **em ordem, um item por vez, sem paralelo**. Não mexer em regra de cálculo nem em banco nestes itens (só tela). Dúvidas de botão e layout: juntar numa mensagem só, no fim do item, antes de aplicar em massa. Fora desta fila: Cyber/segurança (depois); Parceiros, Preços e Histórico já foram publicados (só ajustes que ela pedir).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U73 | feito (thread Ajustar layout, b21ed7f) | — | Haiku | **Barra de rolagem**: auditar as telas e pôr rolagem própria onde a lista é longa (cabeçalho e filtros ficam parados, só a lista rola): Acessos, Preços, Tabelas, Parceiros, Prestadores, Ponto, Cobranças/pendências, Contas a pagar, Previsão e indicadores, Duplas, NF do mês. Usar o mesmo padrão em todas. Dúvidas (tela onde não ficou claro se precisa) vão juntas no fim, sem travar o resto | Todas as telas da lista conferidas; build sem erro; dúvidas listadas no commit/resumo |
| U74 | feito (thread Ajustar layout, 37499d3: componentes Abas/Filtros) | U73 | Haiku | **Menus**: padronizar a barra de menus/abas de todas as telas do admin (mesmo visual, mesma altura, mesmo espaçamento), num componente ou classe só | Todas as barras iguais; build sem erro |
| U75 | feito (prévia aprovada 20/12; aplicando no thread Ajustar layout) | U74 | Sonnet | **Botões — proposta**: propor critério (principal colorido, secundário com contorno, perigoso em vermelho) e montar uma **prévia** (algumas telas de exemplo, antes/depois) para a Thábata ver. **Não aplicar no app.** Ao terminar a prévia, mudar este status para `bloqueada: esperando ok da Thábata na prévia de botões` e avisar onde está a prévia. Depois do ok: aplicar o critério em todas as telas | Prévia entregue e status marcado; após o ok, critério aplicado em todas as telas, build sem erro |
| U76 | feito (thread Ajustar layout, critério de botões aplicado no admin e na van) | U75 | Haiku | **Cadastros**: aplicar o critério de botões aprovado na U75 na aba Cadastros | Aba Cadastros com os botões no critério; build sem erro |
| U77 | feito (3116a19; Tata: só limpar a tela, trava de envio fica) | U74 | Sonnet | **Fechamento**: tirar as travas da tela; mostrar só os cards que têm valor em aberto; ajustar os filtros para combinar com isso | Cards zerados somem; sem travas; filtros funcionando; build sem erro |
| U78 | feito (b21ed7f) | — | Haiku | **Cobranças**: aumentar a área do texto a ser enviado (caixa maior, sem precisar rolar para ler a mensagem inteira) | Caixa maior no computador e no celular; build sem erro |
| U79 | feito (966199a: abre em Por mês, botões à direita) | — | Haiku | **Contas a pagar**: confirmar que a tela abre em "Por mês" e que o botão "Marcar como paga" fica à direita; corrigir o que não estiver assim | As duas coisas conferidas (e corrigidas se preciso); build sem erro |
| U80 | feita (a Thábata escolheu A em 20/12: abas sublinhadas, componente Abas; já publicado) | — | Sonnet | **Despesas**: layout das abas A pagar/Lançadas conforme a opção (A, B ou C) que a Thábata escolher | Opção escolhida aplicada; build sem erro |

## Logística, fatura do cartão e requisitos (Thábata 21/12)

Rodar **em ordem** um item por vez. Detalhes completos de cada item em `docs/fila-21-12.md` (copiado de `fila/fila-21-12-processos-carlos.md` nos arquivos do projeto). Rota no GPS não entra (cada atendimento já tem o botão de GPS). Nada muda sozinho: tudo é sugestão que o Carlos aceita ou ignora.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U117 | bloqueada: falta só o ok final da Thábata em 3 e 4 (23/12) — já decidido: "Agora nas vans" → "Ao vivo"; "Falta resolver hoje" → "Para fazer hoje"; Mês com comparação até o mesmo dia + previsão de fechamento | — | Opus | **Painel em 3 visões fixas** (Dia, Semana, Mês), conforme a prévia aprovada em 23/12 (`/mnt/project-files/propostas/painel-visoes.html`): Dia = vans com linha do tempo de cada pet e atraso, quadro de ações de hoje, Fim do dia; Semana = Vagas da semana (van × dia contra o limite) e Para encaixar; Mês = Resumo do mês com comparação, A receber, quadro de clientes; Resultado por van, Serviços mais feitos e Equipe viram links para Relatórios. Abre sempre em Dia. Nomes e métricas: os que ela escolher. Fora desta tarefa (segunda etapa): alertas de exceção, aviso "a caminho", mapa por GPS | Prévia conferida; testes e build sem erro; publicado |
| U118 | bloqueada: esperando a Thábata escolher (thread da fila, 23/12) | — | Haiku | **Faixa do CNPJ (Caixa da van)**: trocar "Peça a nota no CNPJ … · Razão social" por "Nota fiscal no CNPJ <número>" com Copiar; razão social sai ou fica conforme a escolha dela | Texto novo; testes e build sem erro |
| U119 | bloqueada: esperando a Thábata escolher o fluxo (thread da fila, 23/12) | — | Sonnet | **Foto antes do banho (van)**: registrar pulga, carrapato, ferida etc. com foto desde o "No local", sem esperar o Finalizar; marcadores rápidos; foto do fim continua opcional. Fluxo conforme a escolha dela | Fluxo escolhido aplicado; equipe nunca vê preço; testes e build sem erro |
| U120 | bloqueada: esperando a Thábata escolher as respostas (thread da fila, 23/12) | — | Sonnet | **Suporte da van × Carlos simplificado**: pedido "Mandar descer" com som e tela piscando em qualquer tela do admin, sem botão "Ligar o som"; 2 ou 3 respostas prontas; o aviso fecha quando o Carlos responde (hoje só fecha com o próximo toque da van e o "Cliente demorando" reabre como "espera") | Aviso some ao responder; testes e build sem erro |
