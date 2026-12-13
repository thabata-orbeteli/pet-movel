# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (13/12, madrugada) — app da equipe e caixa da van — fazer primeiro

Conversa da Thábata com o Carlos (13/12). Regras já em `docs/requisitos.md` (App da van; Caixa da van). Nomes dos botões "Gastei"/"Recebi" ficam como estão (Thábata 13/12). Detalhes não ditos = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U44 | pendente | — | Sonnet | **Suprimento só pelo Carlos:** tirar da tela Caixa da van o botão "+ Suprimento", o formulário e o teto de R$ 500 (`CARLOS_MAXIMO_VAN`); a linha "sobrou do dia anterior · suprimento" e os suprimentos na lista continuam (a van vê o que o Carlos lançou). Migration nova: `registrar_dinheiro_carlos` passa a recusar usuário de van ("Só o Carlos lança suprimento"); o que já estava guardado no celular aparece no "não aceitas". `lancar_dinheiro_carlos` (Caixas do dia) não muda. Tirar "suprimento" do texto "Antes, confira se falta lançar…" da conferência. | pgTAP: van recebe erro em `registrar_dinheiro_carlos`, admin lança por `lancar_dinheiro_carlos`; vitest: tela da van sem o botão; testes e build passam |
| U45 | pendente | — | Sonnet | **Foto do cupom mais visível:** no "Gastei", o `<input type=file>` vira um botão grande "📷 Tirar foto do cupom" (input escondido, `capture="environment"`), com miniatura da foto escolhida e "Trocar foto". Ao tocar Guardar sem foto, perguntar na própria tela "Sem foto do cupom. Guardar assim mesmo?" com "Tirar foto" e "Guardar sem foto" (foto continua opcional). Só front. | vitest: guardar sem foto mostra a pergunta e só grava com "Guardar sem foto"; com foto grava direto; build passa |
| U46 | pendente | U45 | Opus | **Anexar o cupom depois:** função nova `anexar_foto_gasto(p_id, p_movimento, p_foto, p_hora_celular)` (security definer, pela fila offline com upload da foto como no `registrar_gasto`): só gasto da própria van, dos últimos 7 dias, só quando ainda não tem foto (não troca foto existente; reenvio do mesmo id responde 'repetido'); vale com o caixa fechado (não muda valor). Valor e categoria não mudam. Na tela Caixa da van, seção "Gastos sem cupom" (últimos 7 dias da van) com botão "Anexar cupom" em cada um (mesmo botão grande da U45); a lista do dia mostra "foto do cupom" depois. Caixas do dia do Carlos já mostra a foto. | pgTAP: anexa no gasto da própria van; recusa outra van, gasto com foto, gasto com mais de 7 dias e movimento que não é gasto; vitest da seção; testes e build passam |
| U47 | pendente | — | Opus | **Pedidos da equipe ("Pedir algo"):** tabela nova `pedido_equipe` (empresa_id, van_id, usuario_id, tipo `manutencao`/`produto`/`equipamento`, texto até 300, hora_celular, resolvido_em/resolvido_por; regras do CLAUDE.md) e função `registrar_pedido_equipe` pela fila offline (id do celular, reenvio não duplica). Cada pedido gera aviso no sino do Carlos ("Van 1 pede: repor shampoo clareador · produto · 10:32"); resolver o aviso resolve o pedido. Na van: botão "Pedir algo" na tela do dia (fora dos cards) com tipo (Manutenção da van / Produto / Equipamento) e texto; lista "Meus pedidos" dos últimos 14 dias da van com "a enviar", "enviado" ou "resolvido". Sem foto no MVP. Diferente da U14 (manutenção programada). | pgTAP: van cria e lê só pedidos da própria van; resolver o aviso marca o pedido; van não resolve; vitest do formulário e da lista; testes e build passam |
| U48 | pendente | — | Opus | **"Avisar: pode mandar descer":** no card de atendimento de hoje sem "No local" (não cancelado), botão "Pode mandar descer" disponível a qualquer momento (a van ainda finalizando o anterior, no mesmo condomínio, ou em deslocamento). Botão **próprio, separado do "Avisar o Carlos"** (que continua só nas duas esperas). Um toque grava `registrar_evento` com tipo novo `mandar_descer` (migration nova: tipo aceito; não muda situação nem horas do atendimento e não conta como toque), que acende um alerta **próprio** no card do Planejamento ("Pode mandar descer · 10:32", cor diferente do alerta de espera, sem apagar nem ser apagado por ele) **e** cria aviso no sino do Carlos ("Van 1: pode mandar {cliente} descer · 10:32"); pela fila offline, mostra "aviso a enviar"/"avisado às 10:32"; o mesmo atendimento não gera outro aviso por 15 minutos. **Sem WhatsApp** (Thábata 13/12: o Carlos liga para o cliente; WhatsApp direto ao cliente é fase 2). Migration nova: `cliente.demora_descer` (boolean, padrão false) editável na ficha do cliente ("Demora para descer"); a van lê; quando marcado, o botão fica destacado (amarelo) e o card mostra "Costuma demorar para descer". Botão aparece para todos os clientes. Sem telefone do cliente na van. | pgTAP: evento `mandar_descer` grava o alerta próprio (sem mexer em `alerta_motivo` nem nas horas) e um aviso no sino; repetição em 15 min não duplica; van lê `cliente.demora_descer`; vitest: botão antes do No local, destaque com `demora_descer`; testes e build passam |
| U49 | pendente | — | Opus | **Anotação fixa do pet pela equipe:** migration nova `pet.nota_equipe` (texto até 500) e `pet.nota_equipe_em`, separada de `pet.observacoes` (que é do Carlos). Na finalização, por pet, campo "Anotar para as próximas vezes" (opcional); com o Problema marcado, o campo já vem aberto com o recado como sugestão. No card finalizado de hoje, "Anotar no pet" para quem esqueceu na correria. Função pela fila offline (só pet de atendimento de hoje da própria van). A anotação aparece em todas as próximas visitas no card ("Equipe: …"), junto das observações do Carlos; nova anotação cria aviso no sino; na ficha do pet o Carlos vê, edita ou apaga (ou copia para as observações). Nova anotação substitui a anterior (o histórico fica na auditoria). | pgTAP: van grava em pet do próprio atendimento de hoje, recusa outro; van lê `nota_equipe`; aviso no sino; vitest; testes e build passam |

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
| U14 | bloqueada: Thábata vai analisar com o Carlos | — | Opus | **Aba Manutenção para os motoristas:** itens de manutenção com dias programados (ex.: calibrar pneu toda segunda); frequência sempre por dia (dia da semana ou a cada N dias), sem quilometragem (Thábata 11/12), o motorista dá check no celular da van; item não feito vai para as pendências do Carlos (sino). Definir com o Carlos: lista de itens, frequência de cada um, quem dá o check, o que acontece se não fizer. | — |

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
| U40 | pendente | U34 | Sonnet | **Nome da empresa sem texto fixo:** depois do login, nome fantasia e razão social vêm da tabela `empresa` (um hook/contexto só, guardado para a van sem sinal): cabeçalho, fatura pública (incluir o nome no retorno da função pública, se faltar), extrato do prestador (texto e imagem), cobrança, lembretes e recibo. Antes do login e no build (tela Entrar, `<title>`, manifesto do PWA) e o domínio de login (`web/src/lib/login.ts` e `supabase/functions/_shared/login.ts`): variáveis de ambiente (`VITE_…` no front, `Deno.env` na função) com o valor de hoje como padrão; listar em `.env.example`. O cabeçalho do arquivo de backup (`PETMOVEL-BACKUP-1`) não muda (quebraria backups antigos); só a mensagem de erro fica genérica. | `grep -ri "studio pet m"` em `web/src` e `supabase/functions` só acha padrões e testes; vitest: texto da cobrança usa o nome da empresa; testes e build passam |
| U41 | pendente | U40 | Sonnet | **Nome do responsável configurável:** migration com `empresa.nome_responsavel` (texto, opcional); o seed põe "Carlos"; editável nos dados da empresa (só admin). Os textos que a tela mostra ("Avisar o Carlos", "pendências do Carlos", lembrete assinado "… - Carlos" etc.) usam esse nome; vazio = "o administrador". A van precisa ler esse campo (sem abrir outros campos da empresa; teste) e guardá-lo para usar sem sinal. Textos do banco que servem de comparação (ex.: `'o Carlos mudou o atendimento depois do toque'`) **não mudam**; só o que aparece na tela. Comentários, testes e docs ficam como estão. | pgTAP: van lê o nome do responsável e não lê outros campos sensíveis da empresa; vitest: texto com nome vazio vira "o administrador"; testes e build passam |
| U42 | pendente | U40 | Sonnet | **Tema num lugar só:** as cores já estão no `@theme` do CSS; tirar as cores fixas que sobraram fora dele (ex.: constantes `COR` em `web/src/lib/extratoImagem.ts`, hex em `.tsx`) para lerem os mesmos tokens, e deixar o logo/ícones do PWA num caminho único documentado. Sem mudar nenhuma cor de hoje. | `grep -rn "#[0-9a-fA-F]\{6\}" web/src --include=*.tsx --include=*.ts` só acha o arquivo de tema; build passa |
| U43 | pendente | U41, U42 | Sonnet | **Guia de nova empresa + trava do `empresa_id`:** `docs/nova-empresa.md` com o passo a passo de subir o sistema para outro pet móvel numa instalação separada (projeto Supabase, migrations, seed sem dados reais, variáveis da U40, cores e logo da U42, Cloudflare Pages, domínio de login, primeiro admin, backup), com limites do plano grátis (2 projetos grátis por conta do Supabase). E um teste pgTAP que reprova tabela do schema `public` sem `empresa_id not null` ou sem RLS ligada, com a lista de exceções escrita no próprio teste (ex.: `empresa`). | pgTAP passa hoje e falha com uma tabela de exemplo sem `empresa_id`; guia revisado contra o código |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética; **pular clientes na migração** (Thábata 05/12): o script gera primeiro uma planilha de conferência com todos os clientes do Pet Control (nome, pets, último atendimento, casamento com a AGENDA) e as colunas "Importar? (sim/não)" e "Motivo"; ela marca "não" nos clientes com nome errado ou sem uso, e o script, rodado de novo com a planilha, não importa esses clientes nem os pets deles e lista os pulados com o motivo (padrão "migração") num relatório final. Cliente já importado por engano sai pela tela Fase de testes | Testes com amostra passam |
