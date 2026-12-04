# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-125.

## Nível A

## D-123 · A · 2026-12-04 · S03 Correções de ganho na NF e no resultado
Dúvida: detalhes que as respostas da D-099, D-100 e D-121 não fixaram.
Escolhi:
1. A correção de uma semana paga passa a ter duas partes: **ganho** (diárias, horas, comissões, G) e **vale**. Só o ganho entra na NF e no resultado, no mês em que a semana que recebeu a correção é paga.
2. **Ajuste à mão do Carlos** (o campo "ajuste", com motivo) fica **fora** da NF e do resultado, porque não está na sua lista (diárias/horas + comissões + G + extra). Aparece ao lado do nome na NF.
3. No resultado, a correção de ganho entra na **van da semana de origem** (a van onde a pessoa mais trabalhou naquela semana).
4. Correção que se anula na conta da pessoa (ex.: diária esquecida de R$ 100 e vale de R$ 100 na mesma semana paga) não aparece no extrato nem na tela, mas o ganho dela conta na NF e no resultado.
Alternativa: (2) somar o ajuste à mão no resultado (é dinheiro que saiu ou deixou de sair); (3) repartir a correção pela van de cada dia corrigido.
Se estiver errado: `trocar por: …`; migration nova em `priv.partes_ganho` e `nf_do_mes`.
Arquivos: supabase/migrations/20261204000082_ganho_sem_vales.sql, supabase/tests/database/068_ganho_congelado.test.sql, 075_nf_do_mes.test.sql, web/src/paginas/Relatorios.tsx
Situação: item 2: trocar por — o **ajuste à mão do Carlos entra na NF** (e no resultado), como o extra; o resto aprovado (Thábata, 04/12)

## Nível B

## D-125 · B · 2026-12-04 · S09 Ajuste à mão na fatura
Escolhi:
1. Na tela da fatura do cliente, bloco "Ajustes da fatura" com "Ajustar a fatura": valor, "É desconto" e motivo (obrigatório). O ajuste entra no total da fatura, no em aberto e no saldo do mês seguinte; o **motivo aparece para o cliente** no texto da cobrança e na página da fatura (ex.: "- Saldo de dezembro - R$ 150,00").
2. Errou: lance outro ajuste com o valor contrário (não há "apagar"; fica o histórico).
3. O ajuste não é faturamento do mês: o "faturado" do fechamento, o resultado por van e os relatórios continuam só com os serviços. Em "maiores faturas" (Relatórios › Clientes) a fatura aparece com o ajuste.
4. Desconto maior que os serviços (serviço cancelado depois do desconto): a fatura fica em R$ 0, sem erro.
5. Mês fechado não aceita ajuste (reabrir o mês antes).
Limite: o ajuste se lança na tela de uma fatura que já existe; quem ficou devendo dezembro e não tiver atendimento em janeiro ainda não aparece na lista de faturas (o banco já cria a fatura pelo ajuste; falta um botão na ficha do cliente, se precisar).
Se estiver errado: `web/src/componentes/AjustesFatura.tsx`, `web/src/lib/cobranca.ts`; regras na migration 0085.
Situação: aguardando Thábata

## D-124 · B · 2026-12-04 · S06 O que conta como "toque" no histórico
Dúvida: a D-115.3 tira os toques da van do histórico; o toque também muda o atendimento (horas, situação) e, na finalização, os itens feitos e o G.
Escolhi: não entram no histórico o `atendimento_evento` e, durante um toque, só os campos do atendimento que o toque mexe (situação, horas de a caminho/no local/iniciado/finalizado/entregue, aviso ao Carlos e conflito). Recado da equipe, itens feitos e G continuam no histórico (mexem em valor). As linhas de toque já gravadas não foram apagadas; saem com a limpeza de 1 ano (todo dia às 4h).
Alternativa: tirar tudo o que acontece dentro de um toque, inclusive itens feitos e G.
Se estiver errado: trocar a lista de campos em `priv.auditar` (uma migration pequena).
Arquivos: `supabase/migrations/20261204000090_historico_um_ano.sql`, `supabase/tests/database/085_historico_um_ano.test.sql`
Situação: aprovada (Thábata, 04/12)

## D-122 · B · 2026-12-04 · R87 Tela e texto da NF do mês
Escolhi: bloco "NF do mês" no fim de Relatórios (mês escolhido no topo), uma linha por prestador com Semana, Comissões, Extra e Total da NF, "Copiar texto" por pessoa e "Baixar planilha" (com a coluna de acertos). Texto copiado: "Olá, José!" / "*Nota fiscal de novembro de 2026*" / "Semana: R$ …" / "Comissões: R$ …" / ("Extra: R$ …" quando houver) / "*Valor da nota: R$ …*" / "*Studio Pet Móvel*".
Se estiver errado: só `web/src/paginas/Relatorios.tsx` e `textoNf` em `web/src/lib/relatorios.ts`.
Situação: trocar por: o "Copiar texto" é curto, só o valor — "Olá, José! Valor da nota de novembro: R$ …" (Thábata, 04/12)

## D-120 · B · 2026-12-04 · R69 Extrato em imagem do José Bispo
Escolhi:
1. Na fila "Enviar extrato da semana a cada um", quem recebe por hora aparece com a imagem (PNG, 800 px de largura, modelo `docs/modelos/extrato-bispo.png`) no lugar do texto. Botões: "Compartilhar imagem" (só no celular que compartilha arquivos; o Carlos escolhe a conversa do WhatsApp), "Baixar imagem" e "Abrir conversa no WhatsApp" (abre a conversa da pessoa com "Olá, José! Segue o extrato da semana de dd/mm a dd/mm." para anexar a imagem no computador). O WhatsApp não deixa mandar imagem direto para um número pelo link.
2. Período "Semana de 02/11 a 07/11/2026": de segunda a sábado; o domingo entra só se ele trabalhou.
3. Comissões: uma coluna por tipo que ele teve na semana (os mais frequentes primeiro; "Trimming/Stripping" vira "Trimming" no cabeçalho) e embaixo o valor de cada tipo. O bloco se chama "Tosas" quando há tosa, senão "Comissões". O total vem do banco; o dia a dia é para conferir.
4. G do mês, acertos de semana paga, ajuste e extra aparecem numa linha cada antes dos vales; no resumo, o G soma em "Comissões" e os outros entram como linha própria. "A receber" = total do banco.
5. Dia de ponto pendente aparece com "pendente" em vermelho e a nota de que fica fora até a correção.
Se estiver errado: só `web/src/lib/extratoImagem.ts` e `web/src/componentes/ExtratoImagem.tsx`.
Situação: aprovada (Thábata, 04/12)

## D-118 · B · 2026-12-04 · R85 Testes que falhavam de madrugada
Escolhi (só testes; nenhuma função mudou):
1. Nos testes de toque e finalização (`025`, `027`, `058`), antes das 4h de Brasília o cenário inteiro vai para ontem às 23:59 (atendimentos de ontem, toques de ontem); no resto do dia, como antes. O teste de "hora no futuro vira a do servidor" usa um atendimento de hoje de verdade (cliente H), porque a hora do servidor já é de hoje.
2. No teste do ponto da van (`032`), o cenário cabe em 25 minutos (antes, 3 horas); **entre 0h e 0h30** de Brasília os 14 testes do ponto da van são pulados (o dia ainda não tem esse tempo e a van só marca hora de hoje, nunca no futuro). Fora dessa meia hora, rodam sempre.
3. `056` e `037`: horas do ponto de ontem fixas (8h e 16h) e entrada da correção nunca antes da meia-noite de hoje.
4. `scripts/banco_local/testar.sh` aceita `RELOGIO='2026-12-04 00:30:00 -03'` (precisa de `faketime`) para rodar a suíte em qualquer horário. Conferido verde às 00:00:05, 00:00:40, 00:10, 00:30, 03:59, 04:00, 12:00, 23:50 e 31/12 23:59.
Se estiver errado: só os arquivos de teste citados.
Situação: aprovada (Thábata, 04/12)

## D-117 · B · 2026-12-04 · R84 App da van abre sem sinal
Escolhi: o celular guarda o último acesso confirmado pelo banco (nome, perfil e van; nada de cliente) e, sem sinal, abre direto com ele, mostrando a lista do dia guardada. Assim que o banco responde, vale a resposta dele: acesso recusado (van desativada ou senha trocada) ou "Sair" esquecem o acesso e apagam as listas. Limite: um celular perdido **sem sinal** continua vendo a lista do dia guardada até pegar sinal (a lista é só de hoje e ontem).
Se estiver errado: só `web/src/auth/sessao.tsx`.
Situação: aprovada (Thábata, 04/12)

## D-116 · B · 2026-12-04 · R81 Dados no celular ao sair e fontes
Escolhi:
1. Ao **sair**, ou quando o banco responde que o acesso não existe (van desativada, senha trocada), o celular apaga as listas guardadas (nomes, endereços, recados, caixa, ponto e os avisos que a equipe ainda não confirmou com "Ok" — o Carlos já recebeu esses avisos pelo banco). As ações ainda não enviadas ficam (D-036). Sem sinal nada é apagado.
2. "Sair" tira a sessão do celular na hora, mesmo sem sinal.
3. As fontes (Barlow Condensed e Source Sans 3) vêm do próprio site, não do Google, e ficam guardadas no celular.
Se estiver errado: só `web/src/auth/sessao.tsx` e `web/src/lib/fila.ts`.
Situação: aprovada (Thábata, 04/12)

## D-113 · B · 2026-12-04 · T80 Restauração do backup
Dúvida: como restaurar num projeto Supabase novo sem abrir permissões.
Escolhi:
1. Ordem: logins (`auth.dump`) → `scripts/preparar_restauracao.sql` (tira as permissões padrão que o Supabase dá a tabelas e funções novas; sem isso, a revisão mediu 49 funções liberadas para quem não está logado) → `esquema.dump` → `scripts/restaurar_extras.sql` (tempo real, projeção das 5h, bucket das fotos) → `supabase migration repair` de cada migration.
2. Teste automático de ida e volta no Postgres temporário (`scripts/banco_local/testar_restauracao.sh`): mesmas linhas (clientes, serviços, usuários, logins) e mesmas permissões (grants de tabela e coluna, funções liberadas, políticas, uso do esquema priv). Não está no GitHub Actions (roda à mão).
Limite: não foi testado contra um Supabase de verdade; vale fazer um ensaio uma vez num projeto de teste antes de precisar.
Se estiver errado: só os scripts e o passo 10 do `docs/publicacao.md`.
Arquivos: docs/publicacao.md (seção 10), scripts/preparar_restauracao.sql, scripts/restaurar_extras.sql, scripts/banco_local/testar_restauracao.sh, CLAUDE.md
Situação: aprovada (Thábata, 04/12)

## D-111 · B · 2026-12-04 · T78 Baixar planilha
Dúvida: a fila falava em "ponto e vírgula" (arquivo .csv), mas o requisito diz ".xlsx, um arquivo por relatório". Vale o requisito.
Escolhi:
1. Arquivo **.xlsx** gerado no navegador, com uma aba por tabela (o de clientes tem 7 abas: novos, pararam, frequências, condomínios, maiores faturas e as duas esperas). Dinheiro vai como número no formato "R$ #.##0,00" (o Excel mostra com vírgula e dá para somar); datas como texto AAAA-MM-DD.
2. Biblioteca nova só para compactar o arquivo: `fflate` 0.8.2 (pequena, sem dependências).
3. Nome do arquivo: "Relatório {bloco} {mês de ano}.xlsx" e "Despesas {mês de ano}.xlsx".
4. Em Despesas do mês, um arquivo com duas abas: lançamentos (com o valor de cada van) e gastos do caixa das vans.
Se estiver errado: só `web/src/lib/planilha.ts` e as funções `abas…`.
Arquivos: web/src/lib/planilha.ts, web/src/componentes/BotaoPlanilha.tsx, web/src/lib/relatorios.ts, web/src/lib/despesas.ts, web/src/paginas/Relatorios.tsx, web/src/paginas/Despesas.tsx, web/package.json
Situação: aprovada (Thábata, 04/12)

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
Situação: item 1: trocar por — variação com o mês anterior em **porcentagem** ("+ 12%"); o resto aprovado (Thábata, 04/12)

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
Situação: aprovada (Thábata, 04/12)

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
Situação: item 2: trocar por — **90 dias** sem atendimento (em vez de 60); é só uma lista do relatório: o cliente continua ativo no cadastro e não some de lugar nenhum (Thábata, 04/12)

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
Situação: aprovada (Thábata, 04/12)

## D-105 · B · 2026-12-03 · R67 Texto da cobrança
Dúvida: casos que o modelo da cobrança não mostra.
Escolhi:
1. Valor da linha = soma dos serviços feitos daquele pet naquele dia; se um deles não tem preço, a linha inteira sai "a confirmar".
2. "Tosa higiênica" vira "higiênica" quando vem depois do "com" ("banho com higiênica"); sozinha continua "tosa higiênica". Os outros serviços saem com o nome do cadastro em minúsculas.
3. Dois atendimentos do mesmo pet no mesmo dia saem em duas linhas.
Se estiver errado: só `web/src/lib/cobranca.ts` (e o carregamento em `web/src/dados/cobranca.ts`).
Arquivos: web/src/lib/cobranca.ts, web/src/dados/cobranca.ts, docs/requisitos.md
Situação: aprovada (Thábata, 04/12)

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
Situação: aprovada (Thábata, 04/12)

## D-102 · B · 2026-12-03 · T73 Tela "Reservas de férias"
Escolhi: tela própria em `/admin/prestadores/reservas`, com o botão "Reservas de férias" no topo de Prestadores. Ao abrir, guarda o mês de hoje (`garantir_reservas`). Um cartão por pessoa: total guardado, valor mensal, mês de início, divisão em percentuais, linha "Saldo de antes" e movimentos; "Usar a reserva" (valor, data de hoje por padrão, observação) mostra o erro do banco quando passa do saldo. "+ Nova reserva" lista só quem ainda não tem reserva; vans em lista suspensa, cada uma uma vez, e a soma tem de dar 100 antes de salvar. Não há "apagar reserva": desmarcar "ativa" pausa. Na divisão só aparecem vans ativas.
Se estiver errado: só a tela (`web/src/paginas/Reservas.tsx`).
Situação: aprovada (Thábata, 04/12)

## D-101 · B · 2026-12-03 · T72 Tela "Despesas do mês"
Escolhi: "Despesas" no menu logo depois de Fechamento; abre no mês de hoje. O mesmo formulário lança despesa ou receita avulsa (receita com categoria opcional e sem parcelas). Escolher a categoria DAS esconde a divisão e as parcelas (o banco divide pelo faturamento do mês anterior); se o banco pedir, aparece o quadro com o faturamento de referência de cada van ativa e o botão "Salvar referência e lançar". Categoria só do caixa da van não aparece na lista. A soma do "valor por van" é conferida na tela antes de mandar. Apagar pede motivo; em parcela, caixa "Apagar esta e as seguintes". Totais por van: despesas lançadas, do caixa, total e receitas. Mês fechado: só leitura, com aviso para reabrir no Fechamento.
Se estiver errado: só a tela (`web/src/paginas/Despesas.tsx`).
Situação: aprovada (Thábata, 04/12)

## D-092 · B · 2026-12-03 · R57 Botão "Problema" na finalização
Dúvida: o "Problema" pode ir sem recado escrito? E quem desmarca?
Escolhi: pode ir sem texto (a equipe só aperta o botão; no planejamento aparece "Problema (a equipe não deixou recado)"). O botão fica embaixo do campo de recado, vermelho, e vira "⚠ Problema marcado" no toque. Se dois celulares finalizarem o mesmo atendimento, o segundo pode acrescentar o problema, nunca tirar. No card do planejamento, o recado com problema aparece em vermelho no lugar do "Recado da equipe" amarelo. Ainda não há tela para o Carlos desmarcar.
Alternativa: exigir texto para liberar o botão; deixar o Carlos desmarcar pelo card.
Se estiver errado: pequeno (tela da van e um `if` na finalização).
Arquivos: supabase/migrations/20261203000062_recado_problema.sql, web/src/paginas/VanDia.tsx, web/src/paginas/Planejamento.tsx
Situação: trocar por: exigir recado — o botão "Problema" só libera depois de a equipe escrever o que aconteceu (Thábata, 04/12)

## D-076 · B · 2026-12-03 · T60 Comissões e vales na tela da semana
Dúvida: detalhes não descritos.
Escolhi: as comissões pendentes da semana ficam num quadro no alto da tela "Pagamento semanal" (dia, van, cliente, pet, comissão e valor), com "Quem recebe" (só banho e tosa, ativos) e o valor já preenchido com o valor gravado. Em "Dia a dia" de cada pessoa aparecem as comissões dela ("Mudar": outra pessoa ou outro valor; 0 = sem comissão; marca "definida pelo Carlos") e os vales da semana (origem caixa ou Carlos) com "Apagar" (pede motivo; o vale não some, deixa de descontar). "+ Vale" em cada pessoa: dia desta semana até hoje (começa em hoje), valor e observação. Mudar comissão ou vale numa semana já paga segue a regra da D-074 (vira ajuste na semana aberta).
Alternativa: tela separada de vales; valor da pendente pelo valor próprio da pessoa escolhida.
Se estiver errado: só a tela (`web/src/paginas/PagamentoSemanal.tsx`).
Arquivos: web/src/paginas/PagamentoSemanal.tsx, web/src/dados/semana.ts
Situação: aprovada (Thábata, 04/12)

## D-075 · B · 2026-12-03 · T59 Tela "Pagamento semanal"
Dúvida: detalhes da tela não descritos.
Escolhi: tela em Prestadores → "Pagamento semanal" (`/admin/prestadores/pagamento`), abre na semana em andamento (domingo a sábado) e volta para semanas anteriores (não avança para semana futura). A semana em andamento se atualiza sozinha a cada minuto e ao voltar para a aba (pausa enquanto um formulário está aberto). Cada pessoa: total, partes (diárias, horas, comissões, extra, vales), correções de semanas pagas, marcas "van avisou diferença", "ponto pendente" (leva ao Ponto daquela semana), "sem valor cadastrado" (leva ao cadastro) e "trabalhando hoje"; "Dia a dia" abre o detalhe. O botão "Pago" fica apagado, com o motivo escrito, quando o banco recusaria (ponto pendente, sem valor, trabalhando, total negativo, nada a pagar). "Marcar todos como pagos" pede confirmação com quantas pessoas e o valor, e depois mostra quem ficou de fora e por quê. Pago mostra quando e quem, e "Desmarcar" pede motivo. Extra: valor e motivo (vazio tira o extra). Comissões pendentes aparecem só como aviso (a lista para resolver é a T60).
Alternativa: atualizar pelo Realtime do Supabase; item próprio no menu.
Se estiver errado: só a tela (`web/src/paginas/PagamentoSemanal.tsx`).
Arquivos: web/src/paginas/PagamentoSemanal.tsx, web/src/lib/semana.ts, web/src/dados/semana.ts, web/src/paginas/Prestadores.tsx, web/src/paginas/PontoAdmin.tsx (abre a semana de `?dia=`), web/src/App.tsx
Situação: aprovada (Thábata, 04/12)

## D-071 · B · 2026-12-03 · T55 Tela "Enviar cobranças"
Dúvida: detalhes da tela não descritos.
Escolhi: `/admin/cobrancas?mes=AAAA-MM`, aberta pelo botão "Enviar cobranças" do Fechamento (sem mês, o anterior). Lista as faturas do mês com saldo em aberto (o mesmo valor da página da fatura), não bloqueadas, ainda não enviadas ou marcadas "reenviar", uma por vez ("1 de N"), com o texto pronto editável; "Abrir no WhatsApp" abre o contato pagador principal com o texto; "Enviei · próxima" grava como enviada com o total e o saldo anterior do texto; "Pular esta" só passa para a próxima nesta rodada (ao abrir de novo, ela volta). Sem pagador principal com WhatsApp: em "Pendências", com link para o cliente. Saudação "Boa tarde" com o primeiro nome do pagador principal.
Alternativa: guardar os pulados; marcar enviada ao tocar "Abrir no WhatsApp".
Se estiver errado: só `web/src/paginas/EnviarCobrancas.tsx`.
Arquivos: web/src/paginas/EnviarCobrancas.tsx, web/src/dados/cobranca.ts, web/src/paginas/Fechamento.tsx, teste
Situação: aprovada (Thábata, 04/12)

## D-066 · B · 2026-12-03 · T50 Tela da fatura do cliente
Dúvida: detalhes da tela não descritos.
Escolhi: `/admin/faturas/:id`, aberta pelo nome do cliente no Fechamento e pela lista "A conferir". Mostra os atendimentos finalizados por dia (pet · serviço · valor, "(ajustado)" e "sem preço"), saldo anterior, total, pago e em aberto; pagamentos com origem (van ou baixa do Carlos), "Confirmar" nos a conferir e "Estornar" com motivo em qualquer um não estornado. "Dar baixa" já vem com o valor em aberto (o Carlos troca se recebeu menos) e a data de hoje; só aparece na fatura mais recente do cliente (nas antigas, o aviso para dar baixa na seguinte) e só com saldo. Link da página `/f/{token}` com "Copiar link" e "Abrir" (a página em si vem na T53). Em "Caixas do dia", bloco "A conferir" no topo com todos os recebimentos da van ainda não conferidos, de qualquer dia.
Alternativa: "Dar baixa" com o valor vazio; "A conferir" só do dia escolhido.
Se estiver errado: só `web/src/paginas/FaturaCliente.tsx` e `CaixasDoDia.tsx`.
Arquivos: web/src/paginas/FaturaCliente.tsx, web/src/dados/fatura.ts, web/src/lib/fatura.ts, web/src/paginas/CaixasDoDia.tsx, testes
Situação: aprovada ("Dar baixa" já vem com o valor em aberto) (Thábata, 04/12)

## D-065 · B · 2026-12-03 · T49 Tela "Fechamento e cobrança"
Dúvida: detalhes da tela não descritos.
Escolhi: abre no mês anterior (o que se cobra a partir do dia 1); em mês aberto e já começado, gera/atualiza as faturas ao abrir (se o banco recusar, mostra o motivo e segue com o que existe); mês fechado só lê. Cartões: "A cobrar" = soma do que está em aberto das faturas do mês (com o saldo antigo), "Enviadas" e "prontas para enviar" (com saldo, não bloqueadas, prontas ou a reenviar), "Pagas" com o que já entrou, "{mês anterior} ainda em aberto" = saldo anterior que chegou nas faturas do mês. "Quem paga" = contato pagador principal; sem ele, "paga no dia" ou "sem pagador". Filtros Todas, Com saldo, Prontas, Enviadas, A conferir, Pagas, Bloqueadas. "Fechar o mês" fica desligado com a lista do porquê (atendimento não finalizado, serviço sem preço, mês ainda não terminou); os atendimentos pendentes têm link para o dia no planejamento. Ainda sem botão de enviar/dar baixa nas linhas (vêm na T50 e T55).
Alternativa: abrir no mês corrente; botões de ação por linha já nesta tela.
Se estiver errado: só `web/src/paginas/Fechamento.tsx` e `web/src/lib/fechamento.ts`.
Arquivos: web/src/paginas/Fechamento.tsx, web/src/lib/fechamento.ts, web/src/dados/fechamento.ts, testes
Situação: aprovada (Thábata, 04/12)

## D-044 · B · 2026-12-03 · T35 Caixas do dia (Carlos)
Dúvida: o que a tela "Caixas do dia" faz agora.
Escolhi: nova aba "Caixas": escolhe o dia e mostra, por van, emergência, recebido, gasto, vales, saldo calculado e cada movimento com hora ("Ver cupom" abre a foto por um link de 1 hora). "Conferir e fechar" pede o dinheiro contado (já vem com o calculado), a reposição da emergência e uma observação, e mostra a diferença antes de fechar; fechado, aparece o contado, a diferença e a reposição. "Dar baixa" na fatura fica para a etapa 4 (a fatura ainda não existe): o recebimento de fatura aparece no caixa e o Carlos confere lá.
Alternativa: fechar sem pedir o dinheiro contado.
Se estiver errado: ajuste de tela.
Arquivos: web/src/paginas/CaixasDoDia.tsx, web/src/dados/caixa.ts
Situação: trocar por: fechar o caixa **sem pedir o dinheiro contado** — "Conferir e fechar" mostra o saldo calculado e fecha (reposição da emergência e observação continuam opcionais) (Thábata, 04/12)

## Resolvidas

