# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (13/12) — fazer primeiro

Regras em `docs/requisitos.md` (Clientes → Complexo de condomínios, Condomínio de casas (tipo e parada) e Bairros atendidos; Preços → Reajuste dos preços próprios; Planejamento → Visão da semana; Relatórios → Clientes). Pedido aprovado pela Thábata; detalhes não ditos = decisão nível B.

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U54 | em andamento 2026-12-13 18:27 | — | Opus | **Condomínio de prédios ou de casas:** migration nova com `condominio.tipo` (lista fixa "predios"/"casas", not null, padrão "predios", então os de hoje ficam como estão). Em Cadastros › Condomínios, o campo "Tipo" (lista suspensa: Prédios, Casas) e a coluna na lista. **Rótulos:** no cadastro do cliente (`ClienteEditar.tsx`), "Torre"/"Apto" quando o condomínio é de prédios e "Quadra"/"Casa" quando é de casas; tirar o `inputMode="numeric"` do Apto (casa pode ser "C 228"); o mesmo no app da van (`lib/van.ts`, hoje "Torre X · Apto Y") e no histórico (`lib/historico.ts`, sem condomínio à mão: "Torre / Quadra" e "Apto / Casa"). `cliente.torre` e `cliente.apto` não mudam. **Parada:** em condomínio de casas cada cliente é uma parada sozinha (como casa): ajustar `priv.paradas` (migration nova, `create or replace`), `paradas()` em `web/src/lib/van.ts` e o que mais agrupa por condomínio para parada (`lib/planejamento.ts`, contagem de visitas dos relatórios); "No local" vale só para aquele cliente. | pgTAP: dois clientes seguidos no mesmo condomínio de casas são duas paradas e no de prédios uma só; padrão "predios" nos existentes; van: "No local" num condomínio de casas marca só o cliente tocado; rótulos mudam com o tipo; testes e build passam |
| U57 | pendente | — | Opus | **Reajuste dos preços próprios:** em Preços › Reajuste, abaixo do reajuste da tabela, uma opção "Reajustar preços próprios": percentual (mesmas regras do reajuste da tabela), "a partir de" e a lista dos clientes com preço próprio (todos marcados, com busca; desmarcar quem fica de fora), prévia por cliente/pet/serviço "R$ atual → R$ novo" e confirmar. Como `preco_cliente` não tem vigência, migration nova para guardar o valor novo com a data (ex.: `valor_novo` + `valor_novo_desde` em `preco_cliente`, ou uma tabela de vigências; escolher o mais simples e registrar como decisão B); a função que calcula o preço do atendimento usa o valor novo quando a data do atendimento é ≥ a data de início, e o valor novo vira o valor normal depois da data (sem precisar de rotina). Editar o preço próprio na ficha antes da data pergunta qual valor está mudando. Arredondamento igual ao do reajuste da tabela (`20261203000008_reajuste.sql`). Equipe da van continua sem ler preço (teste). Texto "Preços próprios (não mudam no reajuste)" ajustado para apontar a opção nova. | pgTAP: atendimento antes da data usa o valor atual e depois usa o novo; cliente desmarcado não muda; finalizado não muda; van não lê; testes e build passam |
| U58 | pendente | — | Sonnet | **Visão da semana no Planejamento:** botão "Semana" no Planejamento (rota nova ou alternância na mesma tela, o mais simples) com uma grade de segunda a sábado da semana do dia escolhido: uma linha por van ativa, cada célula com "N clientes · N pets" (atendimentos não cancelados daquele dia e van; pets contados por atendimento, como no dia) e uma linha de total. Feriado e dia da empresa sem expediente marcados (mesma regra do aviso do dia). Setas para semana anterior/seguinte e "Semana N do ciclo" no título. Tocar num dia abre o Planejamento daquele dia. Só leitura. Buscar os dados numa consulta só para a semana (sem chamar `carregarDia` 6 vezes); só administrador. Funciona no celular (grade com rolagem lateral). | Teste da tela: contagens por van e dia com um cancelado que não conta, feriado marcado, toque abre o dia certo; testes e build passam |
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
