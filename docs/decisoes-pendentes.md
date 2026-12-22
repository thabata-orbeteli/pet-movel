# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-218.

## Nível A

## Nível B

## D-218 · B · 2026-12-22 · U113 Painel "Hoje" e Contas a pagar
Dúvida: o overview do Painel ainda espera seu ok; dava para fazer só a parte aprovada?
Escolhi: fiz só o aprovado (quadro "Hoje" e Contas a pagar). Como o nome "Hoje" era do quadro do andamento das vans, ele virou "Agora nas vans" (o nome do overview), sem mudar o conteúdo. "Cobranças para enviar" = faturas do mês passado sem envio e não bloqueadas (só para quem tem o financeiro); "Caixa para conferir" = caixa de dia anterior que você ainda não fechou. O resto do overview ficou na fila como U113, bloqueada até o seu ok.
Alternativa: esperar o ok do overview e fazer tudo junto.

## D-217 · B · 2026-12-22 · U111 Pedidos e Rotina da van
Dúvida: onde fica o cadastro, que itens começam e como fica o "Fiz" da Rotina.
Escolhi: cadastro em Configurações › Vans e região › Vans, logo abaixo da Rotina (a antiga "Cadastros" virou três telas na U88). Começa com "Repor shampoo", "Repor hidratante" e "Adesivo" (os da sua mensagem); o Carlos edita. "Fiz" e "Não fiz" continuam abrindo o comentário opcional com "Confirmar" (só saiu a escolha de quem). Pedido ou resposta antiga que ainda estava na fila do celular com a pessoa escolhida continua valendo. Dois banhistas na escala da van: grava sem pessoa.
Alternativa: "Fiz" gravar com um toque, sem a caixa de comentário (mais rápido, perde o comentário do "Fiz").

## D-216 · B · 2026-12-22 · U108 Despesas do mês
Dúvida: o que entra no total e como separar os prestadores.
Escolhi: total = custo do Resultado do mês sem as reservas (teste confere). Prestadores numa linha só ("Diárias, horas, comissões e extras", o mesmo número do Resultado), sem abrir em diárias/comissões/vales: vale é adiantamento do próprio ganho, e separar exigiria uma conta nova. Multas da tela Multas não somam à parte (entram quando lançadas em Despesas), para não contar duas vezes. Reservas guardadas fora (o dinheiro não sai).
Alternativa: abrir Prestadores em diárias, comissões e extras (dá para fazer depois, se quiser).

## D-215 · B · 2026-12-22 · U106 Revisão de botões
Dúvida: até onde ir tela por tela.
Escolhi: as regras globais (contorno 1 px cinza em todo o app; 48 telas com Voltar/Cancelar virando texto cinza à esquerda; botão de arquivo no mesmo contorno) e tirar o amarelo das ações repetidas por linha ("Marcar como pago" de cada prestador no Pagamento semanal, "Dar baixa com este Pix" no Extrato). O "Cancelar" do atendimento na Agenda continua botão (cancela o atendimento, não só fecha). O "Marcar como paga" de Contas a pagar fica para a U113, que redesenha essa tela. Menus ▾ já feitos na U101 (Agendar) e U103 (Lançar); nenhum outro grupo de 3+ do mesmo assunto pareceu pedir menu.
Alternativa: revisar e reescrever cada tela à mão (bem mais demorado, mesmo efeito visual na maior parte).

## D-214 · B · 2026-12-22 · U105 Van na agenda fixa
Dúvida: de onde vem a van do dia projetado quando o cliente nunca foi atendido, e o que fazer com as posições que já tinham van.
Escolhi: última finalizada → última agendada → a van antiga da posição (mantida no banco, sem aparecer na tela) → van com mais folga no dia. "Refazer dias" não troca mais a van dos dias já projetados. Sem finalizado, a van pré-preenchida ao agendar é a do último agendado.
Alternativa: apagar a van das posições antigas (perderia a referência das ~posições sem histórico).

## D-213 · B · 2026-12-22 · U103 Caixas do dia
Dúvida: detalhes que a prévia não mostra.
Escolhi: (1) "Lançar ▾" abre para cima, como na prévia; no dia que ainda não chegou só mostra "Suprimento"; (2) gasto sem comprovante continua com o aviso "sem comprovante (não vai para o contador)" na linha; (3) vale e caixa fechado continuam sem "Apagar" (o ⋯ some); (4) caixa fechado mantém "Reabrir" como botão de contorno; (5) o "Lançar" da prévia do celular (CNPJ no gasto) fica para a U109.
Situação:

## D-212 · B · 2026-12-22 · U101 Ficha do cliente
Dúvida: detalhes que a prévia não mostra.
Escolhi: (1) "Dar baixa" saiu do topo (a prévia só tem "Ver fatura" e "Cobrar agora"; a baixa continua na fatura); (2) Contatos, Endereços (principal) e Nota fiscal mostram o que está gravado e um botão "Editar …" que abre o formulário de dados (o formulário salva tudo junto, como antes); (3) cliente com cadastro pendente (veio sem contato ou endereço) já abre no formulário; (4) cada seção só busca os dados quando é aberta; (5) "Um dia" abre a Agenda de hoje (o Carlos troca o dia ali).
Situação:

## D-211 · B · 2026-12-22 · U98 Motivo ao inativar o pet
Dúvida: detalhes de como o pet sai da agenda.
Escolhi: (1) "Outro" com texto fica gravado como "Outro: texto" (até 120 letras); (2) atendimento cancelado por isso leva o motivo "Pet inativo"; (3) posição da agenda fixa que fica sem pet termina hoje (não é apagada); (4) reativar o pet NÃO devolve os agendamentos (o Carlos agenda de novo); (5) desmarcar "ativo" por outro caminho (sem a tela) também grava a data, sem motivo.
Situação:

## D-210 · B · 2026-12-22 · U97 Tempo do serviço
Dúvida: como ligar o tempo ao cálculo sem mexer no resto.
Escolhi: (1) servico.tempo_min guarda os minutos; o banco recalcula sozinho servico.peso_capacidade (tempo ÷ tempo do banho, 1 casa) quando o Carlos muda um tempo, então sugestões, Agenda e "tempos reais" seguem iguais; (2) banho = serviço cujo nome começa com "Banho"; sem tempo do banho, vale 40 min; (3) pela casa decimal, unhas fica 0,4 (1,4 por pet) e hidratação 0,1; (4) serviço novo nasce com 0 min.
Situação:

## D-209 · B · 2026-12-22 · U96 Tabela de preços só com preços
Dúvida: detalhes que a prévia não fixou.
Escolhi: (1) a tabela nova se chama "Tabela DD/MM/AAAA" (pela data; sem campo de nome); (2) a escolha dos pets que sobem é por preço (pet · serviço), não por cliente; para isso criar_reajuste ganhou a lista de preços (migration 20261222170000; sem a lista, sobe todos como antes); (3) a lista "Preços dos pets" que ficava no fim da tela saiu (cada preço continua na ficha do cliente); (4) Comissões entrou no menu Equipe entre Prestadores e Parceiros; Raças em Configurações logo depois de Preços; (5) aviso "GG sem valor" embaixo de cada grade enquanto faltar valor GG.
Situação:

## D-208 · B · 2026-12-22 · U95 Filhote muda de porte com a idade
Dúvida: detalhes da rotina.
Escolhi: (1) idade em meses completos; (2) a rotina só mexe no pet até o mês em que ele chega no porte da raça (adulto com porte diferente da raça nunca muda sozinho); (3) cadastro novo não trava: se o Carlos cadastra um filhote com o porte da raça, no dia seguinte a rotina ajusta pela idade e avisa; mudar o porte à mão depois disso trava; (4) trocar a raça solta a trava; (5) roda às 6h20 (Brasília) pelo pg_cron do banco.
Situação:

## D-207 · B · 2026-12-22 · U94 Nome do pet pela raça
Dúvida: detalhes da regra de nome genérico.
Escolhi: (1) raça SRD não vira nome (o pet "Srd" sem nome segue assim); (2) os nomes populares do parêntese contam como genéricos ("Salsicha", "Micro", "Pinscher"), além dos do Pet Control da tarefa; (3) a correção dos pets já cadastrados roda uma vez na publicação do banco e o número de pets renomeados aparece no registro do "Publicar banco" (não dá para ver daqui, sem acesso ao banco); (4) mesma regra na tela e no banco (priv.nome_pet_generico).
Situação:

## D-206 · B · 2026-12-22 · U91 Pelagem padrão por raça
Dúvida: a pelagem de cada uma das 111 raças e detalhes da tela.
Escolhi: (1) a tabela está em `docs/racas.md`; casos discutíveis: Labrador Dupla, Shih Tzu, Lhasa e Yorkshire Longa, Fox Terrier Dura, Jack Russell, Chihuahua e Dachshund Curta, Collie Pelo Longo Longa, gatos de pelo longo Longa; (2) "Sem pelo" só em Sphynx e Cão de Crista Chinês; (3) a pelagem de cada raça pode ser trocada em Preços › Raças (vai para Configurações › Raças na U96); (4) trocar a raça do pet troca a pelagem, menos quando a raça não tem padrão (SRD); (5) o texto antigo dos pets que tinham raça fica no histórico de alterações.
Alternativa: Labrador como Curta.
Se estiver errado: trocar a raça em Preços › Raças vale para os próximos pets; os já cadastrados mudam por migration.
Arquivos: supabase/migrations/20261222120000_pelagem_padrao.sql, web/src/componentes/PetForm.tsx, web/src/lib/pets.ts, web/src/paginas/Precos.tsx
Situação: aguardando Thábata

## D-205 · B · 2026-12-22 · U88 Cadastros dividido
Dúvida: a prévia dizia o que vai em cada tela, mas não onde ficam as outras seções da antiga Cadastros.
Escolhi: (1) Empresa com as abas Dados, Sócios, Fornecedores e Contas fixas; (2) Vans e região com as abas Vans (também tarefas da rotina, alerta de espera e tempos reais), Condomínios, Bairros e Feriados; (3) Condomínios saiu do menu e virou aba; (4) os endereços antigos redirecionam; (5) duas mensagens de erro do banco (recibo e retirada) ainda dizem "Cadastros › Empresa/Sócios", porque o item era sem mudança de banco.
Alternativa: Fornecedores e Contas fixas em Financeiro › Despesas.
Se estiver errado: só tela.
Arquivos: web/src/paginas/Cadastros.tsx, web/src/componentes/SecaoCondominios.tsx, web/src/layout/Layouts.tsx, web/src/App.tsx
Situação: aguardando Thábata

## D-204 · B · 2026-12-22 · U87 Cobrar clientes e Metas e previsão
Dúvida: detalhes que a prévia não fechou.
Escolhi: (1) cobrança que mudou depois de enviada ("reenviar") fica em A cobrar, como já é na lista de envio; paga em parte e "paga a conferir" ficam em Enviadas; (2) fechar e reabrir o mês fica na aba A cobrar; (3) o envio um por um continua em tela cheia, aberto por "Enviar cobranças"; (4) no sino, os avisos de Fechamento e de Cobranças viraram um grupo só, "Cobrar clientes"; (5) o texto do WhatsApp ("Fechamento de Dezembro") não mudou.
Alternativa: aba própria "Pagas em parte".
Se estiver errado: só tela. Vale mostrar ao Carlos: os nomes Fechamento, Cobranças e Giro saíram do menu.
Arquivos: web/src/paginas/CobrarClientes.tsx, EnviarCobrancas.tsx, MetasPrevisao.tsx, web/src/lib/fechamento.ts, web/src/lib/sino.ts, web/src/layout/Layouts.tsx
Situação: aguardando Thábata

## D-203 · B · 2026-12-22 · U86 Relatórios em 4 abas
Dúvida: detalhes que a prévia não fechou.
Escolhi: (1) as tabelas de pagamentos (com "Incluir NF") e de notas fiscais foram inteiras para Cartão e banco › Para o contador, embaixo dos arquivos, porque lá só havia o "Baixar"; (2) "Clientes Adriano" foi para o fim de Equipe › Parceiros; (3) nota do mês dos prestadores: com WhatsApp no cadastro abre a conversa com o texto pronto, sem ele copia o texto; (4) na barra de baixo do celular, Relatórios fica no alto do "Mais".
Alternativa: Relatórios fixo na barra do celular, no lugar de outra tela.
Se estiver errado: só tela.
Arquivos: web/src/paginas/Relatorios.tsx, Contabilidade.tsx, Parceiros.tsx, web/src/componentes/NotaDoMesPrestadores.tsx, web/src/layout/Layouts.tsx
Situação: aguardando Thábata

## D-201 · B · 2026-12-21 · U81 Fatura do cartão em PDF
Dúvida: detalhes da leitura que o pedido não fechou.
Escolhi: (1) o mesmo campo ("Fatura (.xlsx ou .pdf)") aceita os dois; o PDF vira a mesma grade da planilha e segue pela conferência de hoje; (2) linha sem data (anuidade) leva a data do fechamento ("aprovadas até dia 30/11/2026") e aparece no aviso "Conferir"; linha de valor zero fica fora; (3) a soma lida (D − C) é comparada com o "Valor total desta fatura"; se não bater, o aviso mostra a diferença; (4) o vencimento continua sendo digitado (não vem do PDF); (5) o PDF de exemplo e o gabarito NÃO entram no repositório (dados reais, repo público): o teste usa uma amostra sintética no mesmo formato, e a conferência com o PDF real foi feita fora do repo: 51 linhas iguais às da planilha gabarito, diferença R$ 0,00; (6) dependência nova `pdfjs-dist` (gratuita), baixada só quando alguém sobe um PDF.
Alternativa: preencher o vencimento pelo PDF.
Se estiver errado: só tela (web/src/lib/faturaPdf.ts).
Arquivos: web/src/lib/faturaPdf.ts, web/src/lib/lerPdf.ts, web/src/paginas/FaturaCartao.tsx, web/package.json
Situação: aguardando Thábata

## D-200 · B · 2026-12-21 · U90 Tempos reais e limite sugerido
Dúvida: como medir "quanto cabe" sem horário de fim de expediente cadastrado.
Escolhi: (1) nada novo é gravado: os tempos já estão no atendimento (No local/Iniciado/Finalizado) e o turno no ponto; a função `tempos_reais` (só admin, últimos 120 dias) calcula; (2) limite sugerido de um dia = carga feita ÷ parte do turno usada (primeiro No local ao último Finalizado, sobre a primeira entrada à última saída do ponto da equipe); sugestão = mediana dos dias, para baixo, só com 20 dias ou mais; dia sem ponto não conta; (3) o Carlos aceita por van em Cadastros › Tempos reais ("Usar N", coluna nova `van.limite_pets`; "Usar o da empresa" volta ao geral); por dupla é só informativo e acende "Cabe mais 1 pet" na Agenda quando a van chegou ao limite e a dupla do dia costuma render mais; (4) tempo por serviço só de atendimentos de um pet (serviço principal = o de maior peso); deslocamento = Finalizado → próxima chegada, entre 1 e 179 min.
Alternativa: cadastrar o horário de fim do expediente e medir a folga; limite próprio por dupla.
Se estiver errado: função e tela; a coluna `van.limite_pets` é opcional.
Arquivos: supabase/migrations/20261222000000_tempos_reais.sql, web/src/componentes/TemposReais.tsx, web/src/lib/capacidade.ts, Planejamento.tsx
Situação: aguardando Thábata

## D-199 · B · 2026-12-21 · U89 Ordem sugerida e troca entre vans
Dúvida: como agrupar e o que conta como "perto" sem mapa.
Escolhi: (1) "Ordem sugerida" no topo de cada van: o que já começou ou terminou fica no topo; o resto se agrupa por região (complexo, senão bairro) e por condomínio, e cada grupo vai pelo prazo mais cedo (janela "até" ou "pronto até 11h"), depois pelo início ("a partir das 13h"), depois pela ordem de hoje; "Aceitar" grava como o arrastar, "Manter" não grava; (2) a restrição de horário só é lida quando escrita como "a partir das 13h" ou "até 11h/11h30"; outro texto é ignorado; (3) troca entre vans aparece acima das colunas: só atendimento não começado que está longe de todos na van dele, para uma van que já vai ao mesmo condomínio/complexo/bairro (CEP não conta aqui), com vaga no limite e com equipe na escala (se a escala do dia já foi lançada); empate vai para a van mais vazia; "Ignorar" esconde até recarregar a tela; (4) pode sugerir as duas mãos (A para a Van 2 e B para a Van 1); depois de aceitar uma, a outra some.
Alternativa: guardar o "Ignorar"; considerar o CEP vizinho na troca.
Se estiver errado: só tela (web/src/lib/ordemDia.ts); troca barata.
Arquivos: web/src/lib/ordemDia.ts, web/src/paginas/Planejamento.tsx
Situação: aguardando Thábata

## D-198 · B · 2026-12-21 · U82 Sugestão de encaixe (parte 1)
Dúvida: detalhes que o pedido não fechou, e o tamanho da tarefa.
Escolhi: (1) a U82 foi dividida: esta rodada fez limite por van (Cadastros › Empresa, padrão 10), peso de cada serviço (coluna "Peso na van" em Preços, repetida em cada espécie), até 3 sugestões em Pendências e no "+ Atendimento avulso" e o aviso "Van 2: 11 de 10 (acima do limite)" na Agenda; "Ordem sugerida" e troca entre vans viraram a U89, e os tempos reais/limite por dupla a U90; (2) "Encaixar aí" só preenche o dia e a van, e o Carlos confirma no botão Encaixar; (3) no avulso, que já é de um dia, a sugestão é só a van daquele dia; (4) sugestão só em "Só uma vez" e no mensal da vez, não no fixo; (5) olha os próximos 14 dias a partir de hoje; (6) janela e restrição de horário não mudam a escolha do dia (o dia inteiro está livre), ficam para a ordem do dia (U89); (7) bairro vizinho = mesmos 5 primeiros dígitos do CEP; (8) dia com escala lançada só sugere vans com equipe; dia ainda sem escala sugere todas as vans ativas; folga da empresa e dia fora dos dias de trabalho ficam de fora.
Alternativa: sugerir também no fixo; olhar mais dias; peso numa seção separada de Preços.
Se estiver errado: só tela (lib/capacidade.ts e SugestoesEncaixe.tsx); troca barata.
Arquivos: supabase/migrations/20261221000000_capacidade_van.sql, web/src/lib/capacidade.ts, web/src/dados/capacidade.ts, web/src/componentes/SugestoesEncaixe.tsx, Planejamento.tsx, Precos.tsx, Cadastros.tsx
Situação: aguardando Thábata

## D-197 · B · 2026-12-15 · Notas fiscais do mês (U35)
Dúvida: detalhes de tela que o pedido não definiu.
Escolhi: (1) notas em ordem alfabética pelo nome da nota, numeradas, com a nota sem tomador por último; (2) "Copiar lista" copia um texto só, uma nota por linha ("1. Ana (529.982.247-25): R$ 120,00") e o total no fim; (3) o bloco fica logo abaixo de "Pagamentos para o contador"; (4) a nota sem tomador aparece mesmo com R$ 0,00; (5) cliente marcado sem CPF/CNPJ fica em amarelo com "sem CPF" e um aviso para preencher no cadastro.
Alternativa: um botão de copiar por nota (como na NF dos prestadores); esconder a nota sem tomador quando zerada.
Se estiver errado: pequeno (web/src/lib/relatorios.ts e o bloco NotasFiscais em Relatorios.tsx).
Arquivos: supabase/migrations/20261215000187_notas_fiscais_mes.sql, web/src/paginas/Relatorios.tsx, web/src/paginas/ExtratoBanco.tsx, web/src/lib/relatorios.ts
Situação: aguardando Thábata

## D-196 · B · 2026-12-15 · Raças oficiais dos pets migrados (U66)
Dúvida: detalhes que a Thábata não definiu. (A parte do idoso, 8 anos, foi aprovada em 21/12 e foi para requisitos.md.)
Escolhi: (1) os pets do Pet Control com "Collie" viraram "Collie Pelo Longo" (o mais comum); (2) nos pets do Pet Control que ganharam raça agora (Bull Terrier, Collie, Pomsky, Dogo Argentino, Buldogue Campeiro, gato Exótico), o porte passou para o porte-padrão da raça (Collie, Dogo e Campeiro foram de M para G); Poodle e Schnauzer continuam sem raça até alguém escolher o tamanho; (3) os nomes antigos da lista viraram o nome oficial com o popular entre parênteses (os ids não mudam, preços de raça continuam ligados).
Alternativa: deixar o porte dos pets como estava.
Se estiver errado: pequeno (porte de 4 pets à mão).
Arquivos: supabase/migrations/20261215000184_racas_oficiais_e_idoso.sql, supabase/seed.sql, docs/racas.md
Situação: aguardando Thábata (raças ficam para o final, junto com segurança)

## D-193 · B · 2026-12-14 · E-mail da empresa no app (envio)
Dúvida: quem tem e-mail e não tem WhatsApp entra na fila de cobrança/extrato?
Escolhi: não. O e-mail é um botão a mais ao lado do WhatsApp; a fila e as pendências continuam como estão (WhatsApp obrigatório no contato pagador e no prestador). O extrato em imagem (quem recebe por hora) continua só pelo WhatsApp.
Alternativa: aceitar só e-mail na fila e mandar a imagem como anexo.
Se estiver errado: pequeno (filaDeEnvio/filaExtratos e o anexo na função).
Arquivos: web/src/componentes/BotaoEmail.tsx, web/src/paginas/EnviarCobrancas.tsx, web/src/componentes/EnvioExtratos.tsx
Situação: aguardando Thábata

## D-194 · B · 2026-12-14 · Mensal sem dia fixo: quando entra e quando fica atrasado
Dúvida: com a regra do mês do calendário (Thábata 14/12: "tira a limitação de um mês exato, mas deixa o mês seguinte"), o que conta como último banho e quando é atrasado?
Escolhi: o último atendimento não cancelado (um encaixe já marcado no futuro também conta, e tira da lista). Aparece no dia 1º do mês seguinte; "Atrasado" quando esse mês acaba sem banho. "Pular este mês" = volta no dia 1º do mês seguinte ao da vez (ou ao de hoje, se já atrasado). Na importação dos roxos, a data da agenda é o último banho e todos entram em janeiro/2027.
Alternativa: contar só atendimento finalizado.
Se estiver errado: pequeno (mensal_vence/mensais_a_encaixar, migration 0180).
Arquivos: supabase/migrations/20261214000180_cliente_mensal_mes_calendario.sql, web/src/paginas/AEncaixar.tsx, web/src/componentes/AgendaFixa.tsx
Situação: aguardando Thábata

## D-195 · B · 2026-12-14 · Outros endereços do cliente (U64)
Dúvida: detalhes do endereço do dia que a Thábata não definiu.
Escolhi: (1) a agenda fixa não tem endereço próprio: o Carlos escolhe o endereço em cada dia ("Editar este dia"); (2) no outro endereço, a van vê o recado daquele endereço no lugar do recado do cadastro (portaria e interfone são do lugar); no endereço só deste dia, nenhum recado; (3) "Remover" desativa (o histórico guarda onde foi); (4) o encaixe fixo em Pendências não pergunta o endereço (usa o do cadastro).
Alternativa: endereço padrão na posição da agenda fixa (mexe na projeção, "Mudar o dia" e encaixe fixo); juntar os dois recados.
Se estiver errado: (1) médio (coluna na recorrência + projeção); (2) e (3) pequenos (web/src/lib/enderecoCliente.ts).
Arquivos: supabase/migrations/20261214000181_endereco_extra.sql, web/src/lib/enderecoCliente.ts, web/src/componentes/EnderecosCliente.tsx, web/src/componentes/EscolherEndereco.tsx
Situação: aguardando Thábata

## D-202 · B · 2026-12-22 · U110 Saldo de antes no Fechamento
Dúvida: o saldo lançado na ficha não aparecia no Fechamento. No banco local o valor não se perde (teste 201: vários meses, antes e depois de gerar as faturas, cliente sem banho e com banho agendado). O que faltava era a tela: o saldo entrava misturado no total da fatura do mês em que foi lançado, o Fechamento de novembro ou outubro ficava vazio e "Novembro ainda em aberto" mostrava R$ 0,00. Os dados reais não foram conferidos (sem acesso ao banco de produção).
Escolhi: só tela, sem mudar a regra (D-125: a dívida é cobrada na fatura do mês em que foi lançada). O cartão do cliente diz "Inclui saldo de antes: R$ … (novembro de 2026)", há o filtro "Com saldo de antes", o cartão do mês anterior soma esses saldos, e o Fechamento do mês antigo lista quem tem saldo daquele mês, com link para a fatura onde ele é cobrado. Saldo lançado como ano ("Saldo de 2025") aparece só no mês em que foi lançado.
Alternativa: criar a fatura no próprio mês antigo (mexe na cobrança e no saldo anterior de todos).
Se estiver errado: rodar `diagnostico/saldo_antes_do_sistema_fechamento.sql` (arquivos do projeto) e ver a fatura do cliente que não aparece.
Arquivos: web/src/lib/fechamento.ts, web/src/dados/fechamento.ts, web/src/paginas/Fechamento.tsx
Situação: aguardando Thábata
