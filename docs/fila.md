# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (13/12) — fazer primeiro

Regras em `docs/requisitos.md` (Clientes → Complexo de condomínios, Condomínio de casas e Bairros atendidos; Relatórios → Clientes). Pedido aprovado pela Thábata; detalhes não ditos = decisão nível B.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U52 | em andamento 2026-12-13 15:27 | — | Sonnet | **Complexo de condomínios nos relatórios:** migration nova com `condominio.complexo text` (opcional; vazio vira null; sem tabela nova). Na mesma migration, preencher só onde está vazio, pelo nome: contém "domo" → `Domo`; contém "royale" → `Royale`; contém "espa" e "mica" (Espaço Cerâmica, sem depender de acento) → `Espaço Cerâmica` (o Carlos corrige na tela se algum ficar errado). Em Cadastros › Condomínios, campo "Complexo" com lista suspensa com busca dos complexos já usados na empresa (digitar só nome novo) e a coluna na lista. No relatório de Clientes, "Condomínios com mais clientes" agrupa por `coalesce(complexo, nome)`: uma linha por complexo com o total de clientes e, abaixo, cada condomínio dele com a sua contagem; condomínio sem complexo fica como hoje. Na planilha, colunas Complexo, Condomínio e Clientes. Parada, rota, endereço e demais telas não mudam. | pgTAP: dois condomínios do mesmo complexo somam numa linha com o detalhe e um sem complexo fica sozinho; preenchimento pelo nome não sobrescreve complexo já digitado; testes e build passam |
| U53 | pendente | — | Sonnet | **Bairros atendidos com condomínios e cadastro manual:** a lista em Cadastros › "Bairros atendidos" (hoje montada em `web/src/lib/areas.ts` só pelos clientes ativos) passa a juntar três origens: clientes ativos (como hoje), **condomínios cadastrados** (bairro, cidade e CEP do condomínio, mesmo sem cliente) e **bairros cadastrados à mão**. Migration nova com a tabela `bairro_atendido` (empresa_id, bairro, cidade, cep opcional; com `priv.preparar_tabela`, `priv.politica_admin`, classificada em 010_permissoes como "van não lê" e em `priv.modo_teste_tipo`; único por empresa + bairro e cidade normalizados). Na tela: botão "Cadastrar bairro" (CEP opcional que preenche bairro e cidade pelo ViaCEP, como no cliente; ou digitar), remover só o cadastrado à mão, e em cada linha a origem ("2 clientes · 3 condomínios · cadastrado à mão"). Texto da seção atualizado. O aviso "Bairro novo" no cadastro do cliente considera as três origens. | Testes de `areas.ts`: bairro só de condomínio e só manual entram na lista e tiram o aviso; repetido com acento/maiúscula diferente não duplica; pgTAP: van não lê `bairro_atendido`; testes e build passam |
| U54 | pendente | — | Sonnet | **Torre/Apto servem para condomínio de casas:** sem migration (`cliente.torre` e `cliente.apto` continuam). Trocar os rótulos para "Torre / Quadra" e "Apto / Casa" no cadastro do cliente (`ClienteEditar.tsx`; tirar o `inputMode="numeric"` do Apto, porque casa pode ser "C 228"), no histórico (`lib/historico.ts`) e no app da van (`lib/van.ts`, hoje "Torre X · Apto Y"), e em qualquer outro texto que diga torre/apto para o usuário (procurar). Onde só aparecem os valores ("Swiss Park L 622") não muda. | Testes atualizados com os rótulos novos; Apto aceita letras com teclado normal; testes e build passam |
| U55 | pendente | — | Sonnet | **Conta fixa com "começa em":** migration nova com `conta_fixa.comeca_em date` (opcional; guarda sempre o dia 1 do mês escolhido). Em `priv.gerar_contas_fixas` (e na previsão do próximo mês, que usa a mesma regra), não gerar conta de mês anterior a `comeca_em`; sem `comeca_em`, fica como hoje. No formulário de Cadastros › Contas fixas, campo "Começa em" (mês/ano, lista suspensa dos próximos 12 meses, vazio = regra atual) e na lista "começa em jan/27" quando houver. Corrigir o texto da seção ("Todo dia 1 o sistema cria...") para dizer a regra real: cria a conta do mês atual se o vencimento ainda não passou, senão a partir do mês seguinte, ou a partir do "Começa em". Motivo: a Thábata cadastrou as contas fixas em 13/12 querendo começar só em jan/27 e o sistema criou as de dezembro (ela teve que apagar). | pgTAP: conta com `comeca_em` = jan/27 cadastrada em dez/26 não gera dezembro e gera janeiro; sem `comeca_em` o comportamento não muda; previsão de dezembro não mostra a conta; testes e build passam |

## Pedidos da Thábata (12/12) — fazer primeiro

Regra em `docs/requisitos.md` (Clientes → Nota fiscal do cliente; Financeiro → Extrato do banco → Notas do mês). Nada de emissão nem integração com prefeitura.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U35 | bloqueada: Thábata confirma com o contador se a nota é por recebimento (regime de caixa) ou por serviço prestado | — | Opus | **Notas do mês:** migration nova em `cliente` com `emite_nf` (padrão false), `nf_documento` (CPF ou CNPJ, só dígitos, validado pelos dígitos verificadores; obrigatório quando `emite_nf`) e `nf_nome`; equipe da van sem acesso (teste). No cadastro do cliente, "Emitir NF: sim/não" com os campos. Na tela Extrato do banco, abaixo do "Valor da NF de serviços", o quadro "Notas do mês": uma linha por cliente marcado com pagamento no mês (nome, CPF/CNPJ formatado, valor) e a nota sem tomador com o restante; aviso se as individuais passarem do total; copiar e baixar .xlsx. | pgTAP: dois clientes marcados (um PF, um PJ) + nota sem tomador = valor da NF; CPF/CNPJ inválido recusado; van não lê os campos; testes e build passam |

## Pedidos da Thábata (10/12, tarde) — fazer primeiro

Respostas às decisões D-154, D-155, D-156 e D-160 (todas aprovadas) com pedidos novos. Regras já em `docs/requisitos.md` (Financeiro → Extrato do banco, Retirada do sócio, Giro da empresa, Cartões). Dados reais (CPF, CNPJ, endereço, nomes, número do último recibo) **não entram no repositório**: o Carlos digita no sistema. Detalhes não ditos = decisão nível B.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Pedidos da Thábata (04/12, noite) — fazer primeiro

Regras que valem já (levar para `docs/requisitos.md` ao fazer). Detalhes não ditos pela Thábata = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Respostas da Thábata nas decisões (04/12, tarde) — fazer primeiro

Os textos completos estão em `docs/decisoes-pendentes.md` (cada tarefa tira a sua decisão de lá e leva a regra para `docs/requisitos.md`).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Preparação para outras empresas (Thábata 12/12) — depois das tarefas acima

Visão em `docs/requisitos.md` (Objetivo → Visão). Só preparação barata: **nada muda para a Studio Pet Móvel** (os padrões são os valores de hoje) e nada de multi-tenant, cadastro de empresas ou assinatura. O modelo de venda (instalação por cliente ou um sistema só) ainda não foi decidido; não supor nenhum. Dados reais não entram no repositório.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U43 | pendente | U41, U42 | Sonnet | **Guia de nova empresa + trava do `empresa_id`:** `docs/nova-empresa.md` com o passo a passo de subir o sistema para outro pet móvel numa instalação separada (projeto Supabase, migrations, seed sem dados reais, variáveis da U40, cores e logo da U42, Cloudflare Pages, domínio de login, primeiro admin, backup), com limites do plano grátis (2 projetos grátis por conta do Supabase). E um teste pgTAP que reprova tabela do schema `public` sem `empresa_id not null` ou sem RLS ligada, com a lista de exceções escrita no próprio teste (ex.: `empresa`). | pgTAP passa hoje e falha com uma tabela de exemplo sem `empresa_id`; guia revisado contra o código |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética; **pular clientes na migração** (Thábata 05/12): o script gera primeiro uma planilha de conferência com todos os clientes do Pet Control (nome, pets, último atendimento, casamento com a AGENDA) e as colunas "Importar? (sim/não)" e "Motivo"; ela marca "não" nos clientes com nome errado ou sem uso, e o script, rodado de novo com a planilha, não importa esses clientes nem os pets deles e lista os pulados com o motivo (padrão "migração") num relatório final. Cliente já importado por engano sai pela tela Fase de testes | Testes com amostra passam |
