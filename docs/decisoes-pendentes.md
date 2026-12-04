# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-122.

## Nível A

## D-121 · A · 2026-12-04 · R87 NF do mês: extra e acertos
Dúvida: a R87 pede decidir o que fazer com o extra e com os acertos de semanas já pagas no valor da NF.
Escolhi: NF = semana (diárias ou horas) + todas as comissões (semanais e o G) + **extra**, das semanas **pagas** com sábado no mês, pelos valores congelados no "Pago". Vales nunca descontam. **Acertos** (ajuste do Carlos e correções de semanas já pagas, sem o saldo negativo levado da R58) aparecem ao lado do nome, **fora do total**: o congelado não separa correção de ganho (ponto, comissão) de correção de vale, e somar tudo descontaria vale da NF. Semana ainda não paga não entra; a tela avisa a semana do mês já terminada sem ninguém pago.
Cuidado (revisão independente): ganho que chega como correção fica fora da NF. Ex.: o Carlos paga a semana na sexta e o sábado entra como correção na semana seguinte; ou uma comissão/G aprovado depois do "Pago" da semana do último sábado.
Alternativa: guardar no congelado a correção separada por tipo (ganho × vale) e somar só a de ganho; ou tirar o extra do total.
Se estiver errado: `trocar por: …`; migration nova em `nf_do_mes` (e, para separar a correção, em `priv.ajustes_empresa`).
Arquivos: supabase/migrations/20261204000079_nf_do_mes.sql, supabase/tests/database/075_nf_do_mes.test.sql, web/src/paginas/Relatorios.tsx, web/src/lib/relatorios.ts, web/src/dados/relatorios.ts
Situação: extra entra na NF: aprovada. Acertos: trocar por — a correção entra na semana seguinte (como já é) e conta na NF do mês em que essa semana é paga; só a parte de ganho (horas, diárias, comissões, G, extra); correção de vale fica fora, como os vales — Thábata, 04/12

## D-119 · A · 2026-12-04 · R69 Horas do José Bispo: arredondar por dia ou pela semana
Dúvida: a D-072 (aprovada) arredonda o valor das horas **por dia** e soma os dias; a planilha de novembro (e o exemplo da R69) faz **horas da semana × valor da hora**. Na semana de 02/11 a 07/11: por dia dá R$ 852,74 (150,20 + 159,89 + 143,74 + 122,74 + 159,89 + 116,28); pela semana, 44h00 × R$ 19,38 = R$ 852,72. Dois centavos por semana, a favor dele.
Escolhi: não mexer no cálculo do banco (é dinheiro e contrariaria a D-072 aprovada). A imagem mostra o valor do banco e, quando a conta "horas × valor" não bate por centavos, a nota "Valor de cada dia arredondado em centavos."
Alternativa: migration nova em `resumo_semana` para quem recebe por hora: total = arredondar(minutos da semana × valor da hora / 60), e o dia a dia só informativo (cuidado com valor da hora que muda no meio da semana e com semanas já pagas, que ficam congeladas).
Se estiver errado: escreva `trocar por: pela semana`; é uma migration pequena e o teste do extrato passa a esperar R$ 852,72.
Arquivos: web/src/lib/extratoImagem.ts (só exibe), supabase/migrations/20261203000072_g_mensal.sql (cálculo atual, l.94)
Situação: trocar por: pela semana (horas da semana × valor da hora, como a planilha: R$ 852,72) — Thábata, 04/12

## D-115 · A · 2026-12-04 · T83 Perguntas da revisão final (o que o requisito não diz)
A revisão completa está em `docs/revisao-final.md` (inclui a ordem para o uso real em janeiro e as contas do plano grátis). Precisam de você:
1. **G por padrão do pet (R76):** a ficha do pet tem "G marcado por padrão", mas nada usa isso. Sugestão: na finalização da van o G já vem marcado para esse pet, podendo desmarcar. Ou tirar o campo.
2. **Hidratação e G das banhistas (R77):** hoje só o tosador tem essas comissões liberadas no cadastro inicial; hidratação e G feitos por banhista não geram comissão, sem aviso. Sugestão: liberar as duas para as 4 banhistas e avisar o Carlos quando a pessoa da escala não tiver a comissão liberada. Muda dinheiro: por isso não fiz.
3. **Histórico de alterações (R82):** o registro de "quem mudou o quê" é 76% do crescimento do banco (os 500 MB do plano grátis chegam em uns 2 anos). Sugestão: não registrar os toques da van (já ficam guardados à parte) e guardar o histórico por 2 anos.
4. **Saldo de quem fica devendo dezembro:** o sistema não tem "saldo de abertura" do cliente; a fatura de janeiro nasce sem saldo anterior. Lançar à mão como ajuste, ou criar um campo de saldo inicial?
5. **"Primeiro fechamento até 30/1":** o mês só fecha depois de terminar (a partir de 01/02). Era isso mesmo?
Situação: respostas da Thábata (04/12) — 1: trocar por — tirar o "G por padrão" da ficha do pet; a equipe marca o G na finalização e o Carlos pode incluir o G depois num atendimento (pelo "Corrigir serviços"). 2: trocar por — a liberação de G e de hidratação é por pessoa e o Carlos decide (ex.: Angélica sim, Larissa não; nem toda banhista tem G). Já existe em Prestadores › comissões liberadas; no cadastro inicial liberar o G para as banhistas que recebem G na planilha de pagamentos de novembro (Angélica, Larissa, Tamires) e hidratação para ninguém além do tosador; avisar o Carlos quando a pessoa da escala fizer G ou hidratação sem a comissão liberada. 3: trocar por — não registrar no histórico os toques da van (ficam no atendimento) e guardar o histórico de alterações por **1 ano** (apagar o mais antigo). 4: ajuste à mão na fatura de janeiro de cada devedor (sem campo de saldo inicial). 5: começar a lançar no sistema em janeiro e fechar janeiro pelo sistema no começo de fevereiro (o fechamento só depois do mês terminar, como já é); acertar o cronograma em requisitos.md.

## D-114 · A · 2026-12-03 · T81 Ataques da etapa 5
Dúvida: o que fazer com o que os ataques acharam.
Escolhi:
1. **Corrigidas (R70, R71, migration 0077):** a van conseguia confirmar que um id de categoria só do mês existia (pela mensagem do "Gastei"); o admin de outra empresa conseguia confirmar que um id era de lançamento parcelado da A (pela mensagem do DAS). Nenhuma das duas revelava valor ou nome, só que o id existia.
2. **Não corrigida, para você decidir (O1, anterior à etapa 5):** quando o admin de outra empresa grava direto numa tabela com um id da A, a mensagem de erro do banco cita um nome de regra diferente do de um id que não existe (ex.: `movimento_caixa_categoria_gasto_id_empresa_fk` × `…_fkey`). Só confirma que o id existe em alguma empresa; não mostra dado. Sugestão: aceitar (o sistema tem uma empresa só, e ids são aleatórios). Alternativa: trocar essas regras por uma única com o mesmo nome (mexe em todas as tabelas).
3. Teste novo `074_ataques_etapa5`: van, anon, admin B, admin desativado e celular perdido contra todas as funções e tabelas da etapa 5; relatórios sem WhatsApp, endereço, Pix, observação ou recado. Ajustei também o teste 037 (falhava perto da meia-noite, sem relação com o sistema).
Se estiver errado: O1 vira tarefa; as correções 1 só mudam mensagens.
Arquivos: supabase/migrations/20261203000077_brechas_t81.sql, supabase/tests/database/074_ataques_etapa5.test.sql, supabase/tests/database/037_corrigir_ponto.test.sql
Situação: aprovada; O1 fica como está, sem tarefa (Thábata, 04/12)

## D-112 · A · 2026-12-04 · T79 Backup diário cifrado
Dúvida: como copiar e cifrar o banco (D-080: artefato do GitHub por 30 dias, chave privada só com você, sem as fotos).
Escolhi:
1. **O que entra:** os esquemas `public` e `priv` inteiros (tabelas, funções, políticas, permissões e dados) e só os dados dos logins (`auth.users` e `auth.identities`). Fora: fotos dos cupons, configurações do Supabase (Realtime, agendamento das 5h, bucket de fotos, registro das migrations) — essas são refeitas no passo a passo de restauração (T80).
2. **Cifra:** a cópia vira um .zip só na memória e é cifrada com a sua chave pública (RSA 4096 + AES-256-GCM) antes de ser gravada; o arquivo `.pmb` é o único que sai, guardado 30 dias como artefato do GitHub (repositório privado).
3. **Chaves:** você gera o par no seu computador com `scripts/backup.py chaves`; a senha é pedida duas vezes e não pode ser vazia (só com `--sem-senha`). A pública vai para o segredo `BACKUP_CHAVE_PUBLICA`.
4. Horário: todo dia às 3h17 (Brasília). Sem os segredos, o workflow avisa e termina verde.
5. Erro do pg_dump sai no log sem a URL do banco (senha, usuário e endereço trocados por ***).
Alternativa: guardar no Google Drive; incluir as fotos; usar uma senha em vez de par de chaves.
Se estiver errado: só `scripts/backup.py` e `.github/workflows/backup.yml`; nada no banco.
Limite: a restauração ainda não foi testada num Supabase de verdade (T80 faz o passo a passo e o teste local).
Arquivos: scripts/backup.py, scripts/testes/test_backup.py, .github/workflows/backup.yml, scripts/requirements.txt, docs/publicacao.md (seção 9)
Situação: trocar por: guardar cada cópia por **90 dias** (retention-days: 90; o resto aprovado) — Thábata, 04/12. Cuidado: conferir o limite de armazenamento de artefatos do plano do GitHub (no Free, 500 MB somados); 90 cópias diárias podem passar disso quando o banco crescer. Se passar, o workflow avisa (nível B) e propor à Thábata guardar diárias por 30 dias e uma por semana até 90.

## D-106 · A · 2026-12-03 · R68 Trocar de van sem limite
Dúvida: detalhes da troca de van de atendimento já começado ou finalizado que a resposta da D-034 não diz.
Escolhi:
1. **Motivo obrigatório só no finalizado.** "No local" e "Iniciado" trocam de van arrastando, como o agendado, sem motivo (a troca fica na auditoria).
2. **Finalizado não se arrasta:** troca em "Mais › Trocar de van", escolhendo a van e escrevendo o motivo; vai para o fim da lista da van nova. Arrastar um finalizado para outra van mostra o recado para usar o "Mais". Finalizado continua sem reordenar na mesma van.
3. O motivo vai para o registro de correções do atendimento (só o Carlos vê), como "Trocou de van (Van 1 → Van 2): van quebrou".
4. Comissões automáticas refeitas pela escala da van nova (cadastro de hoje, como na R35); as definidas à mão ficam. Se a semana já foi paga, a diferença vira acerto na semana em aberto.
5. A função `mover_atendimento` passou a rodar com as permissões do banco (security definer), só para o admin e sempre filtrando a empresa, para travar as duas vans na mesma ordem da finalização e refazer as comissões. Se outra pessoa mexeu no mesmo atendimento no mesmo instante, recusa com "recarregue e tente de novo".
6. Comissão definida à mão fica com quem estava e o Carlos recebe aviso para conferir.
7. **Limite (revisão independente):** se o finalizado já foi pago no caixa da van antiga, a van nova ainda pode mostrar "a receber" e aceitar outro recebimento. Por ora só entra um aviso para o Carlos ("já tem recebimento no caixa da Van 1"). Corrigir de vez exige contar os recebimentos de qualquer caixa no "a receber" da van — mexe no que a van vê de valor, por isso não fiz sozinha.
8. **Limite:** ao tirar um atendimento de uma parada da van antiga, o "a caminho" da parada seguinte não acende sozinho (já era assim ao tirar um agendado).
Alternativa: pedir motivo também para "No local"/"Iniciado"; deixar arrastar o finalizado e pedir o motivo numa janela.
Se estiver errado: migration nova em `public.mover_atendimento` e ajuste no card do planejamento.
Arquivos: supabase/migrations/20261203000073_trocar_van_sem_limite.sql, supabase/tests/database/070_trocar_van.test.sql, supabase/tests/database/028_cancelar_mover.test.sql, web/src/paginas/Planejamento.tsx, web/src/dados/planejamento.ts, docs/requisitos.md
Situação: aprovada (Thábata, 04/12)

## D-103 · A · 2026-12-03 · R65 Comissão G paga uma vez por mês
Dúvida: detalhes que a regra do G mensal não diz.
Escolhi:
1. **Quem é "G":** toda comissão de tipo "marcada pela equipe ao finalizar" (hoje só o G). Se o Carlos criar outro tipo marcado pela equipe, ele também passa a ser pago no último sábado do mês.
2. **Dia a dia:** o G do mês aparece no sábado de pagamento ("G do mês R$ 20,00"), não no dia do atendimento. A linha da pessoa mostra "G de dezembro: 2 × R$ 10,00 = R$ 20,00"; com valores diferentes, "G de dezembro: 3 = R$ 25,00". N conta só os G com valor (G "sem comissão" fica fora da contagem).
3. **G pendente** (duas pessoas ou ninguém na escala) aparece nos pendentes da semana do atendimento e também na semana do último sábado, para o Carlos decidir antes de pagar o G. Resolvido depois do pago, vira acerto na semana em aberto.
4. **Transição:** a regra vale para todo G, inclusive de semanas antigas. Se alguma semana já tivesse sido paga pela regra antiga (com G dentro), ela ganharia um acerto de − G e o G voltaria no último sábado (líquido zero, mas a pessoa veria um desconto). Como o sistema ainda não foi publicado, não fiz corte por data. Publicar a migration 0072 antes do primeiro "Pago" real.
Alternativa: identificar o G pelo nome "G"; mostrar o G no dia do atendimento com aviso "pago no fim do mês"; cortar a regra a partir da semana de 29/11.
Se estiver errado: migration nova em `priv.dias_semana` / `priv.partes_dias`; o front lê `comissoes_g` e `g`.
Arquivos: supabase/migrations/20261203000072_g_mensal.sql, supabase/tests/database/069_g_mensal.test.sql, web/src/lib/semana.ts, web/src/lib/extrato.ts, web/src/dados/semana.ts, web/src/paginas/PagamentoSemanal.tsx, docs/requisitos.md
Situação: aprovada (Thábata, 04/12)

## D-100 · A · 2026-12-03 · R63 Vales do resultado congelados no "Pago"
Dúvida: como contar o vale no custo de prestadores quando ele é apagado ou lançado depois da semana paga (D-099.7).
Escolhi: no "Pago", a semana guarda os vales dela por van e, para cada semana paga anterior da pessoa (últimos 6 meses), a mudança de vales desde o pago (vales de agora − congelados − o que outras semanas já levaram), por van. O resultado soma só esses números guardados: apagar o vale depois do pago conta uma vez só; vale atrasado entra uma vez, no mês da semana que descontou; trocar a escala ou apagar o vale não muda a van de um mês já apurado. Se o total de vales da semana antiga não mudou, não se leva só troca de van. O resultado devolve à parte "vales de semanas encerradas e ainda não pagas" (pelo mês do sábado) para a tela avisar; eles só entram no resultado quando a semana é paga.
Alternativa: contar o vale como despesa da van pelo dia em que foi dado (fora do regime de caixa da semana).
Limite: vale lançado ou apagado numa semana já paga só entra no resultado no próximo "Pago" da pessoa (quem saiu da empresa precisa de uma semana paga, mesmo de R$ 0, para acertar). Semanas pagas antes desta mudança são repartidas com os dados de agora.
Se estiver errado: migration nova em `priv.congelar_vales` / `priv.vales_pagos_van`.
Arquivos: supabase/migrations/20261203000071_vales_congelados.sql, supabase/tests/database/068_vales_congelados.test.sql
Situação: trocar por: com a D-099.1 nova, os vales saem do resultado; simplificar o congelamento (só a repartição do ganho por van congelada no "Pago"); vale apagado ou atrasado não mexe no resultado (Thábata, 04/12)

## D-099 · A · 2026-12-03 · T71 Resultado do mês por van
Dúvida: o que entra em cada coluna do resultado que o requisito não diz.
Escolhi:
1. **Prestadores = o que foi pago + os vales já descontados nas semanas pagas** (semana com sábado no mês), cada vale na van onde foi dado. O total pago já é "ganho − vales", e o vale não é despesa; sem somá-lo, o custo da pessoa ficaria menor que o que ela ganhou. A tela mostra os dois números ("pago" e "vales").
2. **Receita avulsa entra no resultado, não na margem:** resultado = margem + receitas − rateio − DAS − reservas. A margem segue a fórmula do requisito ao pé da letra. A tela do relatório precisa mostrar a coluna "receitas".
3. Despesa da van = lançamento de uma van ou com valor por van (sem o DAS) + gastos do caixa pelo dia do caixa (inclusive depois do fechamento do caixa); rateio = lançamento dividido igualmente por 2 ou 3 vans (com uma van ativa só, "todas" também cai em rateio); DAS pela categoria fixa; lançamento apagado fica fora.
4. Visitas = paradas com ao menos um atendimento finalizado (mesma regra das paradas da van); atendimentos = finalizados. O condomínio usado é o de hoje do cliente (se a Bia mudar de condomínio, um mês antigo pode mudar a contagem de visitas).
5. Ver o resultado guarda as reservas do mês se faltarem (o mesmo que a tela de reservas e o fechamento fazem).
6. **O resultado é calculado na hora, inclusive de mês fechado.** Despesas, faturas e reservas de mês fechado estão travadas, mas o número ainda muda se o Carlos pagar ou desmarcar uma semana com sábado naquele mês, se entrar gasto de caixa com data dele, ou se um vale for apagado/lançado depois do pago (ver 7).
7. **Limite conhecido (revisão independente):** vale apagado ou lançado numa semana já paga vira ajuste na semana seguinte, e esse ajuste não é separado como vale: apagar um vale de R$ 30 depois do pago conta R$ 30 a mais de custo; lançar um vale atrasado conta R$ 30 a menos. A van dos vales é refeita com os dados de agora (a do pago é congelada). Vale de semana que nunca é paga não entra em mês nenhum. Os totais fecham quando o erro é corrigido (apagar da pessoa errada e lançar na certa), mas a pessoa, a van ou o mês podem ficar errados. Corrigido na R63 (D-100).
Alternativa: prestadores = só o pago (vale fora do resultado); vale como despesa da van pelo dia do caixa; guardar o resultado ao fechar o mês (número congelado).
Se estiver errado: migration nova em `public.resultado_mes` / `priv.vales_pagos_van`; nada é gravado pelo resultado além das reservas.
Arquivos: supabase/migrations/20261203000070_resultado_mes.sql, supabase/tests/database/067_resultado_mes.test.sql
Situação: item 1: trocar por — prestadores = **valor total da semana da pessoa** (o ganho bruto: diárias/horas + comissões + G + extra, das semanas pagas com sábado no mês), repartido pela van onde o trabalho aconteceu; os vales não entram no resultado (são adiantamento e já estão dentro do valor da semana). Os outros itens sem objeção (Thábata, 04/12)

## D-098 · A · 2026-12-03 · T70 Reservas de férias
Dúvida: regras das reservas que o requisito não diz.
Escolhi: uma reserva por pessoa (saldo inicial, valor mensal, mês de início, ativa) com percentual por van que soma 100. O "guardado" do mês nasce com a divisão por van congelada (centavos na primeira van em ordem de nome), então mudar os percentuais depois não mexe em meses passados. "Guardar o mês" preenche também os meses abertos que faltaram desde o início da reserva; fechar o mês cria o guardado dele antes de fechar; mês fechado nunca muda. Usar: até o saldo, em mês aberto. Editar não pode deixar o saldo negativo. Ainda não há como desfazer um guardado de mês aberto (ex.: valor mensal mudou no meio do mês): ele fica como foi criado.
Alternativa: começar sempre no mês atual (sem preencher meses passados); recalcular o guardado do mês aberto quando a reserva muda.
Se estiver errado: migration nova em `priv.garantir_reservas_mes` / `salvar_reserva`.
Arquivos: supabase/migrations/20261203000069_reservas.sql, supabase/tests/database/066_reservas.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 04/12)

## D-097 · A · 2026-12-03 · T69 DAS rateado pelo faturamento
Dúvida: como o lançamento do DAS escolhe as vans e o mês.
Escolhi: lançamento na categoria DAS ignora a divisão escolhida e divide pela proporção do faturamento de cada van no mês anterior ao mês de referência (o mesmo faturamento das faturas); van com faturamento 0 fica de fora; centavos na primeira van em ordem de nome. Sem faturamento no mês anterior, vale o faturamento de referência digitado para o mês do DAS; sem os dois, "Digite o faturamento de referência de cada van". O mês de referência do DAS tem de ser o mês da data (o mês em que foi pago). DAS não se parcela. Editar recalcula o rateio com o faturamento de agora (se o mês do DAS estiver aberto).
Alternativa: deixar o Carlos escolher outro mês de referência; congelar a proporção no primeiro lançamento.
Se estiver errado: migration nova em `public.salvar_lancamento` (ramo do DAS) / `priv.pesos_das`.
Arquivos: supabase/migrations/20261203000068_das.sql, supabase/tests/database/065_das.test.sql
Situação: aprovada (Thábata, 04/12)

## D-096 · A · 2026-12-03 · T68 Parcelas de cartão
Dúvida: regras das parcelas que o requisito não diz.
Escolhi: de 2 a 24 parcelas; mês de referência e data avançam um mês por parcela (31/01 → 28/02 → 31/03); cada parcela = total ÷ parcelas truncado, centavos na 1ª. Em "valor por van", cada van é parcelada do mesmo jeito (centavos de cada van na 1ª). Mesma categoria, descrição e divisão em todas, ligadas por um grupo com "k/n". Editar mexe só naquela parcela; para mudar o número de parcelas, apagar e lançar de novo. "Esta e as seguintes" apaga só as que estão em mês aberto (as de mês fechado ficam, mesmo a clicada) e diz quantas apagou. Se algum mês do caminho estiver fechado ao lançar, nada é lançado.
Alternativa: guardar um lançamento só com o total e mostrar as parcelas calculadas; permitir mudar o número de parcelas editando.
Se estiver errado: migration nova em `salvar_lancamento` / `apagar_lancamento`; as linhas já lançadas continuam válidas.
Arquivos: supabase/migrations/20261203000067_parcelas.sql, supabase/tests/database/064_parcelas.test.sql
Situação: aprovada (Thábata, 04/12)

## D-095 · A · 2026-12-03 · R61 Recebimento sem valor visível entra "a conferir" (sua resposta na D-088)
Dúvida: como aceitar sem teto sem deixar a van descobrir valores escondidos.
Escolhi: quando a van não tem o valor (fatura do mês anterior não gerada, cliente fora da lista da van, cliente do plano como pagamento do dia, serviço sem preço, atendimento de ontem ou de outra van), o recebimento entra como pagamento "a conferir", sem teto, e o Carlos recebe aviso com cliente, valor e motivo; a van vê só "Recebimento guardado. O Carlos vai conferir o valor." Com valor visível, acima do em aberto continua recusado. **Efeito colateral necessário:** enquanto um recebimento desses não for conferido (ou estornado) pelo Carlos, nenhuma van vê o "em aberto" daquele cliente, e um novo recebimento de fatura dele também entra a conferir. A revisão independente mostrou que, sem isso, a van leria o em aberto antes e depois e descobriria o valor escondido (ex.: serviço de outra van).
Alternativa: deixar o em aberto visível e aceitar esse vazamento; ou continuar recusando (como na R54).
Se estiver errado: migration nova em `registrar_recebimento` / `priv.saldo_conhecido`; a marca fica em `pagamento.sem_teto`.
Arquivos: supabase/migrations/20261203000066_recebimento_a_conferir.sql, supabase/tests/database/062_recebimento_a_conferir.test.sql (e 031, 043, 056)
Situação: aprovada (Thábata, 04/12)

## D-094 · A · 2026-12-03 · R60 Caixa nasce com o que sobrou no anterior (sua resposta na D-042)
Dúvida: detalhes que a resposta não fixou.
Escolhi:
1. "Caixa anterior" = o último caixa da mesma van com data antes do dia (não precisa ser ontem: fim de semana e folga pulam).
2. O saldo inicial é gravado quando o caixa nasce e não muda depois: se o Carlos fechar ou corrigir o anterior mais tarde, o seguinte continua como nasceu. Saldo calculado negativo (erro de lançamento) começa com R$ 0 e o aviso diz o valor.
3. Avisos ao Carlos: "caixa anterior não foi fechado" (com o saldo usado) e "movimento atrasado" — quando a van, sem sinal, manda gasto, recebimento ou vale de um dia que já tem caixa depois, o saldo dos seguintes não conta esse movimento; um aviso por van e dia.
4. Na van, o botão "Abrir o caixa" não pede valor. Sem sinal, a tela mostra só os movimentos e "Sem o que sobrou no caixa anterior: aparece quando tiver sinal". Na tela do Carlos, "Emergência" virou "Começou com".
Alternativa: (2) recalcular os caixas seguintes quando o anterior muda (mudaria saldos que a van já viu e que o Carlos pode ter conferido).
Se estiver errado: migration nova em `priv.abrir_caixa_dia`; caixas já criados não mudam sozinhos.
Arquivos: supabase/migrations/20261203000065_caixa_saldo_anterior.sql, supabase/tests/database/061_caixa_saldo_anterior.test.sql, web/src/paginas/VanCaixa.tsx, web/src/lib/caixa.ts, web/src/paginas/CaixasDoDia.tsx
Situação: aprovada: as vans trabalham de segunda a sábado e o saldo continua de um caixa para o outro; avisar o Carlos quando o caixa anterior não foi fechado (Thábata, 04/12)

## D-093 · A · 2026-12-03 · R58 Semana negativa levada para a semana seguinte (sua resposta na D-074)
Dúvida: detalhes que a resposta não fixou.
Escolhi:
1. O desconto entra na **semana aberta atual** da pessoa (a primeira não paga a partir da semana de hoje), o mesmo lugar das correções de semana paga. Se o Carlos pagar uma semana antiga enquanto a seguinte ainda está aberta, o saldo pula para a semana de hoje.
2. Semana **sem nenhum dia trabalhado** e com só o saldo trazido não é paga com R$ 0 (nem pelo "Marcar todos"): aparece "sem dias nesta semana: o saldo negativo continua para a próxima" e o saldo segue sozinho. Assim a dívida não gera um "Pago" de R$ 0 e um aviso por semana.
3. Na tela e no extrato: semana negativa paga mostra "Semana negativa (− R$ 100,00): paga com R$ 0…"; na seguinte, "Saldo da semana de dd/mm: − R$ 100,00" (ou "Saldo e correção…" quando houve correção junto).
4. Aviso para o Carlos ao pagar a semana negativa; pagar de novo depois de desmarcar resolve o aviso antigo.
5. Por van: a semana negativa soma R$ 0 (o saldo fica na van mais frequente da semana) e na seguinte o saldo sai dessa mesma van; a correção junto segue a van do dia corrigido.
6. Como as correções, a dívida só é procurada nas semanas pagas dos últimos 6 meses: um saldo não descontado em 6 meses (pessoa que parou de trabalhar) some da conta sem aviso.
Alternativa: (1) sempre a semana logo depois da negativa; (2) pagar R$ 0 toda semana mesmo sem dias; (6) sem limite de tempo para dívida.
Se estiver errado: migration nova em `priv.pagar`/`priv.ajustes_empresa`; os dados pagos não precisam mudar.
Arquivos: supabase/migrations/20261203000063_semana_negativa.sql, supabase/tests/database/059_semana_negativa.test.sql, web/src/lib/semana.ts, web/src/lib/extrato.ts, web/src/paginas/PagamentoSemanal.tsx
Situação: item 6: trocar por — **sem prazo**: a dívida da semana negativa nunca some, mesmo depois de 6 meses (procurar em todas as semanas pagas, não só nos últimos 6 meses); o resto aprovado (Thábata, 04/12)

## Nível B

## D-122 · B · 2026-12-04 · R87 Tela e texto da NF do mês
Escolhi: bloco "NF do mês" no fim de Relatórios (mês escolhido no topo), uma linha por prestador com Semana, Comissões, Extra e Total da NF, "Copiar texto" por pessoa e "Baixar planilha" (com a coluna de acertos). Texto copiado: "Olá, José!" / "*Nota fiscal de novembro de 2026*" / "Semana: R$ …" / "Comissões: R$ …" / ("Extra: R$ …" quando houver) / "*Valor da nota: R$ …*" / "*Studio Pet Móvel*".
Se estiver errado: só `web/src/paginas/Relatorios.tsx` e `textoNf` em `web/src/lib/relatorios.ts`.
Situação: aguardando Thábata

## D-120 · B · 2026-12-04 · R69 Extrato em imagem do José Bispo
Escolhi:
1. Na fila "Enviar extrato da semana a cada um", quem recebe por hora aparece com a imagem (PNG, 800 px de largura, modelo `docs/modelos/extrato-bispo.png`) no lugar do texto. Botões: "Compartilhar imagem" (só no celular que compartilha arquivos; o Carlos escolhe a conversa do WhatsApp), "Baixar imagem" e "Abrir conversa no WhatsApp" (abre a conversa da pessoa com "Olá, José! Segue o extrato da semana de dd/mm a dd/mm." para anexar a imagem no computador). O WhatsApp não deixa mandar imagem direto para um número pelo link.
2. Período "Semana de 02/11 a 07/11/2026": de segunda a sábado; o domingo entra só se ele trabalhou.
3. Comissões: uma coluna por tipo que ele teve na semana (os mais frequentes primeiro; "Trimming/Stripping" vira "Trimming" no cabeçalho) e embaixo o valor de cada tipo. O bloco se chama "Tosas" quando há tosa, senão "Comissões". O total vem do banco; o dia a dia é para conferir.
4. G do mês, acertos de semana paga, ajuste e extra aparecem numa linha cada antes dos vales; no resumo, o G soma em "Comissões" e os outros entram como linha própria. "A receber" = total do banco.
5. Dia de ponto pendente aparece com "pendente" em vermelho e a nota de que fica fora até a correção.
Se estiver errado: só `web/src/lib/extratoImagem.ts` e `web/src/componentes/ExtratoImagem.tsx`.
Situação: aguardando Thábata

## D-118 · B · 2026-12-04 · R85 Testes que falhavam de madrugada
Escolhi (só testes; nenhuma função mudou):
1. Nos testes de toque e finalização (`025`, `027`, `058`), antes das 4h de Brasília o cenário inteiro vai para ontem às 23:59 (atendimentos de ontem, toques de ontem); no resto do dia, como antes. O teste de "hora no futuro vira a do servidor" usa um atendimento de hoje de verdade (cliente H), porque a hora do servidor já é de hoje.
2. No teste do ponto da van (`032`), o cenário cabe em 25 minutos (antes, 3 horas); **entre 0h e 0h30** de Brasília os 14 testes do ponto da van são pulados (o dia ainda não tem esse tempo e a van só marca hora de hoje, nunca no futuro). Fora dessa meia hora, rodam sempre.
3. `056` e `037`: horas do ponto de ontem fixas (8h e 16h) e entrada da correção nunca antes da meia-noite de hoje.
4. `scripts/banco_local/testar.sh` aceita `RELOGIO='2026-12-04 00:30:00 -03'` (precisa de `faketime`) para rodar a suíte em qualquer horário. Conferido verde às 00:00:05, 00:00:40, 00:10, 00:30, 03:59, 04:00, 12:00, 23:50 e 31/12 23:59.
Se estiver errado: só os arquivos de teste citados.
Situação: aguardando Thábata

## D-117 · B · 2026-12-04 · R84 App da van abre sem sinal
Escolhi: o celular guarda o último acesso confirmado pelo banco (nome, perfil e van; nada de cliente) e, sem sinal, abre direto com ele, mostrando a lista do dia guardada. Assim que o banco responde, vale a resposta dele: acesso recusado (van desativada ou senha trocada) ou "Sair" esquecem o acesso e apagam as listas. Limite: um celular perdido **sem sinal** continua vendo a lista do dia guardada até pegar sinal (a lista é só de hoje e ontem).
Se estiver errado: só `web/src/auth/sessao.tsx`.
Situação: aguardando Thábata

## D-116 · B · 2026-12-04 · R81 Dados no celular ao sair e fontes
Escolhi:
1. Ao **sair**, ou quando o banco responde que o acesso não existe (van desativada, senha trocada), o celular apaga as listas guardadas (nomes, endereços, recados, caixa, ponto e os avisos que a equipe ainda não confirmou com "Ok" — o Carlos já recebeu esses avisos pelo banco). As ações ainda não enviadas ficam (D-036). Sem sinal nada é apagado.
2. "Sair" tira a sessão do celular na hora, mesmo sem sinal.
3. As fontes (Barlow Condensed e Source Sans 3) vêm do próprio site, não do Google, e ficam guardadas no celular.
Se estiver errado: só `web/src/auth/sessao.tsx` e `web/src/lib/fila.ts`.
Situação: aguardando Thábata

## D-113 · B · 2026-12-04 · T80 Restauração do backup
Dúvida: como restaurar num projeto Supabase novo sem abrir permissões.
Escolhi:
1. Ordem: logins (`auth.dump`) → `scripts/preparar_restauracao.sql` (tira as permissões padrão que o Supabase dá a tabelas e funções novas; sem isso, a revisão mediu 49 funções liberadas para quem não está logado) → `esquema.dump` → `scripts/restaurar_extras.sql` (tempo real, projeção das 5h, bucket das fotos) → `supabase migration repair` de cada migration.
2. Teste automático de ida e volta no Postgres temporário (`scripts/banco_local/testar_restauracao.sh`): mesmas linhas (clientes, serviços, usuários, logins) e mesmas permissões (grants de tabela e coluna, funções liberadas, políticas, uso do esquema priv). Não está no GitHub Actions (roda à mão).
Limite: não foi testado contra um Supabase de verdade; vale fazer um ensaio uma vez num projeto de teste antes de precisar.
Se estiver errado: só os scripts e o passo 10 do `docs/publicacao.md`.
Arquivos: docs/publicacao.md (seção 10), scripts/preparar_restauracao.sql, scripts/restaurar_extras.sql, scripts/banco_local/testar_restauracao.sh, CLAUDE.md
Situação: aguardando Thábata

## D-111 · B · 2026-12-04 · T78 Baixar planilha
Dúvida: a fila falava em "ponto e vírgula" (arquivo .csv), mas o requisito diz ".xlsx, um arquivo por relatório". Vale o requisito.
Escolhi:
1. Arquivo **.xlsx** gerado no navegador, com uma aba por tabela (o de clientes tem 7 abas: novos, pararam, frequências, condomínios, maiores faturas e as duas esperas). Dinheiro vai como número no formato "R$ #.##0,00" (o Excel mostra com vírgula e dá para somar); datas como texto AAAA-MM-DD.
2. Biblioteca nova só para compactar o arquivo: `fflate` 0.8.2 (pequena, sem dependências).
3. Nome do arquivo: "Relatório {bloco} {mês de ano}.xlsx" e "Despesas {mês de ano}.xlsx".
4. Em Despesas do mês, um arquivo com duas abas: lançamentos (com o valor de cada van) e gastos do caixa das vans.
Se estiver errado: só `web/src/lib/planilha.ts` e as funções `abas…`.
Arquivos: web/src/lib/planilha.ts, web/src/componentes/BotaoPlanilha.tsx, web/src/lib/relatorios.ts, web/src/lib/despesas.ts, web/src/paginas/Relatorios.tsx, web/src/paginas/Despesas.tsx, web/package.json
Situação: aguardando Thábata

## D-110 · B · 2026-12-04 · T77 Tela Relatórios
Dúvida: onde a tela de referência e os dados do banco não batem.
Escolhi:
1. Variação com o mês anterior em valor (+ R$ 235,00, − 3, "igual"), não em porcentagem; verde para mais, vermelho para menos (inclusive no "em aberto", onde mais é pior — fica só a cor do sinal).
2. Motoristas aparecem na mesma tabela de prestadores, com "—" no tempo de serviço (a referência falava de um relatório à parte). Sem a coluna "Van mais frequente" (o banco ainda não devolve).
3. Listas de clientes (novos, pararam, condomínios, maiores faturas, esperas) abrem com um toque; mostram até 10.
4. A tabela de resultado ganhou a coluna "Receitas" (D-099.2).
5. "Baixar planilha" fica para a T78.
Se estiver errado: só `web/src/paginas/Relatorios.tsx`.
Arquivos: web/src/paginas/Relatorios.tsx, web/src/lib/relatorios.ts, web/src/dados/relatorios.ts, web/src/App.tsx, web/src/layout/Layouts.tsx
Situação: aguardando Thábata

## D-109 · B · 2026-12-03 · T76 Relatório de prestadores
Dúvida: como contar os números de cada prestador.
Escolhi:
1. Pela escala do dia: cada pessoa (inclusive motorista) fica com os atendimentos finalizados da van e dia em que estava na escala, até a referência (fim do mês ou hoje).
2. **Pets** um por pet e atendimento; **pets por dia** = pets ÷ dias na escala (uma casa decimal).
3. **Intervalo entre finalizações:** média dos minutos entre um "Finalizado" e o anterior da mesma van e dia.
4. **Esperas** (entregar e buscar) e **tempo de serviço** em minutos, só nos atendimentos com os dois toques; o tempo de serviço mostra "em N de M" (N com "Iniciado", M atendimentos). Motorista sem tempo de serviço.
5. **Tosas** = serviços feitos chamados "Tosa da raça", "Trimming" ou "Stripping" (pelo nome do cadastro). **Recados** = atendimentos com recado da equipe; **problemas** = recados marcados como problema (os dois aparecem).
6. Sem valores de diária, hora ou comissão na resposta.
Se estiver errado: só `public.relatorio_prestadores`.
Arquivos: supabase/migrations/20261203000076_relatorio_prestadores.sql, supabase/tests/database/073_relatorio_prestadores.test.sql
Situação: aguardando Thábata

## D-108 · B · 2026-12-03 · T75 Relatório de clientes
Dúvida: como contar cada lista do relatório de clientes.
Escolhi:
1. Data de referência = último dia do mês (ou hoje, se o mês não terminou).
2. **Pararam:** cliente ativo cujo último atendimento finalizado foi há mais de 60 dias da referência, sem agenda fixa vigente **e** sem atendimento agendado depois da referência (quem já tem dia marcado não parou). A lista mostra todos nessa situação, não só os que "pararam" naquele mês.
3. **Frequências:** só os clientes atendidos no mês, pela agenda fixa vigente na referência; com mais de uma posição vale a mais frequente; duas quinzenais (A+C e B+D, o caso do verde que alterna de van) contam como semanal.
4. Condomínios, maiores faturas e esperas: os 10 primeiros. Esperas em minutos (média), só nos atendimentos do mês com os dois toques, mostrando em quantos. O "No local" é da parada: o segundo cliente do condomínio também espera o primeiro ser atendido.
5. Só id e nome do cliente na resposta (sem telefone nem endereço).
Se estiver errado: só `public.relatorio_clientes`.
Arquivos: supabase/migrations/20261203000075_relatorio_clientes.sql, supabase/tests/database/072_relatorio_clientes.test.sql
Situação: aguardando Thábata

## D-107 · B · 2026-12-03 · T74 Relatórios: números do mês e procedimentos
Dúvida: como contar cada número que o requisito só nomeia.
Escolhi:
1. Tudo conta só atendimentos **finalizados** do mês (pela data); cancelado e serviço desmarcado ficam fora.
2. **Pets atendidos** somam por atendimento: o mesmo pet atendido em 4 dias conta 4. **Clientes ativos** = clientes com ao menos um finalizado no mês. **Média por cliente** = faturamento ÷ clientes ativos.
3. **Procedimentos:** um por pet e serviço em cada atendimento; o detalhe por porte usa o porte do cadastro de hoje.
4. **Em aberto** = o "a cobrar" do Fechamento (dívida acumulada, regra da R49), calculado hoje: o de dezembro já inclui novembro se ainda devido, e o "mês anterior" é o saldo de hoje das faturas dele, não o do fim daquele mês. Mês sem faturas geradas devolve vazio ("—"), não 0. A tela da T77 precisa explicar isso na legenda.
Alternativa: pets distintos no mês; em aberto só do que foi faturado no próprio mês; guardar o em aberto ao fechar o mês.
Se estiver errado: só `priv.numeros_mes` / `public.relatorio_procedimentos`.
Arquivos: supabase/migrations/20261203000074_relatorio_geral.sql, supabase/tests/database/071_relatorio_geral.test.sql
Situação: aguardando Thábata

## D-105 · B · 2026-12-03 · R67 Texto da cobrança
Dúvida: casos que o modelo da cobrança não mostra.
Escolhi:
1. Valor da linha = soma dos serviços feitos daquele pet naquele dia; se um deles não tem preço, a linha inteira sai "a confirmar".
2. "Tosa higiênica" vira "higiênica" quando vem depois do "com" ("banho com higiênica"); sozinha continua "tosa higiênica". Os outros serviços saem com o nome do cadastro em minúsculas.
3. Dois atendimentos do mesmo pet no mesmo dia saem em duas linhas.
Se estiver errado: só `web/src/lib/cobranca.ts` (e o carregamento em `web/src/dados/cobranca.ts`).
Arquivos: web/src/lib/cobranca.ts, web/src/dados/cobranca.ts, docs/requisitos.md
Situação: aguardando Thábata

## D-104 · B · 2026-12-03 · R66 Extrato simples
Dúvida: casos que o modelo do extrato não mostra.
Escolhi:
1. Diárias de valores diferentes na mesma semana (mudança de valor): "Diárias: 30/11, 01/12 = R$ 290,00", sem o "N × R$ X".
2. Dois vales no mesmo dia saem numa linha só, somados ("01/12: − R$ 80,00").
3. Ajuste manual do Carlos: "Ajuste: − R$ 5,00 (motivo)"; saldo negativo trazido: "Saldo da semana de dd/mm: − R$ Z"; correção de semana paga: "Acerto da semana de dd/mm: ± R$ Z".
4. O total não leva mais "(pago)"; a semana negativa continua com a linha "Ficou − R$ … desconto na próxima semana".
5. Quem recebe por hora sai, por enquanto, com "Horas: 8h 00min = R$ …" no mesmo modelo. Thábata (04/12): o José Bispo recebe a imagem semanal da R69 (agora pendente).
Se estiver errado: só `web/src/lib/extrato.ts`.
Arquivos: web/src/lib/extrato.ts, web/src/lib/extrato.test.ts
Situação: aguardando Thábata

## D-102 · B · 2026-12-03 · T73 Tela "Reservas de férias"
Escolhi: tela própria em `/admin/prestadores/reservas`, com o botão "Reservas de férias" no topo de Prestadores. Ao abrir, guarda o mês de hoje (`garantir_reservas`). Um cartão por pessoa: total guardado, valor mensal, mês de início, divisão em percentuais, linha "Saldo de antes" e movimentos; "Usar a reserva" (valor, data de hoje por padrão, observação) mostra o erro do banco quando passa do saldo. "+ Nova reserva" lista só quem ainda não tem reserva; vans em lista suspensa, cada uma uma vez, e a soma tem de dar 100 antes de salvar. Não há "apagar reserva": desmarcar "ativa" pausa. Na divisão só aparecem vans ativas.
Se estiver errado: só a tela (`web/src/paginas/Reservas.tsx`).
Situação: aguardando Thábata

## D-101 · B · 2026-12-03 · T72 Tela "Despesas do mês"
Escolhi: "Despesas" no menu logo depois de Fechamento; abre no mês de hoje. O mesmo formulário lança despesa ou receita avulsa (receita com categoria opcional e sem parcelas). Escolher a categoria DAS esconde a divisão e as parcelas (o banco divide pelo faturamento do mês anterior); se o banco pedir, aparece o quadro com o faturamento de referência de cada van ativa e o botão "Salvar referência e lançar". Categoria só do caixa da van não aparece na lista. A soma do "valor por van" é conferida na tela antes de mandar. Apagar pede motivo; em parcela, caixa "Apagar esta e as seguintes". Totais por van: despesas lançadas, do caixa, total e receitas. Mês fechado: só leitura, com aviso para reabrir no Fechamento.
Se estiver errado: só a tela (`web/src/paginas/Despesas.tsx`).
Situação: aguardando Thábata

## D-092 · B · 2026-12-03 · R57 Botão "Problema" na finalização
Dúvida: o "Problema" pode ir sem recado escrito? E quem desmarca?
Escolhi: pode ir sem texto (a equipe só aperta o botão; no planejamento aparece "Problema (a equipe não deixou recado)"). O botão fica embaixo do campo de recado, vermelho, e vira "⚠ Problema marcado" no toque. Se dois celulares finalizarem o mesmo atendimento, o segundo pode acrescentar o problema, nunca tirar. No card do planejamento, o recado com problema aparece em vermelho no lugar do "Recado da equipe" amarelo. Ainda não há tela para o Carlos desmarcar.
Alternativa: exigir texto para liberar o botão; deixar o Carlos desmarcar pelo card.
Se estiver errado: pequeno (tela da van e um `if` na finalização).
Arquivos: supabase/migrations/20261203000062_recado_problema.sql, web/src/paginas/VanDia.tsx, web/src/paginas/Planejamento.tsx
Situação: aguardando Thábata

## D-076 · B · 2026-12-03 · T60 Comissões e vales na tela da semana
Dúvida: detalhes não descritos.
Escolhi: as comissões pendentes da semana ficam num quadro no alto da tela "Pagamento semanal" (dia, van, cliente, pet, comissão e valor), com "Quem recebe" (só banho e tosa, ativos) e o valor já preenchido com o valor gravado. Em "Dia a dia" de cada pessoa aparecem as comissões dela ("Mudar": outra pessoa ou outro valor; 0 = sem comissão; marca "definida pelo Carlos") e os vales da semana (origem caixa ou Carlos) com "Apagar" (pede motivo; o vale não some, deixa de descontar). "+ Vale" em cada pessoa: dia desta semana até hoje (começa em hoje), valor e observação. Mudar comissão ou vale numa semana já paga segue a regra da D-074 (vira ajuste na semana aberta).
Alternativa: tela separada de vales; valor da pendente pelo valor próprio da pessoa escolhida.
Se estiver errado: só a tela (`web/src/paginas/PagamentoSemanal.tsx`).
Arquivos: web/src/paginas/PagamentoSemanal.tsx, web/src/dados/semana.ts
Situação: aguardando Thábata

## D-075 · B · 2026-12-03 · T59 Tela "Pagamento semanal"
Dúvida: detalhes da tela não descritos.
Escolhi: tela em Prestadores → "Pagamento semanal" (`/admin/prestadores/pagamento`), abre na semana em andamento (domingo a sábado) e volta para semanas anteriores (não avança para semana futura). A semana em andamento se atualiza sozinha a cada minuto e ao voltar para a aba (pausa enquanto um formulário está aberto). Cada pessoa: total, partes (diárias, horas, comissões, extra, vales), correções de semanas pagas, marcas "van avisou diferença", "ponto pendente" (leva ao Ponto daquela semana), "sem valor cadastrado" (leva ao cadastro) e "trabalhando hoje"; "Dia a dia" abre o detalhe. O botão "Pago" fica apagado, com o motivo escrito, quando o banco recusaria (ponto pendente, sem valor, trabalhando, total negativo, nada a pagar). "Marcar todos como pagos" pede confirmação com quantas pessoas e o valor, e depois mostra quem ficou de fora e por quê. Pago mostra quando e quem, e "Desmarcar" pede motivo. Extra: valor e motivo (vazio tira o extra). Comissões pendentes aparecem só como aviso (a lista para resolver é a T60).
Alternativa: atualizar pelo Realtime do Supabase; item próprio no menu.
Se estiver errado: só a tela (`web/src/paginas/PagamentoSemanal.tsx`).
Arquivos: web/src/paginas/PagamentoSemanal.tsx, web/src/lib/semana.ts, web/src/dados/semana.ts, web/src/paginas/Prestadores.tsx, web/src/paginas/PontoAdmin.tsx (abre a semana de `?dia=`), web/src/App.tsx
Situação: aguardando Thábata

## D-071 · B · 2026-12-03 · T55 Tela "Enviar cobranças"
Dúvida: detalhes da tela não descritos.
Escolhi: `/admin/cobrancas?mes=AAAA-MM`, aberta pelo botão "Enviar cobranças" do Fechamento (sem mês, o anterior). Lista as faturas do mês com saldo em aberto (o mesmo valor da página da fatura), não bloqueadas, ainda não enviadas ou marcadas "reenviar", uma por vez ("1 de N"), com o texto pronto editável; "Abrir no WhatsApp" abre o contato pagador principal com o texto; "Enviei · próxima" grava como enviada com o total e o saldo anterior do texto; "Pular esta" só passa para a próxima nesta rodada (ao abrir de novo, ela volta). Sem pagador principal com WhatsApp: em "Pendências", com link para o cliente. Saudação "Boa tarde" com o primeiro nome do pagador principal.
Alternativa: guardar os pulados; marcar enviada ao tocar "Abrir no WhatsApp".
Se estiver errado: só `web/src/paginas/EnviarCobrancas.tsx`.
Arquivos: web/src/paginas/EnviarCobrancas.tsx, web/src/dados/cobranca.ts, web/src/paginas/Fechamento.tsx, teste
Situação: aguardando Thábata

## D-066 · B · 2026-12-03 · T50 Tela da fatura do cliente
Dúvida: detalhes da tela não descritos.
Escolhi: `/admin/faturas/:id`, aberta pelo nome do cliente no Fechamento e pela lista "A conferir". Mostra os atendimentos finalizados por dia (pet · serviço · valor, "(ajustado)" e "sem preço"), saldo anterior, total, pago e em aberto; pagamentos com origem (van ou baixa do Carlos), "Confirmar" nos a conferir e "Estornar" com motivo em qualquer um não estornado. "Dar baixa" já vem com o valor em aberto (o Carlos troca se recebeu menos) e a data de hoje; só aparece na fatura mais recente do cliente (nas antigas, o aviso para dar baixa na seguinte) e só com saldo. Link da página `/f/{token}` com "Copiar link" e "Abrir" (a página em si vem na T53). Em "Caixas do dia", bloco "A conferir" no topo com todos os recebimentos da van ainda não conferidos, de qualquer dia.
Alternativa: "Dar baixa" com o valor vazio; "A conferir" só do dia escolhido.
Se estiver errado: só `web/src/paginas/FaturaCliente.tsx` e `CaixasDoDia.tsx`.
Arquivos: web/src/paginas/FaturaCliente.tsx, web/src/dados/fatura.ts, web/src/lib/fatura.ts, web/src/paginas/CaixasDoDia.tsx, testes
Situação: aguardando Thábata

## D-065 · B · 2026-12-03 · T49 Tela "Fechamento e cobrança"
Dúvida: detalhes da tela não descritos.
Escolhi: abre no mês anterior (o que se cobra a partir do dia 1); em mês aberto e já começado, gera/atualiza as faturas ao abrir (se o banco recusar, mostra o motivo e segue com o que existe); mês fechado só lê. Cartões: "A cobrar" = soma do que está em aberto das faturas do mês (com o saldo antigo), "Enviadas" e "prontas para enviar" (com saldo, não bloqueadas, prontas ou a reenviar), "Pagas" com o que já entrou, "{mês anterior} ainda em aberto" = saldo anterior que chegou nas faturas do mês. "Quem paga" = contato pagador principal; sem ele, "paga no dia" ou "sem pagador". Filtros Todas, Com saldo, Prontas, Enviadas, A conferir, Pagas, Bloqueadas. "Fechar o mês" fica desligado com a lista do porquê (atendimento não finalizado, serviço sem preço, mês ainda não terminou); os atendimentos pendentes têm link para o dia no planejamento. Ainda sem botão de enviar/dar baixa nas linhas (vêm na T50 e T55).
Alternativa: abrir no mês corrente; botões de ação por linha já nesta tela.
Se estiver errado: só `web/src/paginas/Fechamento.tsx` e `web/src/lib/fechamento.ts`.
Arquivos: web/src/paginas/Fechamento.tsx, web/src/lib/fechamento.ts, web/src/dados/fechamento.ts, testes
Situação: aguardando Thábata

## D-044 · B · 2026-12-03 · T35 Caixas do dia (Carlos)
Dúvida: o que a tela "Caixas do dia" faz agora.
Escolhi: nova aba "Caixas": escolhe o dia e mostra, por van, emergência, recebido, gasto, vales, saldo calculado e cada movimento com hora ("Ver cupom" abre a foto por um link de 1 hora). "Conferir e fechar" pede o dinheiro contado (já vem com o calculado), a reposição da emergência e uma observação, e mostra a diferença antes de fechar; fechado, aparece o contado, a diferença e a reposição. "Dar baixa" na fatura fica para a etapa 4 (a fatura ainda não existe): o recebimento de fatura aparece no caixa e o Carlos confere lá.
Alternativa: fechar sem pedir o dinheiro contado.
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/CaixasDoDia.tsx, web/src/dados/caixa.ts
Situação: aguardando Thábata

## Resolvidas

