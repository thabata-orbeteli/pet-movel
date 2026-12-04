# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

## Nível A

## D-121 · A · 2026-12-04 · R87 NF do mês: extra e acertos
Dúvida: a R87 pede decidir o que fazer com o extra e com os acertos de semanas já pagas no valor da NF.
Escolhi: NF = semana (diárias ou horas) + todas as comissões (semanais e o G) + **extra**, das semanas **pagas** com sábado no mês, pelos valores congelados no "Pago". Vales nunca descontam. **Acertos** (ajuste do Carlos e correções de semanas já pagas, sem o saldo negativo levado da R58) aparecem ao lado do nome, **fora do total**: o congelado não separa correção de ganho (ponto, comissão) de correção de vale, e somar tudo descontaria vale da NF. Semana ainda não paga não entra; a tela avisa a semana do mês já terminada sem ninguém pago.
Cuidado (revisão independente): ganho que chega como correção fica fora da NF. Ex.: o Carlos paga a semana na sexta e o sábado entra como correção na semana seguinte; ou uma comissão/G aprovado depois do "Pago" da semana do último sábado.
Alternativa: guardar no congelado a correção separada por tipo (ganho × vale) e somar só a de ganho; ou tirar o extra do total.
Se estiver errado: `trocar por: …`; migration nova em `nf_do_mes` (e, para separar a correção, em `priv.ajustes_empresa`).
Arquivos: supabase/migrations/20261204000079_nf_do_mes.sql, supabase/tests/database/075_nf_do_mes.test.sql, web/src/paginas/Relatorios.tsx, web/src/lib/relatorios.ts, web/src/dados/relatorios.ts
Situação: aguardando Thábata

## D-119 · A · 2026-12-04 · R69 Horas do José Bispo: arredondar por dia ou pela semana
Dúvida: a D-072 (aprovada) arredonda o valor das horas **por dia** e soma os dias; a planilha de novembro (e o exemplo da R69) faz **horas da semana × valor da hora**. Na semana de 02/11 a 07/11: por dia dá R$ 852,74 (150,20 + 159,89 + 143,74 + 122,74 + 159,89 + 116,28); pela semana, 44h00 × R$ 19,38 = R$ 852,72. Dois centavos por semana, a favor dele.
Escolhi: não mexer no cálculo do banco (é dinheiro e contrariaria a D-072 aprovada). A imagem mostra o valor do banco e, quando a conta "horas × valor" não bate por centavos, a nota "Valor de cada dia arredondado em centavos."
Alternativa: migration nova em `resumo_semana` para quem recebe por hora: total = arredondar(minutos da semana × valor da hora / 60), e o dia a dia só informativo (cuidado com valor da hora que muda no meio da semana e com semanas já pagas, que ficam congeladas).
Se estiver errado: escreva `trocar por: pela semana`; é uma migration pequena e o teste do extrato passa a esperar R$ 852,72.
Arquivos: web/src/lib/extratoImagem.ts (só exibe), supabase/migrations/20261203000072_g_mensal.sql (cálculo atual, l.94)
Situação: aguardando Thábata

## D-115 · A · 2026-12-04 · T83 Perguntas da revisão final (o que o requisito não diz)
A revisão completa está em `docs/revisao-final.md` (inclui a ordem para o uso real em janeiro e as contas do plano grátis). Precisam de você:
1. **G por padrão do pet (R76):** a ficha do pet tem "G marcado por padrão", mas nada usa isso. Sugestão: na finalização da van o G já vem marcado para esse pet, podendo desmarcar. Ou tirar o campo.
2. **Hidratação e G das banhistas (R77):** hoje só o tosador tem essas comissões liberadas no cadastro inicial; hidratação e G feitos por banhista não geram comissão, sem aviso. Sugestão: liberar as duas para as 4 banhistas e avisar o Carlos quando a pessoa da escala não tiver a comissão liberada. Muda dinheiro: por isso não fiz.
3. **Histórico de alterações (R82):** o registro de "quem mudou o quê" é 76% do crescimento do banco (os 500 MB do plano grátis chegam em uns 2 anos). Sugestão: não registrar os toques da van (já ficam guardados à parte) e guardar o histórico por 2 anos.
4. **Saldo de quem fica devendo dezembro:** o sistema não tem "saldo de abertura" do cliente; a fatura de janeiro nasce sem saldo anterior. Lançar à mão como ajuste, ou criar um campo de saldo inicial?
5. **"Primeiro fechamento até 30/1":** o mês só fecha depois de terminar (a partir de 01/02). Era isso mesmo?
Situação: aguardando Thábata

## D-114 · A · 2026-12-03 · T81 Ataques da etapa 5
Dúvida: o que fazer com o que os ataques acharam.
Escolhi:
1. **Corrigidas (R70, R71, migration 0077):** a van conseguia confirmar que um id de categoria só do mês existia (pela mensagem do "Gastei"); o admin de outra empresa conseguia confirmar que um id era de lançamento parcelado da A (pela mensagem do DAS). Nenhuma das duas revelava valor ou nome, só que o id existia.
2. **Não corrigida, para você decidir (O1, anterior à etapa 5):** quando o admin de outra empresa grava direto numa tabela com um id da A, a mensagem de erro do banco cita um nome de regra diferente do de um id que não existe (ex.: `movimento_caixa_categoria_gasto_id_empresa_fk` × `…_fkey`). Só confirma que o id existe em alguma empresa; não mostra dado. Sugestão: aceitar (o sistema tem uma empresa só, e ids são aleatórios). Alternativa: trocar essas regras por uma única com o mesmo nome (mexe em todas as tabelas).
3. Teste novo `074_ataques_etapa5`: van, anon, admin B, admin desativado e celular perdido contra todas as funções e tabelas da etapa 5; relatórios sem WhatsApp, endereço, Pix, observação ou recado. Ajustei também o teste 037 (falhava perto da meia-noite, sem relação com o sistema).
Se estiver errado: O1 vira tarefa; as correções 1 só mudam mensagens.
Arquivos: supabase/migrations/20261203000077_brechas_t81.sql, supabase/tests/database/074_ataques_etapa5.test.sql, supabase/tests/database/037_corrigir_ponto.test.sql
Situação: aguardando Thábata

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
Situação: aguardando Thábata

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
Situação: aguardando Thábata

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
Situação: aguardando Thábata

## D-100 · A · 2026-12-03 · R63 Vales do resultado congelados no "Pago"
Dúvida: como contar o vale no custo de prestadores quando ele é apagado ou lançado depois da semana paga (D-099.7).
Escolhi: no "Pago", a semana guarda os vales dela por van e, para cada semana paga anterior da pessoa (últimos 6 meses), a mudança de vales desde o pago (vales de agora − congelados − o que outras semanas já levaram), por van. O resultado soma só esses números guardados: apagar o vale depois do pago conta uma vez só; vale atrasado entra uma vez, no mês da semana que descontou; trocar a escala ou apagar o vale não muda a van de um mês já apurado. Se o total de vales da semana antiga não mudou, não se leva só troca de van. O resultado devolve à parte "vales de semanas encerradas e ainda não pagas" (pelo mês do sábado) para a tela avisar; eles só entram no resultado quando a semana é paga.
Alternativa: contar o vale como despesa da van pelo dia em que foi dado (fora do regime de caixa da semana).
Limite: vale lançado ou apagado numa semana já paga só entra no resultado no próximo "Pago" da pessoa (quem saiu da empresa precisa de uma semana paga, mesmo de R$ 0, para acertar). Semanas pagas antes desta mudança são repartidas com os dados de agora.
Se estiver errado: migration nova em `priv.congelar_vales` / `priv.vales_pagos_van`.
Arquivos: supabase/migrations/20261203000071_vales_congelados.sql, supabase/tests/database/068_vales_congelados.test.sql
Situação: aguardando Thábata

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
Situação: aguardando Thábata

## D-098 · A · 2026-12-03 · T70 Reservas de férias
Dúvida: regras das reservas que o requisito não diz.
Escolhi: uma reserva por pessoa (saldo inicial, valor mensal, mês de início, ativa) com percentual por van que soma 100. O "guardado" do mês nasce com a divisão por van congelada (centavos na primeira van em ordem de nome), então mudar os percentuais depois não mexe em meses passados. "Guardar o mês" preenche também os meses abertos que faltaram desde o início da reserva; fechar o mês cria o guardado dele antes de fechar; mês fechado nunca muda. Usar: até o saldo, em mês aberto. Editar não pode deixar o saldo negativo. Ainda não há como desfazer um guardado de mês aberto (ex.: valor mensal mudou no meio do mês): ele fica como foi criado.
Alternativa: começar sempre no mês atual (sem preencher meses passados); recalcular o guardado do mês aberto quando a reserva muda.
Se estiver errado: migration nova em `priv.garantir_reservas_mes` / `salvar_reserva`.
Arquivos: supabase/migrations/20261203000069_reservas.sql, supabase/tests/database/066_reservas.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aguardando Thábata

## D-097 · A · 2026-12-03 · T69 DAS rateado pelo faturamento
Dúvida: como o lançamento do DAS escolhe as vans e o mês.
Escolhi: lançamento na categoria DAS ignora a divisão escolhida e divide pela proporção do faturamento de cada van no mês anterior ao mês de referência (o mesmo faturamento das faturas); van com faturamento 0 fica de fora; centavos na primeira van em ordem de nome. Sem faturamento no mês anterior, vale o faturamento de referência digitado para o mês do DAS; sem os dois, "Digite o faturamento de referência de cada van". O mês de referência do DAS tem de ser o mês da data (o mês em que foi pago). DAS não se parcela. Editar recalcula o rateio com o faturamento de agora (se o mês do DAS estiver aberto).
Alternativa: deixar o Carlos escolher outro mês de referência; congelar a proporção no primeiro lançamento.
Se estiver errado: migration nova em `public.salvar_lancamento` (ramo do DAS) / `priv.pesos_das`.
Arquivos: supabase/migrations/20261203000068_das.sql, supabase/tests/database/065_das.test.sql
Situação: aguardando Thábata

## D-096 · A · 2026-12-03 · T68 Parcelas de cartão
Dúvida: regras das parcelas que o requisito não diz.
Escolhi: de 2 a 24 parcelas; mês de referência e data avançam um mês por parcela (31/01 → 28/02 → 31/03); cada parcela = total ÷ parcelas truncado, centavos na 1ª. Em "valor por van", cada van é parcelada do mesmo jeito (centavos de cada van na 1ª). Mesma categoria, descrição e divisão em todas, ligadas por um grupo com "k/n". Editar mexe só naquela parcela; para mudar o número de parcelas, apagar e lançar de novo. "Esta e as seguintes" apaga só as que estão em mês aberto (as de mês fechado ficam, mesmo a clicada) e diz quantas apagou. Se algum mês do caminho estiver fechado ao lançar, nada é lançado.
Alternativa: guardar um lançamento só com o total e mostrar as parcelas calculadas; permitir mudar o número de parcelas editando.
Se estiver errado: migration nova em `salvar_lancamento` / `apagar_lancamento`; as linhas já lançadas continuam válidas.
Arquivos: supabase/migrations/20261203000067_parcelas.sql, supabase/tests/database/064_parcelas.test.sql
Situação: aguardando Thábata

## D-095 · A · 2026-12-03 · R61 Recebimento sem valor visível entra "a conferir" (sua resposta na D-088)
Dúvida: como aceitar sem teto sem deixar a van descobrir valores escondidos.
Escolhi: quando a van não tem o valor (fatura do mês anterior não gerada, cliente fora da lista da van, cliente do plano como pagamento do dia, serviço sem preço, atendimento de ontem ou de outra van), o recebimento entra como pagamento "a conferir", sem teto, e o Carlos recebe aviso com cliente, valor e motivo; a van vê só "Recebimento guardado. O Carlos vai conferir o valor." Com valor visível, acima do em aberto continua recusado. **Efeito colateral necessário:** enquanto um recebimento desses não for conferido (ou estornado) pelo Carlos, nenhuma van vê o "em aberto" daquele cliente, e um novo recebimento de fatura dele também entra a conferir. A revisão independente mostrou que, sem isso, a van leria o em aberto antes e depois e descobriria o valor escondido (ex.: serviço de outra van).
Alternativa: deixar o em aberto visível e aceitar esse vazamento; ou continuar recusando (como na R54).
Se estiver errado: migration nova em `registrar_recebimento` / `priv.saldo_conhecido`; a marca fica em `pagamento.sem_teto`.
Arquivos: supabase/migrations/20261203000066_recebimento_a_conferir.sql, supabase/tests/database/062_recebimento_a_conferir.test.sql (e 031, 043, 056)
Situação: aguardando Thábata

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
Situação: aguardando Thábata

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
Situação: aguardando Thábata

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

## D-077 · B · 2026-12-03 · T61 Extrato da semana
Dúvida: o texto do extrato não está descrito.
Escolhi: "Olá, {primeiro nome}! Extrato da semana de dd/mm a dd/mm:", depois só as linhas com valor (Diárias: quantidade = valor; Horas: duração = valor; Comissões; Extra (motivo); Ajuste; Correção da semana paga de dd/mm; Vales), "Dia a dia" (dia de ponto pendente aparece como "ponto em conferência"), "Total" ("(pago)" se a semana já foi paga) e "STUDIO PET MÓVEL - Carlos". "Enviar extrato da semana a cada um" abre um por vez, com o texto editável, "Abrir no WhatsApp", "Enviei · próximo" e "Pular"; quem não tem WhatsApp no cadastro vai para "Pendências" com link para o cadastro. O envio não fica gravado no banco (dá para mandar de novo quando quiser).
Alternativa: gravar quando o extrato foi enviado; mandar só o total, sem o dia a dia.
Se estiver errado: `web/src/lib/extrato.ts` (texto) e `web/src/componentes/EnvioExtratos.tsx`.
Arquivos: web/src/lib/extrato.ts, web/src/componentes/EnvioExtratos.tsx, web/src/dados/semana.ts, web/src/paginas/PagamentoSemanal.tsx
Situação: trocada pela Thábata em 2026-12-04 pelo modelo simples → R66 (o de quem recebe por hora aguarda a planilha do Bispo)


## D-037 · B · 2026-12-03 · T28 Lista do dia no celular da van
Dúvida: detalhes de tela da lista do dia.
Escolhi: cada atendimento mostra parada, condomínio e nome (torre e apto), endereço com dois botões ("Waze" e "Maps"), horário (janela e restrição), recado do endereço, quem leva e busca (principal primeiro, com "dono(a)", "portaria"… e sem telefone), cada pet com raça, serviços e observações, e o andamento ("A fazer", "No local 09:05"…). Cancelado aparece riscado, só com o nome. No topo: "x de y finalizados", aviso "Sem sinal · mostrando a lista guardada às HH:MM" e quantas ações faltam enviar. A lista recarrega sozinha quando o Carlos muda algo e quando o sinal volta. Os botões de toque vêm na T29.
Alternativa: um botão só de mapa, escolhendo o aplicativo.
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/VanDia.tsx, web/src/lib/van.ts, web/src/dados/van.ts
Situação: aprovada (Thábata, 2026-12-04): recado para a equipe mantido; quem leva e busca aparece quando o Carlos cadastrou (sem cadastro, nada aparece)

## D-038 · B · 2026-12-03 · T29 Toques no celular da van
Dúvida: como a equipe pula etapas e avisa o Carlos.
Escolhi: um botão grande amarelo que muda de nome (No local → Iniciado → Finalizado → Entregue) e, enquanto o próximo for No local ou Iniciado, um botão menor "Pular para Finalizado". "Finalizado" abre a tela de finalização (serviços feitos marcados; T30 completa com serviço a mais, G e recado). "Avisar o Carlos" aparece só nas duas esperas, com o motivo já escrito ("cliente não trouxe o pet" / "cliente não veio buscar") — um toque só. O toque aparece na hora na lista, com "a enviar", mesmo sem sinal; um "No local" vale para a parada inteira.
Alternativa: pedir o motivo digitado no "Avisar o Carlos".
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/VanDia.tsx, web/src/lib/van.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-039 · B · 2026-12-03 · T30 Finalização no celular da van
Dúvida: detalhes de tela da finalização.
Escolhi: a tela de finalização lista os serviços agendados já marcados (a equipe desmarca o que não fez), "+ Fiz outro serviço" com lista de pets do próprio cliente e lista de serviços (com busca), "Cão muito grande (G)" por pet atendido e recado opcional para o Carlos (até 500 letras). Nenhum valor aparece. Para cliente que paga no dia, depois que o Finalizado chega ao banco aparece só "A receber: R$ …" e o botão "Recebi" (leva ao caixa da van, que vem na T34); sem sinal: "o valor aparece quando o Finalizado for enviado"; algum serviço sem preço: "valor a confirmar com o Carlos". O G não vem pré-marcado pelo cadastro do pet (a van não lê as comissões marcadas por padrão).
Alternativa: pré-marcar o G pelo cadastro do pet (exigiria liberar para a van só essa marca).
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/VanDia.tsx, web/src/dados/van.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-040 · B · 2026-12-03 · T31 Confirmação da escala na van
Dúvida: como a van confirma a escala.
Escolhi: no topo da lista do dia, "Hoje na van: Leonardo (motorista) e José Bispo (tosador)" com "Confere" e "Está diferente". "Está diferente" abre duas listas (Pessoa 1 e Pessoa 2, já preenchidas com a escala) e o botão "Avisar o Carlos". Vai pela fila; sem sinal mostra "Confirmação a enviar". Se o Carlos mudou a escala antes de a confirmação chegar, aparece "O Carlos mudou a escala. Confira de novo." Depois de confirmada, só "✓ Escala confirmada".
Alternativa: tela própria de escala antes da lista.
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/VanDia.tsx, web/src/dados/van.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-043 · B · 2026-12-03 · T34 Tela "Caixa da van"
Dúvida: detalhes da tela do caixa no celular.
Escolhi: menu "Hoje" e "Caixa" no topo do app da van. Sem caixa aberto, a tela pede a emergência e "Abrir o caixa". Depois: "Dinheiro na van agora" (emergência + recebimentos − gastos − vales, contando o que ainda está a enviar) e três botões: "− Gastei" (categoria, valor e foto do cupom, reduzida no celular para ~150 KB e enviada junto quando houver sinal), "+ Recebi" (cliente atendido hoje pela van, "pagamento de hoje" ou "fatura do mês", valor) e "Vale" (pessoa, valor). O "Recebi" da lista do dia abre o caixa com o cliente já escolhido. Se o valor não bater, a equipe vê "Valor diferente: esperado R$ X, recebido R$ Y. O Carlos foi avisado." Para a fatura, só aparecem os clientes que a van atende hoje (a van não lê os outros).
Alternativa: deixar escolher qualquer cliente no "Recebi" de fatura (exigiria liberar para a van a lista de nomes de todos os clientes).
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/VanCaixa.tsx, web/src/lib/caixa.ts, web/src/dados/caixa.ts, web/src/lib/fila.ts, web/src/layout/Layouts.tsx
Situação: aprovada (Thábata, 2026-12-04): o caixa começa com o que sobrou no dia anterior (R60), mais a reposição do Carlos e os recebimentos

## D-046 · B · 2026-12-03 · T37 Tela "Ponto" na van
Dúvida: detalhes da tela do ponto.
Escolhi: aba "Ponto" no app da van. Quem está na escala da van e recebe por hora já vem escolhido (dá para trocar; se não estiver na escala, a tela avisa que o Carlos será avisado). Quatro botões grandes (Entrada, Saí para o almoço, Voltei do almoço, Saída) com a hora de cada um; o próximo esperado fica amarelo e os já marcados ficam travados. "Trabalhado hoje (até agora)" com o almoço marcado; sem sinal, o toque aparece na hora com "a enviar". Nenhum valor em dinheiro.
Alternativa: deixar remarcar um botão (o banco não troca a hora; o Carlos corrige).
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/VanPonto.tsx, web/src/lib/ponto.ts, web/src/dados/ponto.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-048 · B · 2026-12-03 · R33 Ações não aceitas no celular
Dúvida: como a equipe vê e resolve o que o banco recusou.
Escolhi: bloco vermelho "Não aceitas" no topo de Hoje, Caixa e Ponto, com o tipo, a mensagem do banco e os botões "Tentar de novo" e "Descartar" (que pede "Confirmar descarte"; o texto lembra de falar com o Carlos antes). A ação recusada deixa de aparecer como feita: o cartão volta ao que o banco tem e ganha a marca "não aceito"; o saldo do caixa e o ponto não contam a recusada; "N ações a enviar" conta só as que ainda vão.
Alternativa: só o Carlos poder descartar.
Se estiver errado: ajuste de tela.
Arquivos: web/src/componentes/NaoAceitas.tsx, web/src/paginas/VanDia.tsx, web/src/paginas/VanCaixa.tsx, web/src/paginas/VanPonto.tsx
Situação: aprovada (Thábata, 2026-12-04)

## D-051 · B · 2026-12-03 · R37 Avisos da van que não se perdem
Dúvida: onde e como mostrar à equipe as respostas do banco que chegam depois (envio atrasado).
Escolhi: uma faixa amarela no topo do app da van (em Hoje, Caixa e Ponto), uma mensagem por ação, guardada no celular até a equipe tocar "Ok". Entram: "Valor diferente: esperado R$ X, recebido R$ Y. O Carlos foi avisado." (só o total do recebimento, nunca preço por serviço), "Recebimento guardado. O Carlos vai conferir o valor.", "O caixa do dia já tinha sido fechado pelo Carlos. O lançamento foi guardado e ele foi avisado." (gasto, recebimento ou vale) e "Um toque não bateu com a agenda (atendimento mudado ou cancelado). Ficou guardado e o Carlos foi avisado." (toque ou finalização em conflito). A tela do Caixa deixou de mostrar a própria mensagem para não repetir.
Alternativa: mostrar só na tela do Caixa; ou sumir sozinha depois de um tempo.
Se estiver errado: textos e lugar mudam em `web/src/lib/respostasVan.ts` e `web/src/componentes/RespostasVan.tsx`.
Arquivos: web/src/lib/respostasVan.ts, web/src/componentes/RespostasVan.tsx, web/src/layout/Layouts.tsx, web/src/paginas/VanCaixa.tsx
Situação: aprovada (Thábata, 2026-12-04)

## D-052 · B · 2026-12-03 · R39 Alerta de espera com fim
Dúvida: quando o alerta de espera do card (cliente não trouxe o pet / não veio buscar) deve parar de acender.
Escolhi: alerta por tempo e "Avisar o Carlos" só acendem no dia de hoje (Brasília); dia passado abre sem alertas. O alerta por tempo some 2 h depois do toque que o começou (o "Entregue" é opcional, então o último atendimento do dia não fica vermelho para sempre). "Avisar o Carlos" de hoje continua até a van tocar outro atendimento.
Alternativa: outro teto (1 h, 4 h) ou o Carlos dispensar o alerta à mão.
Se estiver errado: trocar `ALERTA_MAXIMO_MIN` em `web/src/lib/planejamento.ts`.
Arquivos: web/src/lib/planejamento.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-053 · B · 2026-12-03 · R40 Foto do cupom recusada e app desatualizado
Dúvida: o que fazer quando o Storage recusa a foto do cupom de vez, e quando o banco não reconhece a função (app antigo).
Escolhi: recusa definitiva da foto (4xx, menos 408, 409, 429 e token vencido) → o gasto é enviado sem a foto e aparece no topo do app "A foto do cupom não foi enviada: o gasto foi guardado sem ela. Mostre o cupom ao Carlos." (a foto não fica guardada). 409 = já enviada, segue com a foto. Rede, 5xx, 429 e token vencido continuam esperando. `PGRST2xx` vira erro definitivo com "O aplicativo está desatualizado. Atualize o aplicativo (feche e abra de novo) e toque em "Tentar de novo"."; as ações seguintes continuam.
Alternativa: guardar a foto no celular para reenviar depois, separada do gasto.
Se estiver errado: `enviarComCupom` em `web/src/lib/fila.ts`.
Arquivos: web/src/lib/fila.ts, web/src/lib/erros.ts, web/src/lib/respostasVan.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-015 · B · 2026-12-03 · T13 Planejamento do dia
Dúvida: detalhes da tela de planejamento não descritos.
Escolhi: dia na URL (`/admin?dia=AAAA-MM-DD`), setas, "Hoje" e escolher data; 3 colunas com a escala no topo (motorista só entre motoristas; banho e tosa entre banhistas e tosadores; escolher quem está em outra van tira de lá; trocar a pessoa pede nova confirmação da van). Arrastar (também no celular) ou ↑ ↓ e "Mover para" (vai para o fim da van escolhida). Cancelar só antes de começar; cancelado fica riscado no fim da coluna e pode ser reativado. Avisos: feriado nacional/estadual; municipal só se houver parada naquela cidade; escalado que marcou "não vem"; van com atendimentos sem motorista ou sem pessoa de banho e tosa. Cabeçalho da van: atendimentos, paradas e pets. Card em alerta (vermelho piscando) quando a van pede ajuda e não tocou nada depois. Avulso já vem com cada pet e o primeiro serviço (normalmente Banho). Ao abrir, a agenda das próximas 8 semanas é completada. Pendente para a etapa 3: alerta automático por tempo de espera (falta o campo de minutos na empresa) e o andamento "a caminho". Como as outras telas, foi testada com o banco simulado, não contra o Supabase.
Alternativa: —
Se estiver errado: regras em web/src/lib/planejamento.ts; tela em web/src/paginas/Planejamento.tsx.
Arquivos: web/src/lib/planejamento.ts, web/src/dados/planejamento.ts, web/src/paginas/Planejamento.tsx, web/src/componentes/AtendimentoAvulso.tsx
Situação: aprovada (Thábata, 2026-12-04)

## D-024 · B · 2026-12-03 · R24 "Editar este dia" no planejamento
Dúvida: detalhes não descritos de reagendar um dia.
Escolhi: função `editar_atendimento` no banco (uma transação; só atendimento "agendado" de hoje em diante). Reagendado ou trocado de van entra no fim da lista do dia de destino e a lista de onde saiu é renumerada. Recusa (em português): dia que já passou, domingo, cliente que já tem atendimento não cancelado no dia de destino, janela pela metade, pet de outro cliente, lista de pets vazia. O botão "Editar este dia" fica em "Mais" do card e só aparece para dia agendado de hoje em diante; depois de reagendar aparece "<cliente> foi para <dia>" com "Ver o dia".
Alternativa: deixar o cliente ter dois atendimentos no mesmo dia; entrar no reagendado na posição que ele tinha.
Se estiver errado: regra em supabase/migrations/20261203000019_editar_atendimento.sql (migration nova para mudar) e tela em web/src/componentes/EditarDia.tsx.
Arquivos: supabase/migrations/20261203000019_editar_atendimento.sql, supabase/tests/database/020_editar_atendimento.test.sql, web/src/componentes/EditarDia.tsx, web/src/paginas/Planejamento.tsx, web/src/dados/planejamento.ts
Situação: aprovada (Thábata, 2026-12-04)

## D-034 · B · 2026-12-03 · T24 Cancelar, reativar e mover
Dúvida: o que o planejamento deixa fazer com atendimento que já começou.
Escolhi: cancelar só enquanto agendado; reativar só cancelado (volta a agendado); cancelado e finalizado não mudam de lugar; depois do "No local"/"Iniciado" dá para reordenar na mesma van, mas não trocar de van. Tudo por funções do banco, com a recusa em português na tela. Mensagens de regra que o banco manda com código de duplicado (ex.: "Esta van já tem motorista neste dia") aparecem como vieram.
Alternativa: travar também a reordenação depois de iniciado.
Se estiver errado: trocar uma condição na função.
Arquivos: supabase/migrations/20261203000028_cancelar_mover.sql, web/src/dados/planejamento.ts, web/src/lib/erros.ts
Situação: aprovada (Thábata, 2026-12-04), exceto o limite de trocar de van depois do "No local": a Thábata pediu para tirar ("vai que algo acontece") → R68

## D-002 · B · 2026-12-02 · T01 Estrutura do projeto
Dúvida: a fila pedia `supabase/config.toml`, mas o Supabase CLI atual (3.x) cria `supabase/config.jsonc`. Além disso, nas sessões na nuvem o Supabase local não sobe (as imagens Docker são bloqueadas), então os testes do banco não rodariam aqui.
Escolhi: manter o `config.jsonc` padrão do CLI 3.x. Criei `scripts/banco_local/testar.sh`, que testa migrations, seed e pgTAP num Postgres comum com um imitador mínimo do Supabase (`shim_supabase.sql`). O GitHub Actions continua testando no Supabase de verdade a cada push e é ele que vale.
Alternativa: fixar o CLI 2.x para ter `config.toml`; ou depender só do Actions para testar o banco.
Se estiver errado: trocar o arquivo de configuração é rápido; o imitador pode ser apagado sem afetar nada em produção.
Arquivos: supabase/config.jsonc, scripts/banco_local/, .github/workflows/testes.yml, CLAUDE.md (Comandos)
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-005 · B · 2026-12-02 · T04 Login por nome
Dúvida: qual e-mail interno fica por trás de cada nome de acesso, e quão tolerante é a digitação.
Escolhi: `<nome>@acesso.studiopetmovel.com.br` (nunca recebe mensagem). O nome digitado perde espaços, acentos, símbolos e maiúsculas; "VAN 1", "van01" e "VAN 01" viram `van01`. Os logins precisam ser criados no Supabase com esses e-mails (admin@…, dev@…, van01@…, van02@…, van03@…), pela tela de Acessos (T10) ou pelo painel.
Alternativa: outro domínio interno, ou exigir o nome exatamente como cadastrado.
Se estiver errado: trocar a constante `DOMINIO_LOGIN` em web/src/lib/login.ts e recriar os e-mails dos logins.
Arquivos: web/src/lib/login.ts, web/src/auth/sessao.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-006 · B · 2026-12-03 · T06 Cadastro de cliente e condomínio
Dúvida: (1) o cadastro deve exigir alguém em cada papel (paga, agenda, leva e busca)? (2) como chamar as formas de cobrança na tela? (3) a tarefa pedia conferir contra o banco local, mas o Supabase local não sobe nas sessões na nuvem.
Escolhi: (1) sim, o cliente só salva com pelo menos um contato em cada papel (um contato pode ter os três). Ao marcar o papel, o primeiro vira principal sozinho; a escolha de outro principal aparece só quando há mais de um no papel. (2) "Mensal (fatura)" para `plano` e "No dia" para `na_hora`. (3) Cliente e contatos são salvos por uma função do banco (`salvar_cliente`, uma transação só), testada no pgTAP; as telas foram testadas com o banco simulado. Vale você abrir a tela de Clientes depois da publicação e cadastrar um cliente de teste.
Alternativa: (1) só avisar, sem impedir, quando faltar papel.
Se estiver errado: (1) é uma linha em web/src/lib/contatos.ts; (2) textos na tela.
Arquivos: web/src/lib/contatos.ts, web/src/paginas/ClienteEditar.tsx, supabase/migrations/20261203000007_salvar_cliente.sql
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-007 · B · 2026-12-03 · T07 Pets na ficha do cliente
Dúvida: detalhes da tela de pets que os requisitos não fixam.
Escolhi: pets só podem ser cadastrados depois de salvar o cliente; o porte é sugerido pela raça (aviso "Sugerido pela raça") e de novo ao trocar a raça; raça sem porte-padrão (SRD) mantém o porte atual; pet novo começa sem porte, que é obrigatório; nascimento no futuro é recusado; a raça só aparece depois da espécie e é limpa se a espécie mudar; comissões marcadas por padrão aparecem só com o nome (sem valor). Espécie e raça novas não são criadas nesta tela (ficam para a tela de preços e raças, T08). Salvar o pet e as comissões padrão são duas gravações separadas: se a segunda falhar, o pet fica salvo e a tela mostra o erro.
Alternativa: função do banco única para pet + comissões (atômica), como a do cliente.
Se estiver errado: textos e regras em web/src/lib/pets.ts e web/src/componentes/PetForm.tsx.
Arquivos: web/src/lib/pets.ts, web/src/dados/pets.ts, web/src/componentes/PetForm.tsx, web/src/paginas/ClienteEditar.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-008 · B · 2026-12-03 · T08 Tela de preços e reajuste
Dúvida: como o reajuste e a tabela funcionam na prática (os requisitos dizem o quê, não como).
Escolhi: o reajuste (função `criar_reajuste`) copia a tabela em vigor na véspera da data de início, aplicando o percentual com arredondamento em centavos, e cria preços de raça novos na mesma data com o mesmo percentual; preços próprios não mudam e aparecem listados na tela. "Valor por serviço" = criar o reajuste com 0% e editar os valores na tabela nova. A primeira tabela também nasce pelo reajuste (0%, qualquer data); depois disso a data de início tem de ser no futuro. Na grade, o valor grava ao sair do campo e campo vazio = sem preço. Serviço novo pode nascer com comissão ligada, com o mesmo nome do serviço. A comissão G (sem serviço) não aparece nesta tela.
Alternativa: reajuste com tela própria de valor por serviço antes de criar.
Se estiver errado: regra em supabase/migrations/20261203000008_reajuste.sql (nova migration para mudar) e tela em web/src/paginas/Precos.tsx.
Arquivos: supabase/migrations/20261203000008_reajuste.sql, web/src/paginas/Precos.tsx, web/src/componentes/PrecosCliente.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-009 · B · 2026-12-03 · T09 Cadastro de prestadores
Dúvida: regras da tela de prestadores que os requisitos não detalham.
Escolhi: valor com vigência nunca apaga o passado (gravar na mesma data corrige aquele registro); a lista mostra o valor vigente hoje, ou "a partir de" quando só há valor futuro. Comissões: todos os tipos ativos podem ser liberados para banhista e tosador (o Carlos decide); valor próprio vazio = usa o padrão, 0 = sem comissão; a seção some para motorista (comissões já gravadas ficam guardadas). Disponibilidade: cada toque no dia alterna sem marcação → vem → não vem → sem marcação e grava na hora; comentário opcional por dia. Valor, comissões e disponibilidade só aparecem depois de salvar o cadastro. Liberar/retirar comissões são gravações separadas, não uma transação.
Alternativa: restringir quais comissões cada função pode ter (tabela "Quem pode ter" dos requisitos).
Se estiver errado: regras em web/src/lib/prestadores.ts e tela em web/src/paginas/PrestadorEditar.tsx.
Arquivos: web/src/lib/prestadores.ts, web/src/dados/prestadores.ts, web/src/paginas/Prestadores.tsx, web/src/paginas/PrestadorEditar.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-010 · B · 2026-12-03 · T10 Vans, feriados, categorias e acessos
Dúvida: como criar logins e trocar senhas sem expor a chave de serviço, e detalhes das telas.
Escolhi: Edge Function `acessos` (só administrador ativo da mesma empresa) cria login, troca senha e ativa/desativa. Trocar senha ou desativar encerra as sessões abertas daquele login (função `encerrar_sessoes`, que só a chave de serviço executa); desativar também bloqueia o login no Supabase. Ninguém desativa o próprio acesso. Senha mínima de 6 caracteres. Não há apagar login nem van (só desativar). O **primeiro** login de administrador tem de ser criado à mão no painel do Supabase (passo a passo vai em docs/publicacao.md, T10b). Feriados por ano, agrupados por mês; cidade só no municipal, com São Bernardo, Santo André e São Caetano prontos na lista. Categorias de gasto com subir/descer.
Alternativa: trocar senha sem derrubar os celulares logados.
Se estiver errado: regras em supabase/functions/acessos/index.ts; telas em web/src/paginas/Acessos.tsx e Cadastros.tsx.
Arquivos: supabase/functions/acessos/, supabase/migrations/20261203000009_acessos.sql, web/src/paginas/Acessos.tsx, web/src/paginas/Cadastros.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-012 · B · 2026-12-03 · R05, R06, R11, R12 Correções de tela da revisão
Dúvida: detalhes das correções.
Escolhi: (R06) cliente que chega da migração com pendência (endereço a completar ou sem contatos) pode ser salvo mesmo incompleto, com aviso "Falta completar: …"; o que for preenchido precisa estar certo; cliente novo segue a regra completa. Lista de clientes com filtro "Só com pendência". (R05) seção "Comissões" na tela de preços: editar valor padrão de qualquer tipo (inclusive G) com botão "Gravar valor", criar tipo novo (com serviço ligado ou marcado pela equipe), desativar; sem renomear nem apagar. (R11) mensagens de erro sempre em português; o aviso de CEP só aparece nas telas de endereço. (R12) campos de valor se esvaziam depois de gravar.
Alternativa: (R06) exigir completar tudo antes de qualquer mudança.
Se estiver errado: regras em web/src/lib/contatos.ts, web/src/lib/erros.ts e web/src/componentes/TiposComissao.tsx.
Arquivos: web/src/lib/contatos.ts, web/src/paginas/ClienteEditar.tsx, web/src/componentes/TiposComissao.tsx, web/src/lib/erros.ts, web/src/componentes/CampoDinheiro.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-014 · B · 2026-12-03 · R14 Registro de alterações na ficha
Dúvida: como mostrar o log de alterações de forma legível.
Escolhi: seção "Quem alterou o quê" na ficha, mais recentes primeiro, 100 por vez ("Ver mais"); frases como "Carlos alterou o Cliente: Recado para a equipe de "x" para "y""; mudanças do mesmo registro, autor e segundo aparecem juntas; alterações feitas por script aparecem como "Sistema/migração"; campos técnicos (ids, datas de criação) ficam escondidos; horário de Brasília.
Alternativa: tela de log separada, com filtros.
Se estiver errado: textos em web/src/lib/historico.ts.
Arquivos: web/src/lib/historico.ts, web/src/componentes/HistoricoCliente.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-019 · B · 2026-12-03 · T17 Importação dos contatos do celular
Dúvida: como casar os nomes salvos no celular com os clientes, e o que fazer na dúvida.
Escolhi: casamento conservador — só entra quando há um único cliente cujo nome bate, ou nome/pet junto com condomínio, torre ou apto (ex.: "Priscila Swiss L622", "Thor Priscila"); empate ou casamento fraco vai para a conferência com até 5 candidatos. O contato criado leva o nome do cliente e os três papéis (paga, agenda, leva e busca), "quem é" vazio. Cliente que já tem contato nunca recebe outro (vai para a conferência se o número for diferente). Números: aceita +55, 0 antes do DDD e celular antigo de 8 dígitos (ganha o 9); descarta fixo e número sem DDD; com vários números, prefere o marcado como celular/WhatsApp. O script não grava no banco: gera um SQL (rodar de novo não duplica).
Alternativa: casamento mais solto, com mais acertos e mais erros.
Se estiver errado: regras no topo de scripts/importar_contatos.py; gerar de novo antes de rodar.
Arquivos: scripts/importar_contatos.py, scripts/testes/test_importar_contatos.py, docs/publicacao.md (4c)
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-022 · B · 2026-12-03 · R22 Primeira passada não gera SQL nem sobrescreve o mapa
Dúvida: sem o mapa, gerar um SQL provisório ou não; e o que fazer se o mapa já existe.
Escolhi: sem `--mapa` o script só gera o mapa e a conferência (para ninguém rodar no Supabase a versão que duplica clientes) e se recusa a sobrescrever um `mapa_agenda.csv` existente (pode ter edições). O mapa lido aceita `;` ou `,` e o arquivo salvo de novo pelo Excel. Texto da planilha que não está no mapa entra pela sugestão e vai para a conferência; "cliente" em branco tira o texto da migração.
Alternativa: gerar também um SQL provisório com a sugestão.
Se estiver errado: mudança pequena em `main` de scripts/migrar_agenda.py.
Arquivos: scripts/migrar_agenda.py
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-023 · B · 2026-12-03 · R23 Agenda fixa na ficha do cliente
Dúvida: como criar posição nova (não havia função no banco; o "A encaixar" grava em vários passos pelo navegador) e como mostrar as posições.
Escolhi: função `criar_recorrencia` no banco (posição + pets/serviços + dias projetados numa transação; data no passado e lista vazia recusadas em português) e um gatilho que recusa pet de outro cliente na posição-padrão (vale também para "mudar para sempre"). Na ficha: posições vigentes e futuras com "Mudar para sempre", "Trocar quinzena" (só quinzenal) e "Encerrar"; as encerradas ficam recolhidas em "Ver encerradas". "Mudar para sempre" manda ao banco só o que mudou (pets e serviços só se mudaram); sem mudança nenhuma avisa "Nada mudou". A data padrão é hoje (ou o início da posição, se ainda não começou). Encerrar pergunta "Sem visitas a partir de" (o dia escolhido já não tem visita).
Alternativa: gravar a posição nova pelo navegador como no "A encaixar"; mostrar as encerradas sempre abertas.
Se estiver errado: textos e layout em web/src/componentes/AgendaFixa.tsx; a função e o gatilho numa migration nova.
Arquivos: supabase/migrations/20261203000018_criar_recorrencia.sql, supabase/tests/database/019_criar_recorrencia.test.sql, web/src/componentes/AgendaFixa.tsx, web/src/lib/agendaFixa.ts, web/src/dados/agendaFixa.ts
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-026 · B · 2026-12-03 · R25 Gravações do planejamento numa transação
Dúvida: regras não descritas ao passar avulso, encaixe e escala para funções do banco.
Escolhi: `criar_atendimento` aceita dia no passado (para registrar um avulso esquecido), mas exige pets do próprio cliente e van ativa; `encaixar_pedido` recusa pedido que não está aberto ("Este pedido já foi encaixado ou cancelado"); `salvar_escala` manteve as regras de antes (a pessoa sai da outra van do dia; motorista no lugar de banho e tosa entra como banhista; trocar apaga a confirmação). A regra nova "pedido encaixado ⇔ aponta para atendimento ou posição" vale para todos os pedidos; se o banco online já tiver algum pedido antigo fora da regra, a migration não falha e a regra passa a valer para os novos e alterados.
Alternativa: recusar avulso em dia passado.
Se estiver errado: migration nova em cima de supabase/migrations/20261203000020_gravacoes_transacao.sql.
Arquivos: supabase/migrations/20261203000020_gravacoes_transacao.sql, supabase/tests/database/021_gravacoes_transacao.test.sql, web/src/dados/planejamento.ts, web/src/dados/encaixe.ts
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-027 · B · 2026-12-03 · R27 Nome do contato importado do celular
Dúvida: o contato criado levava o nome do cliente, e o cliente migrado da AGENDA tem o texto da célula como nome ("Life T4 274"), o que faria o lembrete começar com "Boa tarde, Life!".
Escolhi: o contato leva o nome salvo no celular sem palavras de endereço e de pet: condomínio, torre, apto, palavras com número, bairros abreviados (JD, SC, NP, PQ, Vila, Centro…), nomes dos pets e, quando o nome do cliente tem número, as palavras antes do primeiro número (o prédio). Ex.: "Mariana Life T4 274" → "Mariana"; "RAFAELA R898 BOLINHA" → "Rafaela Bolinha" (Bolinha pode ser pet não cadastrado: os pets migrados se chamam "Pet 1"). Se não sobrar nada, vai o nome do cliente. No casamento, as palavras com número do nome do cliente migrado contam como endereço: "Mariana Life 274" casa com "Life T4 274", e apto diferente não casa.
Alternativa: continuar com o nome do cliente e corrigir à mão.
Se estiver errado: regra em `nome_do_contato` de scripts/importar_contatos.py; o nome do contato se corrige na ficha.
Arquivos: scripts/importar_contatos.py, scripts/amostras/gerar_contatos_amostra.py, scripts/testes/test_importar_contatos.py, docs/publicacao.md (4c)
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-029 · B · 2026-12-03 · T26 Projeção diária às 5h
Dúvida: o que fazer se o banco não tiver o pg_cron.
Escolhi: a migration liga o pg_cron e agenda `projetar_agenda()` todo dia às 8h UTC (5h de Brasília); se a extensão não existir ou não puder ser ligada, ela só avisa e segue (a agenda continua sendo completada ao abrir o planejamento). Rodar de novo não duplica o agendamento. Passo de conferência em docs/publicacao.md (4d).
Alternativa: agendar pelo GitHub Actions.
Se estiver errado: migration nova com `cron.unschedule('projetar-agenda')`.
Arquivos: supabase/migrations/20261203000023_agendar_projecao.sql, docs/publicacao.md
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-035 · B · 2026-12-03 · R30 Limite de toques e funções internas
Dúvida: quanto a van pode registrar num atendimento; quais funções internas o login pode executar.
Escolhi: até 50 registros da van por atendimento (o 51º é recusado com "Muitos toques neste atendimento; fale com o Carlos"); o Carlos não tem limite. As funções internas usadas só nas migrations deixaram de ser executáveis pelo login; as que restam (usadas por permissões, gatilhos e telas do Carlos) ficam numa lista conferida por teste, e função nova fora da lista quebra o teste.
Alternativa: limite maior ou por dia.
Se estiver errado: trocar o número no gatilho.
Arquivos: supabase/migrations/20261203000030_defesa_extra.sql, supabase/tests/database/030_defesa_extra.test.sql
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-055 · B · 2026-12-03 · R42 Tela "Ponto" do Carlos
Dúvida: como organizar a tela de correção do ponto (sem referência visual).
Escolhi: menu "Ponto" (`/admin/ponto`); uma semana por vez, de domingo a sábado (domingo conta na semana seguinte), com ← →; um quadro por pessoa que recebe por hora (inativos só se tiverem ponto na semana), com cada dia: entrada, almoço, saída, horas e total da semana. Dia pendente (sem saída, sem entrada, ou na escala sem ponto) fica em vermelho com o motivo. "Corrigir" em qualquer dia até hoje (inclusive dia sem ponto, que é criado), com as 4 horas, "Não fez almoço" e motivo obrigatório; "não fez almoço" grava saída e volta do almoço iguais à hora da saída. Mostra "Corrigido por … em … · motivo".
Alternativa: semana de segunda a sábado com o domingo à parte; lista só de pendentes.
Se estiver errado: só a tela (`web/src/paginas/PontoAdmin.tsx`, `web/src/lib/pontoAdmin.ts`).
Arquivos: web/src/paginas/PontoAdmin.tsx, web/src/lib/pontoAdmin.ts, web/src/dados/pontoAdmin.ts, web/src/App.tsx, web/src/layout/Layouts.tsx
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-058 · B · 2026-12-03 · T42 Telas de valor, ajuste e correção
Dúvida: onde e como o Carlos vê e muda os valores dos atendimentos.
Escolhi: no planejamento, o card mostra "Previsto R$ X" antes de finalizar e "R$ X" depois, com etiquetas "ajustado" e "N sem preço"; em "Mais", cada serviço com o valor, "Ajustar valor" (novo valor + motivo obrigatório) e, no finalizado, "Corrigir serviços" (marcar/desmarcar, serviço feito a mais com listas de pet e serviço, G só para pet atendido, motivo obrigatório). Serviço sem preço tem "Preencher valor" com o motivo já escrito "Sem preço cadastrado" (pode mudar); preenchido, ele fica marcado "ajustado", porque usa o mesmo `ajustar_valor_item`. Na ficha do cliente, seção nova "Atendimentos" por mês (‹ ›), com quantidade, total (previsto enquanto houver algo não finalizado) e o mesmo bloco de valores em "Valores". O app da van não mudou (teste confere que ele não usa nada disso).
Alternativa: tela própria de valores; "sem preço" preenchido sem a marca "ajustado" (exigiria mudar a função do banco).
Se estiver errado: só front (`ValoresAtendimento.tsx`, `AtendimentosCliente.tsx`).
Arquivos: web/src/componentes/ValoresAtendimento.tsx, web/src/componentes/AtendimentosCliente.tsx, web/src/paginas/Planejamento.tsx, web/src/paginas/ClienteEditar.tsx, web/src/dados/valores.ts, web/src/lib/valores.ts
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-063 · B · 2026-12-03 · T47 "Em aberto" no "+ Recebi" da van
Dúvida: o que a van vê ao escolher "fatura do mês".
Escolhi: só com sinal, ao escolher cliente e "fatura do mês", aparece "Em aberto: R$ X" (negativo com "(crédito do cliente)"); o valor recebido não vem preenchido — a equipe digita o que recebeu. Sem valor para mostrar (cliente fora da lista ou mês não gerado): "Sem valor em aberto para mostrar. Pode guardar; o Carlos confere." Sem sinal: "Sem sinal: não deu para ver o valor em aberto. Pode guardar; o Carlos confere." O recebimento vai pela fila do mesmo jeito, e a resposta ("Valor diferente: esperado…") aparece no topo do app quando entregar (R37). O valor em aberto não fica guardado no celular. Se a primeira resposta se perder na rede, o reenvio só diz "repetido" e a equipe não vê a diferença (o Carlos recebe o aviso do mesmo jeito).
Alternativa: guardar no celular o em aberto dos clientes do dia para mostrar sem sinal; preencher o valor com o em aberto.
Se estiver errado: só `web/src/paginas/VanCaixa.tsx`.
Arquivos: web/src/paginas/VanCaixa.tsx, web/src/paginas/VanCaixa.test.tsx, web/src/dados/caixa.ts
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-067 · B · 2026-12-03 · T51 Pix copia e cola
Dúvida: detalhes do BR Code não descritos.
Escolhi: código estático sem o campo 01 (opcional; o banco trata como reutilizável). Chave conferida por tipo: CNPJ ou CPF com dígitos verificadores, telefone +55, e-mail em minúsculas sem acento, chave aleatória; outra coisa dá erro em português. Nome (até 25) e cidade (até 15) sem acento e só com letras, números e espaço (pontuação vira espaço, porque alguns bancos recusam). Identificador só letras e números até 25, "***" se vazio. Valor com ponto e 2 casas; sem valor (nulo ou zero) o campo some e quem paga digita; valor que arredonda para menos de 1 centavo é recusado. Conferido com o exemplo do manual do Banco Central. Revisão independente aplicada.
Alternativa: aceitar pontuação no nome; código com campo 01 = 11.
Se estiver errado: só `web/src/lib/pix.ts`.
Arquivos: web/src/lib/pix.ts, web/src/lib/pix.test.ts
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-069 · B · 2026-12-03 · T53 Página pública da fatura
Dúvida: textos e comportamentos da página não descritos.
Escolhi: `/f/:token` sem login, no visual do `Fatura.dc.html`: "Resumo de {mês} · {primeiro nome}" (sem nome quando não há pagador principal), valor em aberto em destaque, atendimentos por dia (serviço sem preço aparece "a confirmar"), saldo anterior, total, pago e em aberto; "Copiar Pix copia e cola" com o valor em aberto e identificador "Fatura{AAAAMM}"; "Enviar comprovante" abre o WhatsApp da empresa com "Olá! Segue o comprovante da fatura de {mês}."; rodapé com razão social, CNPJ, WhatsApp, e-mail e site. Paga: "Paga", sem Pix e sem comprovante. Em conferência: sem Pix, com "Aguarde a mensagem do Carlos antes de pagar". Fatura incluída na seguinte já enviada: aviso para usar o link novo. `noindex` na página e `X-Robots-Tag` + `Referrer-Policy: no-referrer` em `web/public/_headers`.
Alternativa: mostrar Pix mesmo em conferência; outro texto para o WhatsApp.
Se estiver errado: só `web/src/paginas/FaturaPublica.tsx`.
Arquivos: web/src/paginas/FaturaPublica.tsx, web/src/dados/faturaPublica.ts, web/public/_headers, teste
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-083 · B · 2026-12-03 · R51 Fatura com serviço sem preço na cobrança
Dúvida: a fatura com serviço sem preço e "em aberto" zero (o único serviço do mês está sem preço) entra nas pendências ou some da cobrança, como as faturas pagas?
Escolhi: entra nas pendências ("serviço sem preço: preencha o valor", com link para a fatura) sempre que ainda não foi enviada ou está para reenviar, mesmo com em aberto zero: o serviço sem preço pode ser justamente o que falta cobrar. "Enviei" recusa no banco enquanto houver serviço sem preço (migration 0054).
Alternativa: só mostrar a pendência quando há valor em aberto.
Se estiver errado: uma linha em `web/src/lib/cobranca.ts` (`filaDeEnvio`).
Arquivos: `supabase/migrations/20261203000054_enviada_sem_preco.sql`, `web/src/lib/cobranca.ts`, `web/src/dados/cobranca.ts`, `web/src/paginas/EnviarCobrancas.tsx`
Situação: aprovada (Thábata, 2026-12-04, em bloco)

## D-084 · B · 2026-12-03 · R53 Vale ou extra para quem não está na semana
Dúvida: quem aparece na lista do "+ Vale ou extra para outra pessoa"?
Escolhi: todos os prestadores ativos (motoristas inclusive) que ainda não estão na semana; o botão fica abaixo da lista, também quando ninguém trabalhou. Depois de escolher a pessoa, "+ Vale" ou "+ Extra" abrem os mesmos formulários das linhas da semana.
Alternativa: incluir inativos (para acertar com quem saiu) ou só banho e tosa.
Se estiver errado: um filtro em `web/src/dados/semana.ts` (`ativos`).
Arquivos: `web/src/paginas/PagamentoSemanal.tsx`, `web/src/dados/semana.ts`
Situação: aprovada (Thábata, 2026-12-04, em bloco)


## D-070 · B · 2026-12-03 · T54 Texto da cobrança
Dúvida: detalhes do texto não descritos no modelo do requisito.
Escolhi: uma linha por dia de atendimento, "DD/MM · Pet (serviço, serviço) · Pet (serviço)", serviços em minúsculas; mês do título em maiúsculas (NOVEMBRO); "Total" = o que falta pagar (saldo anterior + total do mês − o que já foi pago), porque é o valor do Pix da página; "Saldo de {mês anterior}" só quando positivo e "Crédito de {mês anterior}" quando negativo. Saudação sempre "Boa tarde" (o Carlos pode editar o texto antes de enviar, T55). Fila: só a fatura mais recente de cada cliente, com saldo, não bloqueada, ainda não enviada ou marcada "reenviar"; sem pagador principal com WhatsApp vai para "pendências".
Alternativa: "Total" só do mês; saudação pela hora do dia.
Se estiver errado: só `web/src/lib/cobranca.ts`.
Arquivos: web/src/lib/cobranca.ts, web/src/lib/cobranca.test.ts
Situação: trocada pela Thábata em 2026-12-04 → R67


## D-016 · B · 2026-12-03 · T14 A encaixar
Dúvida: detalhes da tela "A encaixar".
Escolhi: pedido = cliente + texto livre; lista do mais antigo para o mais novo, em vermelho depois de 5 dias de espera. "Encaixar" tem "Só uma vez" (data, van, janela opcional, pets e serviços; entra no fim da lista daquela van no dia) e "Fixo" (cria a posição-padrão a partir de uma data e já gera as próximas 8 semanas). "Cancelar pedido" não apaga, só marca cancelado. A tela de referência mostrava "Anotado por" e os pets do pedido: o banco não guarda isso no pedido (quem anotou está no registro de alterações); se quiser na tela, é uma coluna nova.
Alternativa: guardar pets e autor no próprio pedido.
Se estiver errado: regras em web/src/lib/encaixe.ts.
Arquivos: web/src/lib/encaixe.ts, web/src/dados/encaixe.ts, web/src/paginas/AEncaixar.tsx
Situação: aprovada (Thábata, 2026-12-04)

## D-017 · B · 2026-12-03 · T15 Lembretes de amanhã
Dúvida: como preencher o texto do lembrete nos casos não descritos.
Escolhi: um lembrete por cliente (dois atendimentos no dia viram um, com a janela do mais cedo ao mais tarde); serviços em minúsculas ("banho e hidratação"); "do Thor"/"da Lulu" pelo sexo do pet (sem sexo, "do"); vários pets: "banho do Thor e da Lulu"; serviços diferentes por pet: "banho do Thor e banho e tosa da raça da Lulu"; sem janela: "ao longo do dia". O texto pode ser editado antes de abrir o WhatsApp. Clientes sem contato principal de agenda com WhatsApp aparecem no fim como pendência, com link para o cadastro. A marca "aberto" fica só neste aparelho.
Alternativa: lembrete por atendimento.
Se estiver errado: regras em web/src/lib/lembretes.ts.
Arquivos: web/src/lib/lembretes.ts, web/src/paginas/Lembretes.tsx
Situação: aprovada (Thábata, 2026-12-04)


## D-091 · A · 2026-12-03 · Thábata: van do cliente fixo é sugestão
Dúvida: a Thábata pediu para não fixar a van por cliente e deixar o Carlos decidir.
Escolhi (resposta dela): a van da posição-padrão fica como **sugestão**: os atendimentos nascem nela, e o Carlos muda no planejamento só para aquele dia, sem que a mudança fique "para sempre". Alternativas recusadas: cliente sem van (coluna "Sem van" no planejamento) e migração sem van.
Arquivos: docs/fila.md (R62), docs/requisitos.md
Situação: decidida pela Thábata em 2026-12-03 → R62

## D-088 · A · 2026-12-03 · R54 Limites da van (sua resposta na D-078)
Dúvida: detalhes que a resposta não diz.
Escolhi:
1. **Ponto:** vale o dia da hora do celular (Brasília). Toque guardado sem sinal que só chega depois da meia-noite também é recusado e aparece em "Não aceitas" na van; o Carlos lança.
2. **Teto do recebimento** = o que a van já pode ver, para a recusa não revelar valor escondido: fatura → o mesmo "em aberto" de `saldo_em_aberto` (meses terminados); pagamento do dia → serviços finalizados do cliente naquela van e dia, menos o que já recebeu no dia. Abaixo do teto continua entrando com o aviso de diferença.
3. Quando a van não vê valor nenhum (cliente de outra van, cliente do plano como "pagamento do dia", serviço sem preço, fatura do mês anterior ainda não gerada) o recebimento é **recusado** ("A van não tem o valor em aberto deste cliente; peça ao Carlos para lançar"). Antes entrava "a conferir". Atenção: no começo do mês, até o Carlos gerar as faturas, a van não recebe fatura de cliente do plano.
4. Atendimento finalizado ontem e pago hoje (caixa de hoje) é recusado; o Carlos lança.
5. **Vale:** até R$ 100 **por pessoa no dia**, somando os vales do caixa (cinco vales de R$ 100 não passam). Na tela, a lista mostra só quem está na escala da van.
Revisão independente aplicada (reenvio simultâneo continua "repetido"; teto do vale por dia; mensagem própria quando não há valor visível).
Alternativa: (3) continuar aceitando "a conferir" quando a van não vê o valor; (4) aceitar atendimento de ontem; (5) R$ 100 por vale.
Se estiver errado: migration nova em `registrar_recebimento` / `registrar_vale`.
Arquivos: `supabase/migrations/20261203000059_limites_van.sql`, `supabase/tests/database/056_limites_van.test.sql` (e 031, 035, 037, 043, 047), `web/src/paginas/VanCaixa.tsx`, `web/src/dados/caixa.ts`
Situação: aprovada (Thábata, 2026-12-03), exceto o item 3/4: quando a van não tem o valor em aberto (fatura ainda não gerada, serviço sem preço, atendimento de ontem pago hoje), o recebimento **entra 'a conferir'** sem teto e com aviso ao Carlos, em vez de ser recusado → R61. Vale: R$ 100 por pessoa no dia (somado), aprovado

## D-089 · A · 2026-12-03 · R55 Prestadores por van sem proporção (sua resposta na D-080.3)
Dúvida: como levar cada parte do pagamento para "a van onde aconteceu" com o que o banco guarda.
Escolhi:
1. Diária e horas → van da escala do dia (sem escala, a do ponto com entrada). Comissões → van do atendimento. Vale do caixa → van do caixa. Vale do Carlos e extra → van que o Carlos escolhe (lista suspensa obrigatória na tela; o ajuste manual da semana usa a mesma van do extra).
2. Vales e extras lançados antes disso (sem van) e dia sem van nenhuma → "van da semana" da pessoa (a mais frequente; nenhuma: a primeira van ativa).
3. Ajuste de semana já paga → vai para as vans cuja diferença (refeito agora − o que foi pago) tem o mesmo sinal do ajuste, na proporção (ex.: comissão nova na Van 1 → Van 1; vale lançado depois na Van 2 → Van 2).
4. A repartição por van é **congelada no "Pago"**, junto com os valores: o resultado de um mês já apurado não muda com correção posterior (ela entra como ajuste na semana aberta). Semanas pagas antes desta mudança são repartidas com os dados de hoje.
5. Centavo do arredondamento na primeira van em ordem de nome; soma das vans = total pago.
Revisão independente aplicada (ajuste com sinais trocados multiplicava valores; mês apurado mudava; total vazio; van do extra não limpava).
Alternativa: guardar a van em cada linha do detalhe do dia; ajuste sempre na van da semana.
Se estiver errado: migration nova em `priv.repartir_semana`; as semanas já pagas guardam a repartição antiga.
Arquivos: `supabase/migrations/20261203000060_prestadores_van_sem_proporcao.sql`, `supabase/tests/database/053_faturamento_prestadores_van.test.sql`, `web/src/paginas/PagamentoSemanal.tsx`, `web/src/dados/semana.ts`
Situação: aprovada (Thábata, 2026-12-03)

## D-090 · A · 2026-12-03 · R56 Receita avulsa e fluxo de caixa (sua resposta na D-080.1 e D-080.8)
Dúvida: o que entra no fluxo de caixa e como a receita avulsa é lançada.
Escolhi:
1. Receita avulsa = o mesmo lançamento de "Despesas do mês", marcado "receita", com a mesma divisão por van; pode ficar sem categoria.
2. Fluxo de caixa do mês (`fluxo_caixa`), separado do resultado da van: **recebido** (pagamentos de fatura pelo dia do recebimento, do Carlos e da van) + **receitas avulsas** − **despesas** do mês − **gastos do caixa das vans** − **prestadores** (semanas pagas pelo dia do "Pago") − **vales** (pelo dia do vale, porque o dinheiro sai nesse dia e o total pago da semana já vem sem eles).
3. Receitas e despesas lançadas entram pelo **mês de referência** do lançamento (o mesmo de "Despesas do mês"), não pela data.
4. Se a receita avulsa entra no resultado da van fica para a T71 (sugestão: entra como receita da van escolhida).
Alternativa: fluxo só com recebido + receitas − despesas (sem prestadores e caixa); receitas pela data.
Se estiver errado: migration nova em `fluxo_caixa` (só leitura, nada a desfazer).
Arquivos: `supabase/migrations/20261203000061_receita_fluxo_caixa.sql`, `supabase/tests/database/057_fluxo_caixa.test.sql`
Situação: aprovada (Thábata, 2026-12-03); item 4: a receita avulsa entra no resultado da van (ou vans) escolhida (T71)

## D-087 · A · 2026-12-03 · T67 Categorias das despesas do mês
Dúvida: como separar as categorias do "Gastei" da van das categorias de "Despesas do mês", e o que é a categoria fixa "DAS".
Escolhi:
1. Uma lista só (`categoria_gasto`) com "onde aparece": Caixa da van, Despesas do mês ou As duas. As 7 que já existiam ficam "As duas" (nada some de onde já aparecia; o Carlos troca em Cadastros). Categoria nova nasce "As duas".
2. A van só lê as de "Caixa da van" e "As duas" (no banco); o "Gastei" recusa categoria só do mês com a mesma mensagem de categoria inexistente. "Despesas do mês" recusa categoria só da van. Lançamento antigo continua com a categoria dele se ela mudar de lugar depois.
3. "DAS" é fixa: criada em toda empresa, só em Despesas do mês, sem renomear, desativar, mudar de lugar nem apagar (a T69 a reconhece pelo código `das`, não pelo nome).
4. Lista real da sua resposta (D-080.8), só em Despesas do mês: Contador, Produtos, Laços, bandanas e toalhas, Sistemas e telefone, Impostos, Combustível, Estacionamento, Alimentação, Manutenção, Rastreador, Transporte e Diversos (este já existia e continua nas duas). Entra no banco online pela migration 0058, sem apagar nem renomear as 7 do caixa da van ("Gasolina" e "Combustível" convivem; o Carlos desativa a que sobrar).
5. Escolha de "onde aparece" em 3 botões (lista fixa curta, como a abrangência do feriado), não lista suspensa.
Alternativa: duas tabelas de categorias; as antigas só no caixa da van; DAS renomeável.
Se estiver errado: migration nova pequena; tela só em Cadastros.
Arquivos: `supabase/migrations/20261203000057_categoria_uso.sql`, `supabase/migrations/20261203000058_categorias_reais.sql`, `supabase/seed.sql`, `supabase/tests/database/055_categoria_uso.test.sql`, `web/src/paginas/Cadastros.tsx`, `web/src/dados/cadastros.ts`, `web/src/dados/caixa.ts`
Situação: aprovada (Thábata, 2026-12-03)


## D-033 · A · 2026-12-03 · T23 Finalização e valor a receber
Dúvida: detalhes não descritos da finalização pela van e pelo Carlos.
Escolhi: a van manda os serviços que fez; os da lista ficam "feito", os outros "não feito" (não cobram); precisa de pelo menos um feito. "+ Fiz outro serviço" só com pet ativo do cliente e serviço ativo. G por pet atendido. Recado até 500 letras. Valores e comissões gravados na mesma hora (D-032). Reenvio com o mesmo id = repetido; outro celular finalizando de novo com o mesmo conteúdo = repetido; com conteúdo diferente = não muda nada e o Carlos confere (aviso). Conflitos iguais aos toques (D-031); se o Carlos tirou um serviço enquanto a van estava sem sinal, a finalização entra mesmo assim (ignora o que não existe mais) e avisa; serviço que o Carlos pôs depois do toque fica sem marcar e conta como feito, para ele conferir. O Carlos pode finalizar depois qualquer dia passado ou de hoje (não o futuro), sem conflito. Valor a receber: só o total, só cliente que paga no dia, só finalizado e da van de quem chama (ontem a amanhã); se algum serviço feito estiver sem preço, nada aparece (a tela pede para falar com o Carlos). Revisado por outro modelo; os achados foram corrigidos.
Alternativa: lista vazia = "todos os agendados" (mais fácil para o Carlos no "esqueceu"); mostrar o total parcial quando falta preço.
Se estiver errado: migration nova; nenhuma tela usa ainda (T30).
Arquivos: supabase/migrations/20261203000027_finalizar_atendimento.sql, supabase/tests/database/027_finalizar_atendimento.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-032 · A · 2026-12-03 · T22 Valores e comissões gravados
Dúvida: regras de dinheiro não descritas na gravação de valores e comissões.
Escolhi: ao finalizar, cada serviço feito (ou ainda não desmarcado) grava o preço vigente na data (pet → cliente → raça → tabela); sem preço grava vazio, não bloqueia e avisa o Carlos; o que foi gravado nunca muda sozinho (reajuste, regravar). Preço cadastrado depois não preenche o vazio: o Carlos usa o ajuste (com motivo; o original fica vazio). Comissões são calculadas uma vez por atendimento: a pessoa de banho e tosa da escala recebe se tiver a comissão liberada (valor próprio ou padrão; valor 0 = sem); escala com gente mas ninguém liberado = sem comissão; ninguém de banho e tosa na escala ou duas liberadas = pendente com o valor padrão, para o Carlos decidir; motorista nunca. Mudar escala ou liberações depois não refaz (o Carlos corrige pela comissão do atendimento). O G é o tipo ativo "marcado pela equipe" (o mais antigo, se houver mais de um), só para pet com serviço feito. Corrigido junto: `preco_vigente` passou a usar só a tabela de preços da empresa do pet. Revisado por outro modelo; os achados foram corrigidos.
Alternativa: recalcular comissões ao regravar; G pelo nome "G"; bloquear finalização sem preço.
Se estiver errado: migration nova; nenhuma tela usa ainda (T23/T30 e etapa 4).
Arquivos: supabase/migrations/20261203000026_valores_comissoes.sql, supabase/tests/database/026_valores_comissoes.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-031 · A · 2026-12-03 · T21 Toques da van e conflitos com o Carlos
Dúvida: o que fazer quando o toque da van chega depois de o Carlos mudar o atendimento, e detalhes não descritos dos toques.
Escolhi: todo toque fica guardado (evento com hora do celular e do servidor; hora no futuro vira a do servidor; reenvio do mesmo id não duplica). Atendimento cancelado, passado para outra van ou para outro dia depois do toque: o evento fica, o Carlos recebe aviso e o atendimento fica "para conferir", mas as horas e a situação **não** mudam (uma ação antiga não estraga o plano novo). Carlos mudou serviços/pets/data e voltou, na mesma van e dia, depois do toque: o toque é aplicado e o Carlos recebe aviso. A van só registra no que é dela ou no que saiu dela depois do toque, até 7 dias. Horas nunca são sobrescritas. "No local" vale para a parada. "Avisar o Carlos" exige motivo (até 200 letras); um aviso antigo chegando depois não apaga um mais novo. "A caminho": quando todos da parada estão finalizados ou entregues (finalizado sem entregue conta), a parada seguinte fica "a caminho" com a maior hora de fim. O admin pode usar a mesma função sem contar como mudança de plano. Revisado por outro modelo; os achados foram corrigidos.
Alternativa: aplicar as horas mesmo em cancelado/movido (o requisito diz "o registro é aplicado"), deixando o Carlos desfazer.
Se estiver errado: trocar uma linha na função (`v_aplica`); nenhuma tela usa ainda (T29).
Arquivos: supabase/migrations/20261203000025_registrar_evento.sql, supabase/tests/database/025_registrar_evento.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-030 · A · 2026-12-03 · T20 Confirmação da escala pela van
Dúvida: regras não descritas da confirmação da escala.
Escolhi: o celular manda sempre a lista de quem viu na escala. "Confere" só confirma se a lista ainda for a da escala; se o Carlos trocou alguém enquanto a van estava sem sinal, a resposta é "mudou" e a tela pergunta de novo. "Está diferente" aceita 1 ou 2 pessoas cadastradas e ativas, não muda a escala e cria um aviso para o Carlos ("Van 1 em 03/12: na van estão Angélica e Leonardo; na escala, Larissa e Leonardo."); se a lista for igual à escala, vale como confirmação. O mesmo aviso não se repete no mesmo dia (nem depois de marcado como visto). Van sem ninguém na escala que toca "Confere" gera aviso em vez de confirmar. Só no próprio dia. Qualquer troca de pessoa feita pelo Carlos desfaz a confirmação da van inteira (antes, só da linha trocada). O limite de 1 motorista e 1 pessoa de banho e tosa por van e dia é um gatilho (não índice único), para a publicação não falhar nem apagar nada se o banco online já tiver duplicados antigos; a mensagem sai em português. Revisado por outro modelo; os achados foram corrigidos.
Alternativa: aceitar 3 pessoas no "Está diferente" (ajudante); permitir confirmar o dia anterior (fila que só reenvia no dia seguinte).
Se estiver errado: migration nova pequena; nenhuma tela da van usa ainda (T31).
Arquivos: supabase/migrations/20261203000024_escala_confirmar.sql, supabase/tests/database/024_escala_confirmar.test.sql, supabase/tests/database/021_gravacoes_transacao.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-028 · A · 2026-12-03 · T19 Estrutura da van no banco
Dúvida: detalhes não descritos da estrutura da etapa 3.
Escolhi: alerta de espera padrão 10 minutos (1 a 120). "Plano alterado pelo Carlos" (`plano_alterado_em`) = admin muda data, van, situação ou pets/serviços de um atendimento que já existia; não contam reordenar, janela, a projeção da agenda, o avulso recém-criado e os toques da van (mesmo se o admin usar as funções da van). Eventos da van guardam o id gerado no celular (reenvio não duplica) e o resultado (aplicado, repetido, conflito). Avisos guardam tipo, atendimento, van e dia, texto e quem resolveu; se o dia some da projeção, o aviso fica (sem o atendimento). A projeção nunca apaga nem muda um dia que tem registro da van. A van passa a ler todos os pets ativos dos clientes dela (para "+ Fiz outro serviço"); da equipe, só id e nome. Paradas: atendimentos seguidos no mesmo condomínio; casa é sempre parada sozinha; cancelado não separa. Revisado por outro modelo; os achados foram corrigidos.
Alternativa: janela também contar como mudança de plano; a van ler só os pets da lista.
Se estiver errado: migration nova; nenhuma tela usa ainda.
Arquivos: supabase/migrations/20261203000022_van_estrutura.sql, supabase/tests/database/023_van_estrutura.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-025 · A · 2026-12-03 · R26 Cliente com duas posições no mesmo dia
Dúvida: quando o cliente tem duas posições-padrão que caem no mesmo dia (ex.: banho semanal na terça e tosa mensal na terça), a projeção criava dois atendimentos se rodasse tudo junto e um só (sem os itens da segunda) se rodasse uma posição por vez.
Escolhi: um atendimento por cliente e dia, com os pets e serviços de todas as posições que caem no dia. Van, ordem e janela vêm da posição com menor número na lista (empate: a de menor id) quando o dia é criado. Nos dias que ninguém mexeu, a projeção mantém os pets e serviços iguais aos das posições (tira o que nenhuma posição tem mais, põe o que falta; o "a mais" da van não é mexido). Encerrar ou mudar uma das posições tira só os itens dela; se a posição "dona" do dia sai, o dia continua com a outra. Dia que você mexeu, já começado ou avulso não muda.
Alternativa: um atendimento por cliente, dia e van (duas posições em vans diferentes no mesmo dia virariam dois atendimentos).
Se estiver errado: migration nova trocando `projetar_agenda` e `priv.refazer_dias`; ainda não há agenda real migrada.
Arquivos: supabase/migrations/20261203000021_projecao_um_por_dia.sql, supabase/tests/database/022_projecao_um_por_dia.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-021 · A · 2026-12-03 · R22 Mapa da AGENDA (texto → cliente)
Dúvida: na planilha real o texto da célula do mesmo cliente muda entre as semanas ("LIFE T4 274 13:30 / 15:30" e "LIFE T4 274 14:30 / 15:30"; "F344 1" e "F344 4"; "JD STELLA 1" e "JD STELLA 2") e cada texto virava um cliente. Também não estava claro o que é o número solto no fim.
Escolhi: a migração passa a ter duas passadas. A primeira gera `mapa_agenda.csv` (texto → cliente, nº de pets, restrição de horário, sugestões de "mesmo cliente que…") para você e o Carlos editarem; só a segunda, com `--mapa`, gera o SQL. Na sugestão: horários saem do nome para a restrição de horário do cliente; número solto de 1 algarismo (não colado a uma letra de bloco) é nº de pets; números de 2 ou mais algarismos ficam no nome (apartamento). Textos que ficam iguais depois disso já vêm com o mesmo cliente (juntados) e aparecem na conferência; parecidos (mesmo apartamento, ou um nome contido no outro) aparecem como sugestão, sem juntar. Na planilha real: 128 textos → 123 clientes sugeridos; 5 pares juntados (Cerâmica N14, F344, I 378, Jd Stella, Life T4 274). Cliente que, depois de juntar, cai em duas vans no mesmo dia vai para a conferência (aconteceu com "Cerâmica N14" na quinta: falta juntar "N14 1" no mapa).
Alternativa: juntar automaticamente também os parecidos; ou tratar o número solto como parte do nome.
Se estiver errado: é só editar o mapa antes de rodar; a regra de sugestão está em `sugerir` e `parecidos` em scripts/migrar_agenda.py. "Jd Stella 1/2" (terça, Van 1 A+C e Van 3 B+D) pode ser duas clientes diferentes do Jardim Stella: conferir com o Carlos.
Arquivos: scripts/migrar_agenda.py, scripts/amostras/gerar_agenda_amostra.py, scripts/testes/test_migrar_agenda.py, docs/publicacao.md (4b)
Situação: aprovada (Thábata, 2026-12-03)

## D-020 · A · 2026-12-03 · R21 Verde que alterna de van na AGENDA
Dúvida: na planilha real, muitos clientes verdes (semanais) aparecem numa van nas semanas A e C e em outra van nas semanas B e D (ex.: Van 1 ⇄ Van 3 no mesmo dia). A primeira versão do script os tratava como semanais nas duas vans, o que duplicaria cerca de um terço da agenda.
Escolhi: verde que aparece só em A+C ou só em B+D vira uma posição quinzenal daquela van; o cliente fica com duas posições quinzenais (uma em cada van), o que reproduz exatamente a planilha. Semanal só quando aparece nas 4 semanas na mesma van e dia.
Alternativa: uma posição semanal só, numa van, e o Carlos ajusta as semanas da outra à mão.
Se estiver errado: regra em `classificar` de scripts/migrar_agenda.py; a migração ainda não foi rodada (falta também a R22).
Arquivos: scripts/migrar_agenda.py, scripts/testes/test_migrar_agenda.py
Situação: aprovada (Thábata, 2026-12-03)

## D-018 · A · 2026-12-03 · T16 Migração da AGENDA.xlsx
Dúvida: a planilha só tem o texto da célula (ex.: "RESERVA T1 131", "MICHELE (3)"), sem nome de pet, espécie, porte ou serviço.
Escolhi: o script gera um SQL para você rodar no Supabase (não grava direto). Cada texto diferente vira um cliente (o texto vira o nome; "SC" preenche a cidade São Caetano do Sul e "NP" o bairro Nova Petrópolis), marcado "completar endereço". Os pets entram como "Pet 1", "Pet 2"… (pelo número entre parênteses; sem número, 1 pet), Cão, porte M, com observação "conferir", e a posição-padrão com Banho. O mesmo texto na mesma van e dia é o mesmo cliente; verde = semanal (se não aparecer nas 4 semanas, vai para a conferência), azul = quinzenal A+C ou B+D; outras cores ficam de fora e vão para a conferência. Números soltos no fim do texto (ex.: "ANA TABOÃO 2") ficam no nome — não sei se são pets. As posições começam numa segunda que você escolhe.
Alternativa: esperar a exportação do Pet Control para cruzar nomes de pets antes de migrar.
Se estiver errado: o SQL é uma transação só; dá para gerar de novo com outra regra antes de rodar. Depois de rodar, apagar é manual.
Arquivos: scripts/migrar_agenda.py, scripts/amostras/gerar_agenda_amostra.py, scripts/testes/test_migrar_agenda.py, docs/publicacao.md (4b)
Situação: aprovada (Thábata, 2026-12-03)

## D-013 · A · 2026-12-03 · T12 Modelo da agenda
Dúvida: como guardar a posição-padrão, a agenda projetada e as mudanças "para sempre" (os requisitos dizem o quê, não como), e quanto a van enxerga.
Escolhi: cada posição-padrão é uma `recorrencia` com vigência (início e fim) e seus pets/serviços-padrão; "para sempre" encerra a posição na data e cria outra (o histórico fica); se a data for o próprio início, corrige no lugar. A agenda projetada são atendimentos de verdade gerados para 8 semanas; os dias que ninguém mexeu são ajustados no lugar (mesmo id), os que deixam de cair saem; o que o Carlos alterou (data, van, janela, cancelar) fica como ele deixou — reordenar não conta como alteração. Cliente desativado encerra as posições e tira os dias futuros não alterados. A van lê só clientes, pets e condomínios dos atendimentos da van de ontem, hoje e amanhã (para a lista funcionar sem sinal) e, de contatos, só nome e "quem é" de leva e busca, sem telefone. Mensal: "1ª a 4ª" ou "última" semana do mês. A janela de horário é opcional (clientes migrados não têm).
Alternativa: guardar só a regra e calcular a agenda na hora (sem atendimentos projetados); ou van vendo só o dia de hoje.
Se estiver errado: mudança de modelo antes da etapa 3 é barata; depois que a van usar, fica cara.
Arquivos: supabase/migrations/20261203000016_agenda.sql, supabase/tests/database/017_agenda.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-003 · A · 2026-12-02 · T02 Migration 0004 (endereço, contato, mês financeiro)
Dúvida: a tarefa não dizia (1) se cliente de condomínio precisa de CEP próprio; (2) como marcar migrado sem CEP; (3) o valor de "quem é" de contatos importados sem essa informação; (4) se a van lê as comissões marcadas por padrão do pet; (5) a qual mês se refere o faturamento de referência do DAS.
Escolhi: (1) cliente de condomínio usa o CEP do condomínio; condomínio também exige CEP. (2) campo `completar_endereco` em cliente e condomínio, que só script de migração (sem login) consegue ligar e que sai sozinho ao receber CEP. (3) "quem é" pode ficar vazio (= não informado). (4) `pet_comissao_padrao` só o admin lê; a finalização (etapa 3) usa por dentro do banco. (5) o faturamento de referência fica no mês cujo DAS é rateado. Também troquei `endereco` (texto livre) por `rua` + `numero` em cliente e condomínio, sem perder dado.
Alternativa: (1) copiar CEP do condomínio para o cliente; (3) padrão "dono"; (4) liberar para a van ver que o pet já vem com G marcado.
Se estiver errado: mudanças pequenas numa migration nova; nenhuma tela usa ainda.
Arquivos: supabase/migrations/20261202000004_decisoes_0212.sql, supabase/tests/database/004_decisoes_0212.test.sql
Situação: aprovada (Thábata, 2026-12-03)


## D-056 · A · 2026-12-03 · T41 Corrigir atendimento finalizado
Dúvida: o que acontece com valores e comissões quando o Carlos corrige os serviços de um atendimento já finalizado.
Escolhi: `corrigir_atendimento_finalizado` (só o Carlos, motivo obrigatório) regrava o que foi feito e o G. Serviço que passa a contar e não tem valor ganha o preço vigente na data do atendimento; serviço desmarcado deixa de contar, mas o valor gravado dele não é apagado (todo total soma só os serviços feitos; remarcar volta o mesmo valor); valor ajustado à mão não muda. As comissões automáticas do atendimento são refeitas pela escala do dia e pelo cadastro de hoje (como na D-049); as definidas à mão ficam, e se forem de serviço ou G que não conta mais o Carlos recebe aviso; comissão automática de serviço desmarcado sai mesmo se o tipo foi desativado. Serviço sem preço incluído na correção gera aviso. O registro (quem, quando, motivo, o que ficou marcado) vai para uma tabela só do Carlos (`atendimento_correcao`), porque a van lê o atendimento. Pet desativado ainda pode receber serviço na correção (corrigir o passado). `valor_previsto` soma pelo preço vigente na data os serviços que contam e diz quantos estão sem preço; só o Carlos. Quando houver semana paga (T58) e mês fechado (T45), a correção precisa respeitar essas travas.
Alternativa: apagar o valor do serviço desmarcado; refazer só as comissões dos serviços que mudaram (as outras ficariam com o valor da época).
Se estiver errado: migration nova em `corrigir_atendimento_finalizado`.
Arquivos: supabase/migrations/20261203000038_corrigir_finalizado.sql, supabase/tests/database/038_corrigir_finalizado.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-049 · A · 2026-12-03 · R35 Comissão acompanha a correção da escala
Dúvida: o que acontece com as comissões já gravadas quando o Carlos corrige a escala depois (ex.: a van avisou "Está diferente").
Escolhi: ao trocar (ou tirar) a pessoa de banho e tosa de uma van e dia, as comissões automáticas dos atendimentos já finalizados desse dia são refeitas pela escala nova, com o cadastro de hoje (liberações e valores atuais); as que o Carlos definiu ou corrigiu à mão não mudam; comissão de tipo já desativado não é apagada. Tudo fica no registro de alterações e o Carlos recebe um aviso "comissões refeitas" (um por van e dia enquanto não for visto). Trocar o motorista, ou só banhista ↔ tosador da mesma pessoa, não refaz nada. Finalizar e corrigir a escala ao mesmo tempo usam a mesma trava. Na etapa 4, semana já paga não pode ser refeita (anotado na T56/T58).
Alternativa: não refazer sozinho e só avisar o Carlos para corrigir comissão por comissão.
Se estiver errado: tirar o gatilho em migration nova.
Arquivos: supabase/migrations/20261203000034_comissao_segue_escala.sql, supabase/tests/database/034_comissao_segue_escala.test.sql, supabase/tests/database/030_defesa_extra.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-054 · A · 2026-12-03 · R41 Correção do ponto pelo Carlos
Dúvida: regras da correção do ponto (horas pagas) que o requisito não detalha.
Escolhi: `corrigir_ponto` (só o Carlos) regrava as 4 horas do dia com motivo obrigatório, grava quem, quando e por quê, e cria o dia se faltar (sem van). As horas precisam ser do próprio dia (Brasília) e não podem ser futuras; almoço exige entrada e saída; "não fez almoço" = saída e volta iguais (não desconta a 1 h). Corrigir com as 4 horas vazias = falta (0 h). `pontos_pendentes` lista dias passados sem entrada ou sem saída e dias da escala sem ponto; dia de hoje fica fora (ainda em andamento) e dia já corrigido sai da lista. Marcação da van que chega atrasada para um dia passado já corrigido fica só registrada (não muda as horas) e o Carlos recebe aviso. `ponto_de_hoje` agora mostra para qualquer van o dia de hoje de quem recebe por hora (só horas, sem valor, nome ou motivo), para quem bateu entrada na Van 1 não ver botões livres na Van 2. Sem limite para corrigir dias antigos até existir semana paga (T58: correção em semana paga vira ajuste).
Alternativa: marcador explícito de "falta"; aceitar saída depois da meia-noite; deixar a van completar dia corrigido.
Se estiver errado: migration nova ajustando `corrigir_ponto`, `pontos_pendentes` ou `bater_ponto`.
Arquivos: supabase/migrations/20261203000037_corrigir_ponto.sql, supabase/tests/database/037_corrigir_ponto.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-041 · A · 2026-12-03 · T32 Planejamento ao vivo
Dúvida: alerta de espera gravado ou calculado; detalhes do acompanhamento.
Escolhi: o alerta de espera é calculado na tela (não gravado), com o relógio do computador do Carlos: acende quando "No local" sem "Iniciado" ou "Finalizado" sem "Entregue" passa dos minutos definidos em Cadastros → "Alerta de espera" (padrão 10, de 1 a 120), com o texto "cliente não trouxe o pet há 25 min"; "Avisar o Carlos" acende na hora com o motivo da equipe; some quando a van toca qualquer outro atendimento depois. O card mostra "a caminho" (preenchido pelo servidor quando a parada anterior termina) e o recado da equipe. Sino 🔔 no topo com os avisos não vistos (conflitos, escala diferente, sem preço) e "Marcar como visto" (grava quem e quando). "Finalizar pelo Carlos" fica em "Mais", para atendimento de hoje ou de dias passados ainda não finalizado, com os serviços marcados (o Carlos desmarca o que não foi feito).
Alternativa: gravar o alerta no banco (permitiria relatório de alertas, mas precisa de tarefa agendada a cada minuto).
Se estiver errado: ajuste na regra `motivoAlerta` (web/src/lib/planejamento.ts).
Arquivos: web/src/paginas/Planejamento.tsx, web/src/lib/planejamento.ts, web/src/dados/planejamento.ts, web/src/paginas/Cadastros.tsx, web/src/dados/cadastros.ts
Situação: aprovada (Thábata, 2026-12-03)

## D-047 · A · 2026-12-03 · R31 "Não atendido"
Dúvida: o que fazer com atendimento que começou (ex.: "No local" na parada) e não aconteceu.
Escolhi: no card do planejamento, em "Mais", o botão "Não atendido" (só para atendimento em andamento) pede o motivo (vem "Cliente não trouxe o pet", editável) e cancela; as horas e os toques da van ficam guardados, e o motivo fica no atendimento e no registro de alterações. Finalizado continua sem cancelar. Reativar um "não atendido" volta para "em andamento" (a van já tinha tocado) e tira o motivo. Pendente (já existia antes): se o cliente tem posição fixa no mesmo dia e o atendimento cancelado era avulso ou movido, a projeção pode criar outro dia projetado.
Alternativa: situação própria "não atendido" em vez de "cancelado".
Se estiver errado: migration nova pequena.
Arquivos: supabase/migrations/20261203000033_nao_atendido.sql, supabase/tests/database/033_nao_atendido.test.sql, web/src/paginas/Planejamento.tsx, web/src/dados/planejamento.ts
Situação: aprovada (Thábata, 2026-12-03)

## D-045 · A · 2026-12-03 · T36 Ponto de quem recebe por hora
Dúvida: regras não descritas do ponto.
Escolhi: um ponto por pessoa e dia (entrada, saí para o almoço, voltei, saída), marcado em qualquer van; só quem recebe por hora e está ativo aparece (quem está na escala da van vem primeiro). Cada toque fica guardado com o id do celular (reenvio não duplica); uma hora já marcada não é trocada por um toque depois (o Carlos corrige). Marcou numa van em que não está na escala: o Carlos recebe aviso (uma vez por pessoa, van e dia). Marcação impossível (ex.: saída antes da entrada) fica guardada e vira aviso. Horas: da entrada à saída menos o almoço marcado; almoço não marcado (ou só metade) desconta 1 hora; sem entrada ou sem saída o dia fica pendente. A van vê só as horas de hoje marcadas nela, nunca valores. O Carlos corrige direto, com registro de quem e quando.
Alternativa: deixar o último toque valer (sobrescrever).
Se estiver errado: migration nova; a tela vem na T37.
Arquivos: supabase/migrations/20261203000032_ponto.sql, supabase/tests/database/032_ponto.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-050 · A · 2026-12-03 · R36 Movimento depois do fechamento do caixa
Dúvida: o que fazer com gasto, recebimento ou vale que chega (ex.: sem sinal) depois que o Carlos fechou o caixa do dia, e como reabrir.
Escolhi: o movimento é gravado marcado "depois do fechamento", fica fora do saldo conferido e o Carlos recebe um aviso por movimento (com tipo, cliente quando é recebimento, valor e hora). A van vê "O caixa do dia já tinha sido fechado… o lançamento foi guardado"; o saldo mostrado na van ("dinheiro na van") conta esses movimentos, porque o dinheiro está lá. Recebimento depois do fechamento não é comparado com o esperado (a van não vê "valor diferente"; o Carlos confere pelo aviso). Em "Caixas do dia" eles aparecem num bloco à parte, com o botão "Reabrir" (motivo obrigatório; grava quem, quando e por quê). Ao reabrir, os movimentos passam a contar no saldo; contado, reposição e observação anteriores ficam na linha até o novo fechamento (o formulário vem preenchido com a reposição e a observação anteriores) e o fechamento antigo fica no registro de alterações. Qualquer dia pode ser reaberto (trava por mês fechado entra na T45). Junto: `fechar_caixa` agora trava o caixa antes de somar (corrige corrida da 0031 em que um movimento em andamento ficava fora do saldo calculado). Vale e recebimento depois do fechamento continuam valendo para o sábado e para a baixa (T57/T46).
Alternativa: comparar também o recebimento depois do fechamento; ou reabrir zerando contado e reposição (a reposição do primeiro fechamento faz o contado do segundo diferir do calculado exatamente por esse valor).
Se estiver errado: mudança pequena em `registrar_recebimento`/`reabrir_caixa` (migration nova) e na tela.
Arquivos: supabase/migrations/20261203000035_caixa_apos_fechamento.sql, supabase/tests/database/035_caixa_apos_fechamento.test.sql, web/src/paginas/CaixasDoDia.tsx, web/src/paginas/VanCaixa.tsx, web/src/dados/caixa.ts
Situação: aprovada (Thábata, 2026-12-03)

## D-042 · A · 2026-12-03 · T33 Caixa da van no banco
Dúvida: regras não descritas do caixa da van.
Escolhi: um caixa por van e dia, aberto com o dinheiro de emergência; se a van registrar algo sem ter aberto, o caixa do dia abre sozinho com emergência zero (o Carlos confere). Gasto (categoria e foto do cupom na pasta da própria van), recebimento (cliente; "do dia" ou "fatura") e vale (pessoa) — cada um com o id do celular (reenvio não duplica), no dia da hora do toque, até 7 dias atrás, até 200 movimentos por caixa. Recebimento "do dia" compara com o total dos atendimentos finalizados do cliente naquela van e dia, descontando o que já foi recebido; se não bater, a van vê "esperado R$ X" e o Carlos recebe aviso. Cliente do plano registrado como "do dia", ou serviço sem preço: a van não vê valor nenhum e o Carlos confere. Fatura: sem comparação até a etapa 4. Caixa já fechado pelo Carlos: o movimento não entra, a van vê "recusado" e o Carlos recebe aviso com o valor. Ao fechar, o Carlos informa o que contou e quanto repôs; o sistema guarda também o saldo calculado. A van lê o próprio caixa de ontem e de hoje, inclusive os vales que registrou. Fotos no armazenamento do Supabase, pasta empresa/van, privadas.
Alternativa: exigir abrir o caixa antes de qualquer movimento; aceitar movimento em caixa fechado e reabrir.
Se estiver errado: migration nova; a tela vem na T34.
Arquivos: supabase/migrations/20261203000031_caixa_van.sql, supabase/tests/database/031_caixa_van.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03): gasto e recebimento da van até 7 dias atrás ficam (o vale passa a ser só no dia, R54). Acrescentado: o caixa começa com o que sobrou no caixa anterior da mesma van; sem caixa anterior, começa com R$ 0 → R60


## D-068 · A · 2026-12-03 · T52 Página da fatura (o que o link mostra)
Dúvida: falta a cidade do recebedor do Pix; regras da página não descritas.
Escolhi: cidade do Pix = "SAO PAULO" (dado de exemplo — **confirme a cidade cadastrada no banco do CNPJ**; fica em `empresa.pix_cidade`) e recebedor "STUDIO PET MOVEL" (`empresa.pix_nome`, sem acento). `fatura_publica(token)` é a única função que o visitante sem login executa; mostra só o primeiro nome do pagador principal (sem pagador principal, nenhum nome, porque o nome do cliente migrado traz o condomínio), o mês, atendimentos por data (pet, serviço, valor), saldo anterior, total, pago, em aberto e os dados públicos da empresa. Token errado, curto ou nulo: a mesma resposta vazia. O em aberto do link é a dívida até aquele mês menos tudo o que o cliente pagou: um link velho zera quando a dívida foi paga (mesmo pagando pela fatura seguinte) e não zera só porque a fatura seguinte existe; se a seguinte já foi enviada, a página indica o link novo. Fatura bloqueada ou com serviço sem preço vem marcada "em conferência" (a página não deve mostrar Pix); pagamento da van ainda não conferido já abate e vem marcado. Revisão independente aplicada.
Alternativa: mostrar o primeiro nome do cliente; esconder a fatura antiga.
Se estiver errado: `update empresa set pix_cidade = '...'`; o resto é migration nova em `fatura_publica`.
Arquivos: supabase/migrations/20261203000045_fatura_publica.sql, supabase/seed.sql, supabase/tests/database/045_fatura_publica.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03). A cidade do CNPJ é São Bernardo do Campo; no Pix o campo tem até 15 letras, então fica 'SAO BERNARDO DO' → R59

## D-061 · A · 2026-12-03 · T45 Fechamento do mês
Dúvida: o que trava e o que continua livre num mês fechado.
Escolhi: `fechar_mes` só depois que o mês terminou, gera/atualiza as faturas e recusa com atendimento agendado ou em andamento e também com serviço sem preço ("Preencha o valor antes de fechar"). Em mês fechado não se cria, muda nem apaga atendimento, serviço do atendimento nem valor gravado (inclusive ajuste e "Corrigir serviços"); pagamento, confirmação e estorno continuam. O que a van ainda manda depois (horas de No local/Iniciado/Entregue, Avisar o Carlos, recado, conferir) continua aceito. Comissão não fecha com o mês (é paga por semana; a trava dela é a semana paga da T58), então correção de escala atrasada ainda refaz comissões. `reabrir_mes` exige motivo e guarda quem, quando e quando estava fechado (`mes_reabertura`); fechar e reabrir só pelas funções. Trava do mês: um fechamento espera as gravações em curso daquele mês. Reabrir um mês antigo e fechar de novo pode mudar o saldo anterior das faturas seguintes (o saldo segue). Revisão independente aplicada.
Alternativa: deixar fechar com serviço sem preço; travar também a comissão pelo mês; recusar toques atrasados da van.
Se estiver errado: migration nova nos gatilhos `*_mes_fechado` / `fechar_mes`.
Arquivos: supabase/migrations/20261203000042_fechamento_mes.sql, supabase/tests/database/042_fechamento_mes.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-059 · A · 2026-12-03 · T43 Fatura e saldo anterior
Dúvida: regras da fatura que o requisito não detalha (mês, quem tem fatura, saldo anterior, ordem de geração, quem escreve).
Escolhi: o mês da fatura é o de `atendimento.data`; todo cliente com atendimento não cancelado no mês tem fatura (inclusive quem paga no dia; zera pela baixa da T46), e também quem tem saldo em aberto de meses anteriores (fatura só de saldo). Total = valores gravados dos serviços feitos dos finalizados; sem preço não soma e vira pendência (`sem_preco`); agendado ou em andamento no mês = `bloqueada`. Saldo anterior = totais − pagamentos não estornados de todas as faturas anteriores do cliente, sempre recalculado (ao gerar e a cada pagamento ou estorno), para pagar novembro depois de gerar dezembro não cobrar duas vezes. Fatura que fica sem nada no mês zera, não é apagada. Não gera mês que ainda não começou nem mês com atendimento de mês anterior sem fatura ("Gere antes as faturas de MM/AAAA"). Token: 64 caracteres hexadecimais aleatórios, nunca muda; ele aparece no registro de alterações (só o Carlos lê). Fatura e pagamento só se escrevem por funções do banco (o Carlos lê, mas não altera token, total nem pagamento à mão). Revisão independente aplicada.
Alternativa: saldo anterior congelado na geração; deixar gerar fora de ordem; apagar fatura que ficou vazia; tirar o token do registro de alterações.
Se estiver errado: migration nova em `gerar_faturas` / `priv.saldo_antes`.
Arquivos: supabase/migrations/20261203000040_fatura.sql, supabase/tests/database/040_fatura.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as regras da fatura)

## D-060 · A · 2026-12-03 · T44 Baixa e situação da fatura
Dúvida: como pagamentos, estorno e situação funcionam quando há várias faturas do mesmo cliente.
Escolhi: o Carlos dá baixa só na fatura mais recente do cliente (ela já carrega o saldo das anteriores; na antiga aparece "O saldo desta fatura já passou para a fatura de MM/AAAA"); a baixa dele já entra conferida; valor maior que o saldo, data futura ou anterior ao mês antes da fatura são recusados. Os pagamentos quitam o mês mais antigo primeiro, e a situação é calculada (nunca digitada): paga (coberta por pagamentos conferidos) → paga a conferir (um pagamento não conferido da van chega nela, mesmo sem cobrir tudo; ao confirmar vira paga ou paga parcial) → paga parcial → enviada → pronta. Fatura sem nada a cobrar fica "paga"; bloqueada sem valor fica "pronta". Estorno: motivo obrigatório, guarda quem e quando, o pagamento fica e deixa de contar; não mexe no caixa da van. As telas filtram "quem deve" pelo saldo, não pela situação. Revisão independente aplicada.
Alternativa: baixa em qualquer fatura; "paga a conferir" só quando o pagamento da van cobre tudo (senão paga parcial); estorno também lança saída no caixa da van.
Se estiver errado: migration nova em `priv.calcular_situacao` / `registrar_pagamento`.
Arquivos: supabase/migrations/20261203000041_baixa.sql, supabase/tests/database/041_baixa.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as regras da fatura)

## D-062 · A · 2026-12-03 · T46 Recebimento na van vira pagamento
Dúvida: em qual fatura entra o que a van recebe, o que ela pode ver e quando comparar.
Escolhi: todo "+ Recebi" (fatura ou do dia, antes ou depois do fechamento do caixa) cria um pagamento "a conferir" na fatura mais recente do cliente (os pagamentos quitam o mais antigo primeiro, então o saldo fecha igual); cliente sem fatura nenhuma ganha a do mês do caixa, já calculada como na geração (se esse mês estiver fechado, a do mês corrente). Quem paga no dia fica zerado quando o Carlos gera o mês. `saldo_em_aberto` devolve só o total da fatura mais recente (já descontando o que está a conferir), só para cliente com atendimento daquela van de ontem a amanhã — inclusive cancelado ou "não atendido", porque a parada esteve na lista dela — e nulo quando o mês anterior ainda não foi gerado. Fatura: valor igual → aplicado; diferente → a van vê o esperado e o Carlos recebe aviso; cliente fora da lista (no dia do caixa e hoje) ou mês anterior não gerado → "conferir", sem valor, com aviso. Recebimento depois do fechamento do caixa continua sem comparação (D-050), mas vira pagamento. O "Do dia" continua comparado como antes. Se a resposta "diferente" se perder na rede, o reenvio só diz "repetido" (anotado na T47). Revisão independente aplicada.
Alternativa: pôr o pagamento do dia na fatura do mês do atendimento (criando fatura no meio do mês); não contar parada cancelada na janela da van.
Se estiver errado: migration nova em `registrar_recebimento` / `priv.garantir_fatura`; os pagamentos ficam e podem ser estornados.
Arquivos: supabase/migrations/20261203000043_recebimento_na_van.sql, supabase/tests/database/043_recebimento_na_van.test.sql, supabase/tests/database/031_caixa_van.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as regras da fatura)

## D-064 · A · 2026-12-03 · T48 Fatura enviada alterada
Dúvida: como a fatura enviada percebe mudanças e quando avisar.
Escolhi: a fatura que já existe passa a acompanhar os atendimentos sozinha (valor gravado, serviço feito, situação, dia ou cliente; ajuste, "Corrigir serviços", atendimento novo, cancelamento): total, sem preço, bloqueio e o saldo anterior dos meses seguintes são recalculados no fim da transação, com a trava de faturas (dois ajustes ao mesmo tempo não se perdem). Fatura nova continua nascendo só pela geração (ou pela van, D-062). "Reenviar" = enviada e com total + saldo anterior diferente do enviado; o Carlos recebe um aviso ligado à fatura (um aberto por vez, com os valores finais), que se resolve sozinho quando a fatura volta a bater ou é reenviada. "Enviei" (`marcar_enviada`) grava o total e o saldo anterior que a tela mostrou; se a fatura mudou no meio, já fica marcada. Fatura bloqueada não se marca como enviada. Fatura antiga enviada também marca e avisa quando muda (a mais recente costuma marcar junto, pelo saldo anterior). `fechar_mes` e `reabrir_mes` passam a pegar a trava do mês antes da de faturas. Revisão independente aplicada.
Alternativa: só recalcular ao gerar faturas de novo (o Carlos precisaria lembrar); avisar só na fatura mais recente.
Se estiver errado: migration nova nos gatilhos `*_refaz_fatura` e `fatura_avisar_reenviar`.
Arquivos: supabase/migrations/20261203000044_fatura_enviada_alterada.sql, supabase/tests/database/044_fatura_enviada_alterada.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as regras da fatura)

## D-057 · A · 2026-12-03 · T42 Valores no planejamento e na ficha
Dúvida: como o planejamento e a ficha leem o valor previsto e o gravado de muitos atendimentos de uma vez (a `valor_previsto` da T41 é um por vez).
Escolhi: função nova `valores_atendimentos(ids)` (só o Carlos; a van recebe "Sem permissão"), uma linha por serviço que conta: antes de finalizar, o previsto pelo preço vigente na data; depois, o valor gravado (vazio = sem preço), com ajustado, motivo e valor original. Cancelado e serviço desmarcado ficam fora; até 500 atendimentos por chamada. Quem vê valores não muda: continua só o Carlos.
Alternativa: chamar `valor_previsto` um atendimento por vez; ler `atendimento_item_valor` direto e calcular o previsto na tela.
Se estiver errado: migration nova trocando a função; as telas só leem por `web/src/dados/valores.ts`.
Arquivos: supabase/migrations/20261203000039_valores_atendimentos.sql, supabase/tests/database/039_valores_atendimentos.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as regras da fatura)


## D-074 · A · 2026-12-03 · T58 Pagar a semana e correções depois do pago
Dúvida: como congelar a semana paga e levar as correções para a semana aberta; o que fazer com total negativo.
Escolhi: "Pago" grava quando, quem e a linha da pessoa como estava (congelada); pagar de novo não muda nada; "Marcar todos" paga quem pode e lista quem ficou e por quê. Não se paga: ponto pendente, valor não cadastrado, ponto de hoje ainda sem saída, nada na semana, ou **total negativo (vales maiores que o ganho) — fica para você e o Carlos decidirem como descontar** (hoje não há como levar saldo negativo para a semana seguinte). O "Pago" confere o total que a tela mostrou e recusa se mudou. Correção depois do pago (ponto, comissão, escala, vale) não muda a semana paga: a diferença é recalculada (total refeito − congelado − o que outras semanas já levaram) e aparece como ajuste na semana aberta atual da pessoa, com a semana de origem; olha só as semanas pagas dos últimos 6 meses. Com isso a comissão refeita pela correção da escala também vira ajuste (no lugar de pular a semana paga com aviso). Valor de diária/hora com vigência dentro de semana já paga é recusado. Desmarcar o pago exige motivo, guarda quem e quando, e só vale para a semana paga mais recente da pessoa. Extra só em semana não paga. Revisão independente aplicada.
Alternativa: gravar cada correção como um lançamento de ajuste; levar total negativo como dívida para a semana seguinte.
Se estiver errado: migration nova em `priv.pagar`/`priv.ajustes_empresa`.
Arquivos: supabase/migrations/20261203000048_pagar_semana.sql, supabase/tests/database/048_pagar_semana.test.sql
Situação: respondida em 2026-12-03 — aprovada, exceto o total negativo: trocar por levar para a semana seguinte (a semana fecha com R$ 0 e o negativo entra como desconto na próxima semana da pessoa, com aviso) → R58

## D-073 · A · 2026-12-03 · T57 Vales
Dúvida: como guardar e corrigir vales.
Escolhi: tabela `vale` (pessoa, dia, valor, origem caixa ou Carlos). O vale registrado pela van nasce sozinho do movimento do caixa, no dia do caixa (reenvio não duplica; vale depois do fechamento do caixa também desconta). O Carlos lança vale com data de até 60 dias atrás (nunca futura). "Apagar" não apaga: guarda quem, quando e por quê, e o vale deixa de descontar; apagar um vale da van não mexe no saldo do caixa (o dinheiro saiu) — serve para vale lançado na pessoa errada, que o Carlos lança de novo na certa. O movimento de vale no caixa e o dia/van de um caixa com movimentos ficam fixos (a correção é sempre pela tela de vales), para o vale nunca divergir do caixa. A semana de pagamento desconta da tabela `vale`. Vale que cair em semana já paga: fica para a T58 decidir (recusar ou levar para a semana aberta). Revisão independente aplicada.
Alternativa: apagar vale da van só pelo caixa; lançar vale com qualquer data.
Se estiver errado: migration nova em `lancar_vale`/`apagar_vale` e nos gatilhos `movimento_vale_fixo`/`caixa_dia_fixo`.
Arquivos: supabase/migrations/20261203000047_vales.sql, supabase/tests/database/047_vales.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03)

## D-086 · A · 2026-12-03 · T66 Despesas do mês
Dúvida: regras dos lançamentos que o requisito não diz.
Escolhi:
1. Formas de divisão: "todas" (todas as vans ativas, igual), "uma", "duas" (igual) e "por van" (valores digitados que precisam somar o total; senão recusa em português). Centavo da divisão igual inteiro na primeira van em ordem de nome (R$ 100,01 em 3 → 33,35 + 33,33 + 33,33).
2. Apagar não some com a linha: marca quem, quando e o motivo (como o vale). Ao editar, a divisão por van é refeita (o registro de alterações guarda a anterior).
3. "Todas" usa as vans ativas no lançamento; ao editar, continua com as mesmas vans (desativar uma van não muda meses passados). Van inativa pode ser escolhida em "uma", "duas" e "por van" (despesa de van que saiu).
4. Categoria inativa não entra em lançamento novo; o lançamento antigo continua com a dele.
5. Limites: valor até R$ 1.000.000; mês de referência de 24 meses atrás a 36 à frente; data até ~13 meses do mês de referência.
6. Mês fechado recusa lançar, editar (de e para o mês fechado) e apagar; reabrir libera.
7. O que é "despesa da van" e o que é "rateio" no resultado fica para a T71 (D-080 item 4).
Alternativa: centavo espalhado uma por van; apagar de verdade; recusar van inativa.
Se estiver errado: só a migration `20261203000056_despesas_mes.sql` (ainda sem tela).
Arquivos: `supabase/migrations/20261203000056_despesas_mes.sql`, `supabase/tests/database/054_despesas_mes.test.sql`, `supabase/tests/database/010_permissoes.test.sql`
Situação: aprovada (Thábata, 2026-12-03)

## D-085 · A · 2026-12-03 · T65 Faturamento e prestadores por van
Dúvida: regras do requisito Financeiro que não estão escritas (ver também D-080, itens 2 e 3).
Escolhi:
1. Faturamento da van = valores gravados dos serviços feitos (ou não marcados) dos atendimentos finalizados com `data` no mês, pela van do atendimento: a mesma conta do total da fatura (a soma das vans bate com as faturas do mês). Serviço sem preço conta 0 até o Carlos preencher.
2. Prestadores pelo regime de caixa: a semana paga entra no mês do sábado da semana (não da data em que o "Pago" foi marcado); semana não paga fica fora; o valor é o total congelado no "Pago" (diárias, horas, comissões, extra, vales, ajustes).
3. O total de cada pessoa é dividido entre as vans pelos dias dela em cada van naquela semana: van da escala; sem escala, van do ponto (só dia com entrada marcada); sem nenhum dia, partes iguais entre as vans ativas (se nenhuma estiver ativa, entre todas). Semana só de ajuste ou extra cai em partes iguais. Centavo do arredondamento na primeira van em ordem de nome.
4. Atenção para a T71: pagar ou desmarcar uma semana antiga, ou desativar uma van, muda o número de um mês passado. A sugestão é a T71 travar isso em mês fechado (ou guardar o resultado ao fechar).
Alternativa: mês pela data do "Pago"; dividir pela van de cada comissão; semana sem dias numa van fixa da pessoa.
Se estiver errado: só a migration `20261203000055_faturamento_prestadores_van.sql` (ainda não usada por tela nenhuma); trocar antes da T71 custa pouco.
Arquivos: `supabase/migrations/20261203000055_faturamento_prestadores_van.sql`, `supabase/tests/database/053_faturamento_prestadores_van.test.sql`
Situação: aprovada (Thábata, 2026-12-03), exceto o item 3 (divisão por dias), trocado pela D-080.3: tudo vai para a van onde aconteceu → R55

## D-082 · A · 2026-12-03 · R49 Em aberto pela dívida acumulada; a van vê só os meses terminados
Dúvida: depois de gerado o mês seguinte, a baixa só entra na fatura mais recente, mas a tela da fatura antiga e o "a cobrar" do Fechamento continuavam mostrando a dívida já paga; e a van via como "em aberto" também o mês em andamento.
Escolhi: o em aberto de cada fatura é a dívida até aquele mês menos tudo o que o cliente pagou (os meses mais antigos são quitados primeiro; é a mesma regra da página do link). O banco calcula e as telas do Fechamento e da fatura mostram esse valor; a fatura antiga traz o link "Dar baixa na fatura de MM/AAAA" (a baixa continua só na mais recente). Na van, "Em aberto" e a comparação do recebimento de fatura usam só os meses já terminados (o mês em andamento ainda não foi cobrado); se o cliente pagou mais do que deve no total, aparece o crédito. Para quem paga no dia, o que ele paga avulso no mês cobre primeiro os serviços do mês; só a sobra abate os meses anteriores. Consequência: cliente do plano que paga na van o mês ainda em andamento como "fatura" gera "valor diferente" (esperado = só os meses terminados) e o Carlos confere.
Alternativa: a tela da fatura antiga aceitar a baixa e o banco lançar na mais recente; a van ver também o mês em andamento.
Se estiver errado: migration nova em `priv.em_aberto_van` (o que a van vê) ou em `registrar_pagamento` (baixa pela fatura antiga).
Arquivos: supabase/migrations/20261203000052_em_aberto_acumulado.sql, supabase/tests/database/051_em_aberto_acumulado.test.sql, web/src/dados/fechamento.ts, web/src/dados/fatura.ts, web/src/lib/fechamento.ts, web/src/paginas/FaturaCliente.tsx, web/src/paginas/Fechamento.tsx
Situação: aprovada (Thábata, 2026-12-03)

## D-081 · A · 2026-12-03 · R48 Consultas do sistema com o nome da ligação entre tabelas
Dúvida: confirmado no Actions — com as duas chaves por ligação (a simples e a "mesma empresa"), o banco online recusava 20 das consultas do sistema (planejamento, app da van, clientes, faturas, cobrança, caixa, semana de pagamento): essas telas não abririam no Supabase de verdade.
Escolhi: dizer em cada consulta qual ligação usar (o nome da chave simples, ex.: `cliente!fatura_cliente_id_fkey(nome)`), sem mexer no banco, e um teste no Actions que roda todas as consultas do sistema contra o banco de teste e fica vermelho se alguma for recusada (inclusive uma consulta nova sem o nome da ligação).
Alternativa: migration que deixa só uma chave por ligação (a "mesma empresa"), mais limpa para quem escrever consultas novas, mas mexe em mais de 60 chaves e nas regras de apagar em cascata.
Se estiver errado: a alternativa é uma migration nova e tirar os nomes das consultas em `web/src/dados/*.ts`.
Arquivos: web/src/dados/*.ts, scripts/fumaca_postgrest.mjs, .github/workflows/testes.yml
Situação: aprovada (Thábata, 2026-12-03, em bloco com as técnicas)

## D-079 · A · 2026-12-03 · R45 Mês fechado sem oráculo
Dúvida: a trava de mês fechado roda antes da permissão; quem não podia escrever ficava sabendo se o mês de uma empresa estava fechado.
Escolhi: quem escreve pelo sistema e não é da empresa da linha (admin de outra empresa, celular perdido, usuário desativado) passa pela trava sem resposta própria e a permissão recusa. A equipe da van da própria empresa continua recebendo "O mês … está fechado" quando tenta escrever direto, porque as funções da van usam a mesma trava (finalizar em mês fechado tem de ser recusado); saber se o mês da própria empresa fechou não mostra preço, comissão nem dado de prestador.
Alternativa: separar a trava das funções da van da trava das escritas diretas (mais código em todas as funções da van).
Se estiver errado: migration nova em `priv.recusar_mes_fechado`.
Arquivos: supabase/migrations/20261203000050_mes_fechado_sem_oraculo.sql, supabase/tests/database/049_ataques_etapa4.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as técnicas)

## D-004 · A · 2026-12-02 · T03 Brechas de permissão fechadas
Dúvida: ao escrever os testes de permissão apareceram brechas: (1) a van conseguia alterar e apagar tipos de comissão pela view `v_tipo_comissao_equipe` (os privilégios padrão do Supabase dão escrita em views, e a view não passa pela RLS); (2) usuário logado podia esvaziar tabelas com TRUNCATE, que a RLS não cobre; (3) visitante sem login usava a sequence do log. Nenhuma muda quem VÊ valores: só tiram escrita indevida.
Escolhi: corrigir na migration 0006 (views só leitura; sem TRUNCATE/REFERENCES/TRIGGER pela API; anon sem sequences e funções) e cobrar no teste `010_permissoes`, que também obriga a classificar toda tabela nova em "van lê" ou "van não lê".
Alternativa: nenhuma razoável; registro porque mexe em permissão.
Se estiver errado: reverter é uma migration de grants, sem perda de dado.
Ainda aberto (não mexi): a van lê hoje todos os clientes e os contatos com WhatsApp; isso fecha na T12 (view sem telefone). A van também lê CNPJ e chave Pix da empresa (tabela `empresa`); parece inofensivo, mas me diga se quer esconder.
Arquivos: supabase/migrations/20261202000006_permissoes.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as técnicas)

## D-011 · A · 2026-12-03 · R03 Celular perdido sai na hora
Dúvida: no Supabase, o token de um celular continua valendo até 1 hora depois de a senha ser trocada. A revisão da etapa 1 apontou que um celular perdido leria clientes nesse intervalo.
Escolhi: as funções de permissão passam a exigir que a sessão do token ainda exista (e não tenha vencido). Trocar a senha ou desativar apaga as sessões, então o celular para de ver tudo na mesma hora. Aproveitei para fazer as permissões serem calculadas uma vez por consulta (medido: 243 ms → 1 ms com 5.000 clientes). Não muda quem vê o quê.
Alternativa: aceitar a janela de até 1 hora.
Se estiver errado: uma migration que volta as funções `priv.*` à versão anterior.
Arquivos: supabase/migrations/20261203000011_sessao_valida.sql, supabase/tests/database/014_sessao.test.sql
Situação: aprovada (Thábata, 2026-12-03, em bloco com as técnicas)

## D-036 · A · 2026-12-03 · T27 Fila offline do celular da van
Dúvida: como o celular guarda e reenvia o que a equipe tocou sem sinal.
Escolhi: cada ação ganha id e hora do celular e fica guardada no celular (IndexedDB) até o banco confirmar; "repetido" também conta como entregue. Envio em ordem: a primeira que falha por sinal segura as seguintes, com espera crescente (2 s até 5 min), e tudo vai na hora quando o sinal volta ou o app volta à tela. Erro de regra do banco (ex.: "Atendimento não encontrado") marca só aquela ação, com a mensagem, e as seguintes continuam; a equipe pode "tentar de novo" ou "descartar" (único jeito de apagar sem confirmação). Sem permissão: a ação espera, renova a sessão e, depois de 3 tentativas, mostra "Este celular está sem permissão… fale com o Carlos" — nunca apaga. Cada ação só vai com o login que a criou (trocar de van no celular não manda ações com a identidade errada). Chamada que não responde em 20 s conta como sem sinal. Duas abas não enviam ao mesmo tempo. Contatos de leva e busca na lista guardada são identificados por cliente + nome.
Alternativa: erro de regra segurar todas as seguintes do mesmo atendimento.
Se estiver errado: ajuste localizado em web/src/lib/fila.ts; as telas da van (T28 em diante) ainda não usam.
Arquivos: web/src/lib/fila.ts, web/src/lib/fila.test.ts, web/package.json (fake-indexeddb só nos testes)
Situação: aprovada (Thábata, 2026-12-03, em bloco com as técnicas)

## D-072 · A · 2026-12-03 · T56 Semana de pagamento
Dúvida: regras do cálculo da semana não descritas.
Escolhi: semana identificada pela segunda-feira, do domingo anterior ao sábado. A forma de pagamento (diária ou hora) passa a ter vigência junto com o valor (`prestador_valor.forma_pagamento`; valor novo sem forma pega a do cadastro naquele momento), e cada dia usa a forma e o valor vigentes no dia — quem passou de diária para hora não recebe horas pelo valor da diária. Diárias: da escala, só até hoje (dia futuro não entra). Horas: do ponto (almoço esquecido desconta 1 h); dia passado sem saída, ou na escala sem ponto nenhum, fica fora do total e marcado "ponto pendente" até o Carlos corrigir (correção sem horas = falta, sem pendência); hoje sem saída = ainda trabalhando. Valor não cadastrado: o dia conta com R$ 0 e a pessoa vem marcada "sem valor". Comissões não pendentes de atendimentos finalizados, pela data do atendimento. Vales do caixa pelo dia do caixa (inclusive os de depois do fechamento). Horas arredondadas por dia (o total é a soma do detalhe). Extra não pode ser negativo (desconto vai em "ajuste", com motivo). Semana paga: a pessoa vem como foi congelada (T58). Revisão independente aplicada.
Alternativa: forma de pagamento só no cadastro (errado quando muda no meio da semana); incluir diárias planejadas no total.
Se estiver errado: migration nova em `priv.dias_semana` / `resumo_semana`.
Arquivos: supabase/migrations/20261203000046_semana_pagamento.sql, supabase/tests/database/046_semana_pagamento.test.sql, supabase/tests/database/010_permissoes.test.sql
Situação: aprovada (Thábata, 2026-12-03). As regras de ponto e horas valem só para quem recebe por hora (hoje o José Bispo); os outros recebem por dia


## D-080 · A · 2026-12-03 · T64 Perguntas para a etapa 5 (e duas da etapa 4)
Dúvida: a revisão da etapa 4 detalhou a etapa 5 (despesas, DAS, reservas, relatórios, backup) e achou regras que o requisito não diz. Cada uma tem uma sugestão já escrita na fila (linha "Decisões embutidas" da etapa 5); responda só onde a sugestão estiver errada.
1. **Baixa com fatura seguinte (R49):** a baixa continua só na fatura mais recente (sugestão: sim, com link na fatura antiga)? Na van, o "Em aberto" inclui o mês em andamento (sugestão: só meses já terminados)?
2. **Regime de caixa dos prestadores:** a semana entra no mês pelo sábado da semana (sugestão) ou pela data em que o "Pago" foi marcado? Semana ainda não paga fica fora (sugestão: fica fora)?
3. **Prestador por van:** quem trabalhou em vans diferentes na semana é dividido pela proporção dos dias em cada van (sugestão), com extra, vales e ajustes na mesma proporção?
4. **Despesa da van × rateio:** "valor específico por van" conta como despesa da van (entra na margem; sugestão) ou como rateio?
5. **DAS:** lançado no mês de referência do faturamento ou no mês do pagamento? A referência digitada vale só enquanto o mês anterior não tem faturamento no sistema (sugestão: sim)?
6. **Reserva de férias:** o valor mensal entra sozinho todo mês, conta no resultado ao guardar e não ao usar, divisão em percentuais (sugestão)? O saldo já guardado de antes não entra em resultado nenhum?
7. **Parcelas:** centavos na primeira parcela; dá para apagar "esta e as seguintes" (sugestão: sim)?
8. **Categorias das despesas do mês:** qual a lista real (da planilha "2026 CONTAS JURIDICA", que não entra no repositório)? O sistema precisa lançar receita avulsa ou só despesa?
9. **Mês fechado:** também trava despesas e reservas daquele mês (sugestão: sim)?
10. **Backup:** guardar como artefato do GitHub por 30 dias (sugestão) ou outro lugar gratuito; quem guarda a chave privada (sugestão: só você); as fotos dos cupons entram?
11. **Exportação:** CSV que abre no Excel (sugestão, sem dependência nova) ou .xlsx?
12. **Definições dos relatórios:** "cliente ativo", "novo", "parou" (60 dias contados de quando), "tosas" e "recado de problema" (hoje o recado da equipe não tem tipo).
Escolhi: seguir as sugestões quando as tarefas chegarem, registrando cada uma de novo na hora.
Alternativa: as de cada item.
Se estiver errado: escreva `trocar por: …` com o número do item.
Arquivos: docs/fila.md (etapa 5 e correções R48–R53)
Resposta da Thábata (03/12, na conversa): 2, 4, 6, 7 e 10 (sem as fotos dos cupons) aprovadas como sugeridas. Trocar:
1. A baixa quita sempre a fatura mais antiga primeiro; o que sobra pode pagar parte da atual. Na van, o "Em aberto" continua só com os meses terminados. Fluxo de caixa (e, no futuro, NF): o pagamento entra no mês em que foi **recebido**. Fechamento e resultado da van continuam pelo **faturado** (atendimentos do mês).
3. Nada de proporção de dias: tudo vai para a van onde aconteceu (diárias, horas, comissões, vales lançados na van). O **extra** e o vale lançado pelo Carlos ficam na van que o Carlos escolher. O **ajuste** (correção de semana já paga) vai para a van do dia corrigido.
5. O DAS entra no mês em que foi **pago**. O rateio pelo faturamento continua.
8. Categorias em ~12 grupos, com o fornecedor na descrição: Contador, Produtos (Ecodog etc.), Laços, bandanas e toalhas, Sistemas e telefone, Impostos (DAS, INSS, ISS, IPVA), Combustível, Estacionamento, Alimentação, Manutenção, Rastreador, Transporte (Uber), Diversos. O sistema também lança **receita avulsa** (ex.: Petlove, venda de produto).
9. Mês fechado trava despesas e reservas também; reabrir com motivo ("vai que esqueceu").
11. Exportação em **.xlsx**.
12. "Parou" = 60 dias sem atendimento finalizado, contados do último; cliente com agenda fixa ativa não conta. "Recado de problema": botão "Problema" na finalização da van (o recado marcado vira problema). As outras definições seguem a sugestão.
Situação: respondida em 2026-12-03 → R54–R57 e etapa 5 atualizada

## D-078 · A · 2026-12-03 · T62 Limites que hoje são por desenho (da revisão de ataque da etapa 4)
Dúvida: a revisão de ataque achou comportamentos que não são brecha de permissão, mas deixam a van mexer em dinheiro sem aviso. Não mudei nada; preciso que você diga se ficam assim.
1. **Ponto em semana paga:** a van pode bater entrada e saída de até 7 dias atrás para quem recebe por hora; se a semana já foi paga, a diferença vira ajuste na semana aberta (ex.: 18 h = R$ 340) e só há aviso se a pessoa não estava na escala.
2. **Recebimento sem teto:** a van pode registrar recebimento de fatura de até R$ 100.000; a página da fatura passa a mostrar "em aberto R$ 0" até o Carlos estornar (há aviso para conferir).
3. **Vale sem aviso:** a van pode lançar vale de até R$ 100.000 para qualquer prestador ativo, mesmo fora da escala daquela van, sem aviso.
4. **Link da fatura:** quem tem o link lê aquela fatura (é assim por desenho; o link não tem senha).
Escolhi: manter como está e registrar.
Alternativa: (1) toque de ponto em semana paga vira pendência para o Carlos; (2) e (3) teto por toque (ex.: R$ 2.000) e aviso para vale de pessoa fora da escala.
Se estiver errado: uma migration por item (`bater_ponto`, `registrar_recebimento`, `registrar_vale`).
Arquivos: supabase/tests/database/049_ataques_etapa4.test.sql (só os testes; nenhuma regra mudou)
Resposta da Thábata (03/12, na conversa):
1. A van só bate ponto **no próprio dia**. Outros dias, só o Carlos lança ou corrige.
2. Teto do recebimento na van = o valor em aberto do cliente; acima disso, só o Carlos. O aviso para o Carlos confirmar continua.
3. A van lança vale de no máximo **R$ 100**, só no dia, e só para quem está na escala daquela van naquele dia. Acima disso, só o Carlos.
4. Aprovado: o link sem senha fica.
Situação: respondida em 2026-12-03 → R54


## D-001 · A · 2026-12-02 · Escala da van
Dúvida: você disse que cada van leva uma pessoa só para banho e tosa (a banhista ou o José Bispo). Mas a tela de planejamento desenhada antes mostra a Van 2 com "Larissa, José Bispo e Rubens" (banhista + tosador + motorista).
Escolhi: os requisitos seguem o que você disse (motorista + 1 pessoa). O banco não vai impedir 2 pessoas; se acontecer, a comissão de hidratação ou de G fica pendente para o Carlos decidir.
Alternativa: tratar banhista + tosador juntos como caso normal, com a regra "hidratação e G vão para a banhista quando o tosador estiver junto".
Se estiver errado: muda só a regra de quem recebe a comissão, sem mudar o banco.
Arquivos: docs/requisitos.md (Escala, Comissões)
Situação: resolvida em 02/12 — sempre 2 pessoas: motorista + banhista, ou motorista + tosador; nunca banhista e tosador juntos.

