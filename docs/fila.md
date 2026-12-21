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
| U80 | bloqueada: esperando a Thábata escolher A, B ou C | — | Sonnet | **Despesas**: layout das abas A pagar/Lançadas conforme a opção (A, B ou C) que a Thábata escolher | Opção escolhida aplicada; build sem erro |

## Logística, fatura do cartão e requisitos (Thábata 21/12)

Rodar **em ordem: U82 → U81 → U83 → U84 → U85 → U86 → U87 → U88**, um item por vez. Detalhes completos de cada item em `docs/fila-21-12.md` (copiado de `fila/fila-21-12-processos-carlos.md` nos arquivos do projeto). Rota no GPS não entra (cada atendimento já tem o botão de GPS). Nada muda sozinho: tudo é sugestão que o Carlos aceita ou ignora.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U81 | em andamento 2026-12-21 20:37 | — | Sonnet | **Fatura do cartão em PDF**: o campo de Contabilidade › Fatura do cartão aceita .pdf além do .xlsx; ler com pdf.js no navegador, montar Data/Descrição/Valor/C/D e abrir a conferência de hoje; soma tem que bater com o total do PDF. Sem teto do cartão. Ver `docs/fila-21-12.md` | PDF de exemplo vira as mesmas linhas da planilha gabarito; build e testes verdes |
| U83 | pendente | U81 | Haiku | **Requisitos**: registrar em `docs/requisitos.md` (e nas cópias) o fluxo antigo do Carlos, as métricas de tempo de 21/12 (estimativa da Thábata) e as decisões de 21/12. Ver `docs/fila-21-12.md` | Requisitos atualizados nas cópias |
| U84 | pendente | U83 | Haiku | **Menu, fase 1: só nomes**: trocar só textos visíveis aprovados em 21/12 (Painel: "Resumo do mês", "Falta resolver", "Serviços mais feitos"; Relatórios › Mês: "Serviços mais feitos", "Entradas e saídas", "Multas"; colunas "Atendimentos" e "Impostos"; Financeiro: "Contabilidade" → "Cartão e banco", aba "Para o contador"). Rotas, cálculos, banco e nomes no código não mudam. Lista completa e o que fica igual em `docs/fila-21-12.md` | Nenhum texto antigo nas telas (grep); testes e build verdes |
| U85 | pendente | U84 | Haiku | **Padrão de telas (documentação)**: criar `docs/padrao-telas.md` com a proposta de skill "padrao-telas-pet-movel" (princípios, menu, regra de nomes, molde de relatório, botões/abas/rolagem, Studio × produto, como entregar) e acrescentar em `CLAUDE.md`, na lista "Leia antes de qualquer tarefa": "5. `docs/padrao-telas.md` — padrão de telas, relatórios e nomes (vale para toda tela nova ou alterada)". Fontes em `docs/fila-21-12.md` | Arquivo criado e apontado no CLAUDE.md; sem mudança de código |
| U86 | pendente | U85 | Sonnet | **Menu, fase 2: Relatórios em 4 abas** (Atendimentos, Clientes, Dinheiro, Equipe), sem repetidos. **Prévia primeiro:** montar antes/depois e marcar `bloqueada: esperando ok da Thábata na prévia da fase 2`; só aplicar depois do ok. Rotas e cálculos não mudam. Detalhes em `docs/fila-21-12.md` | Prévia aprovada, aplicado, testes e build verdes |
| U87 | pendente | U86 | Sonnet | **Menu, fase 3: "Cobrar clientes"** (Fechamento + Cobranças, abas A cobrar/Enviadas/Pagas) e **"Metas e previsão"** (Andamento + Próximo mês + Giro). **Prévia primeiro**, como na U86; rotas antigas redirecionam; cálculos não mudam. Detalhes em `docs/fila-21-12.md` | Prévia aprovada, aplicado, testes e build verdes |
| U88 | pendente | U87 | Haiku | **Menu, fase 4: dividir Cadastros** em "Empresa" e "Vans e região"; categorias de gasto em item próprio. **Prévia primeiro**, como na U86; sem mudança de banco. Detalhes em `docs/fila-21-12.md` | Prévia aprovada, aplicado, testes e build verdes |
