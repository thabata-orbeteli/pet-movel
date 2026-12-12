# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (12/12) — fazer primeiro

Regra em `docs/requisitos.md` (Clientes → Nota fiscal do cliente; Financeiro → Extrato do banco → Notas do mês). Nada de emissão nem integração com prefeitura.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U37 | pendente | — | Opus | **Saque com destino (extrato):** linha de saque ("SAQUE…") ganha o campo destino, com um ou mais destinos e valor de cada: pagamento de fornecedor ou prestador (liga ao lançamento, como hoje), dinheiro para o caixa de uma van, compra (despesa) ou outro com texto; a soma dos destinos = o valor do saque, e a diferença aparece na conferência. Só admin. Thábata 12/12. | pgTAP: saque dividido em dois destinos soma o valor; van não lê |
| U38 | pendente | — | Opus | **Baixa do cliente pelo extrato:** entrada de cliente (Pix ou depósito em dinheiro) pergunta de qual cliente é e dá baixa na fatura dele (registra o pagamento, origem carlos, na data do movimento); sugere o cliente pelo nome do Pix (contatos e quem paga) e lembra a pessoa para as próximas; depósito em dinheiro pode ser de vários clientes (valor de cada). Não conta de novo na NF: depósito do dinheiro das vans continua fora. Thábata 12/12. | pgTAP: Pix ligado ao cliente vira pagamento da fatura; lembra o pagador; van não lê |
| U39 | pendente | — | Sonnet | **Nome do fornecedor pelo CNPJ:** ao digitar um CNPJ novo (cadastro de fornecedor, "Cadastrar" na fatura do cartão e nas partes de compra dividida), o app consulta a BrasilAPI (`https://brasilapi.com.br/api/cnpj/v1/{cnpj}`, pública, grátis, direto do navegador) e sugere o nome fantasia (ou a razão social) no campo Nome; a pessoa pode trocar. Sem internet ou CNPJ não achado: segue sem sugestão, sem erro. Conferir a CSP (`connect-src`) do PWA. CNPJ de empresa é dado público; CPF nunca é consultado. Thábata 12/12 ("a coluna fornecedor, você não pode sempre pesquisar o nome e colocar?"). | vitest: CNPJ digitado preenche o nome com a resposta simulada; falha da consulta não trava; CPF não consulta; build passa |
| U35 | bloqueada: Thábata confirma com o contador se a nota é por recebimento (regime de caixa) ou por serviço prestado | — | Opus | **Notas do mês:** migration nova em `cliente` com `emite_nf` (padrão false), `nf_documento` (CPF ou CNPJ, só dígitos, validado pelos dígitos verificadores; obrigatório quando `emite_nf`) e `nf_nome`; equipe da van sem acesso (teste). No cadastro do cliente, "Emitir NF: sim/não" com os campos. Na tela Extrato do banco, abaixo do "Valor da NF de serviços", o quadro "Notas do mês": uma linha por cliente marcado com pagamento no mês (nome, CPF/CNPJ formatado, valor) e a nota sem tomador com o restante; aviso se as individuais passarem do total; copiar e baixar .xlsx. | pgTAP: dois clientes marcados (um PF, um PJ) + nota sem tomador = valor da NF; CPF/CNPJ inválido recusado; van não lê os campos; testes e build passam |

## Pedidos da Thábata (10/12, tarde) — fazer primeiro

Respostas às decisões D-154, D-155, D-156 e D-160 (todas aprovadas) com pedidos novos. Regras já em `docs/requisitos.md` (Financeiro → Extrato do banco, Retirada do sócio, Giro da empresa, Cartões). Dados reais (CPF, CNPJ, endereço, nomes, número do último recibo) **não entram no repositório**: o Carlos digita no sistema. Detalhes não ditos = decisão nível B.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U34 | pendente | U33 | Opus | **Recibo de distribuição de lucros (PDF):** por sócio e mês, com a distribuição confirmada (> 0), no modelo de `docs/requisitos.md` (Retirada do sócio → Recibo); referência visual: os recibos de outubro e de novembro (este assinado pelo gov.br) em `/mnt/project-files/recibos/` (tem dados reais: usar só o layout, nada dele entra no repositório). Dados da empresa (razão social, CNPJ, endereço, cidade do recibo) dos dados da empresa (campos novos se faltar). Número sequencial por empresa, guardado no recibo; o primeiro número é digitado pelo Carlos (continua a numeração de papel). Valor por extenso em reais e centavos (função testada). Baixar o PDF na aba Previsão (Retirada do sócio) e em "Pagamentos do mês para o contador". Gerar de novo o mesmo mês reusa o número; valor mudou = recibo novo com aviso. | Teste do valor por extenso e do número; testes e build passam |

## Pedidos da Thábata (04/12, noite) — fazer primeiro

Regras que valem já (levar para `docs/requisitos.md` ao fazer). Detalhes não ditos pela Thábata = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U14 | bloqueada: Thábata vai analisar com o Carlos | — | Opus | **Aba Manutenção para os motoristas:** itens de manutenção com dias programados (ex.: calibrar pneu toda segunda); frequência sempre por dia (dia da semana ou a cada N dias), sem quilometragem (Thábata 11/12), o motorista dá check no celular da van; item não feito vai para as pendências do Carlos (sino). Definir com o Carlos: lista de itens, frequência de cada um, quem dá o check, o que acontece se não fizer. | — |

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
