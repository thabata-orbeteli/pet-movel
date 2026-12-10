# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-160.

## Nível A

## D-160 · A · 2026-12-10 · U28 Extrato do banco
Dúvida: a Thábata pediu (10/12) para subir o extrato da Caixa, preencher o máximo pelo que já está lançado (despesas, prestadores, cartão), ter uma conferência e uma aba por mês para o contador. Não disse como reconhecer o sócio, como ligar sozinho nem de que mês é o Pix do dia 31.
Escolhi: (1) mês da linha = Data Movimento (o arquivo da Caixa é por data de lançamento); linha repetida reconhecida por data movimento + documento + valor + CPF/CNPJ + nome (+ n-ésima igual). (2) "Quem é quem" aprendido: o tipo que o Carlos escolhe para uma linha vale para a pessoa (CPF/CNPJ + nome) nas próximas; sócio por pessoa, pró-labore = Pix com o valor do pró-labore cadastrado, resto = retirada. (3) Ligação automática só com um candidato (cartão pelo total; despesa por CNPJ/fornecedor e valor em ±5 dias; semana/vale do prestador da regra pelo valor; sem CNPJ, despesa paga no mesmo dia e valor). (4) NF de serviços = clientes no banco + dinheiro das vans (pagamentos recebidos pela van). (5) Planilha do contador gerada pelo sistema (não guarda o arquivo original). (6) Planilha antiga do ano também pode subir (histórico e "quem é quem").
Alternativa: (1) mês pela data de lançamento (como vem no arquivo); (2) cadastro do CPF do sócio e do CNPJ do prestador; (4) só o banco.
Se estiver errado: (2), (3), (4) e (5) são regra de tela/função, troca simples. (1) muda a chave das linhas (migration nova).
Arquivos: supabase/migrations/20261210000139_extrato_banco.sql, web/src/lib/extratoBanco.ts, web/src/dados/extratoBanco.ts, web/src/paginas/ExtratoBanco.tsx
Situação: aguardando Thábata

## D-156 · A · 2026-12-10 · Cartões da empresa, lembretes e parcelas
Dúvida: a Thábata pediu (10/12) vários cartões com o dia do vencimento (hoje dia 15) que o Carlos muda, lembretes de importar e de pagar a fatura, e que fornecedor, CNPJ e NF de uma compra parcelada passem para as próximas parcelas. Não disse quando lembrar de importar nem como reconhecer a mesma compra.
Escolhi: (1) cadastro de cartões na própria tela "Fatura do cartão" (nome, final opcional, dia do vencimento, ativo); cada empresa começa com "Cartão da empresa", dia 15; os dois cartões que vêm na mesma fatura (1111 e 2222) são um cartão só, com os dois finais. (2) A fatura é de um cartão; "já importada" é por cartão e mês; com um cartão ativo, ele vem escolhido. (3) Vencimento sugerido = dia do cartão no mês da fatura (mês curto: último dia), editável. (4) Lembrete de importar 7 dias antes do vencimento e outro no vencimento ou depois, se ainda não importou; importar tira os dois do sino. Pagar: os de antes (3 dias e no dia). (5) Parcela: é a mesma compra quando a data da compra é igual (a fatura repete a data original), a descrição sem a parcela é igual e o número de parcelas é igual; a parcela seguinte vem com fornecedor (e o CNPJ dele), NF, categoria e van da anterior, marcada "dados da parcela anterior", e ainda dá para mudar. (6) Thábata 10/12 ("abre campo para a pessoa digitar"): fornecedor já cadastrado sem CNPJ ganha um campo de CNPJ na linha, que vai para o cadastro dele (quem já tem CNPJ não muda por ali). Planilha com colunas Fornecedor, CNPJ, NF e Categoria (opcionais) já vem preenchida com elas, antes da parcela anterior e da sugestão. (7) Planilha antiga do cartão (uma aba por mês, com CNPJ, NF e observação): sobe em "Parcelas de antes do sistema" e fica só como histórico para sugerir (não vira despesa); a mesma compra é reconhecida também quando a descrição antiga tem a cidade no fim ou vem colada ("PTDAUTOPECAS2DE6"); o CNPJ acha o fornecedor cadastrado ou sugere um novo com o nome da descrição; a observação vira categoria quando é o nome de uma. Na fatura de dezembro, 12 das 19 parcelas acham a anterior na planilha de 2026.
Alternativa: (1) cadastro em Cadastros; (4) lembrar no dia do fechamento da fatura (precisaria de mais um dia por cartão); (5) comparar também o valor (os centavos ficam na primeira parcela, então não bate sempre).
Se estiver errado: (4) e (5) são só sugestão e aviso; trocar é simples. (1)/(2) estrutural (migration nova).
Arquivos: supabase/migrations/20261210000133_cartoes.sql, supabase/migrations/20261210000134_cnpj_na_conferencia.sql, supabase/migrations/20261210000135_historico_parcelas.sql, web/src/componentes/CartoesEmpresa.tsx, web/src/paginas/FaturaCartao.tsx, web/src/lib/faturaCartao.ts
Situação: aguardando Thábata

## D-155 · A · 2026-12-10 · U30 Giro num dia escolhido (venda da empresa)
Dúvida: para a venda, a Thábata quer o giro no dia exato (pedido de 10/12). No meio do mês a fatura do mês ainda não existe e o saldo da conta não está gravado.
Escolhi: (1) o saldo da conta do dia é digitado na hora e não fica gravado (é uma conta de consulta). (2) A receber = faturas dos meses anteriores + serviços finalizados no mês até o dia (pelo valor de cada serviço, com ou sem fatura) + ajustes lançados até o dia − pagamentos até o dia; serviço sem preço entra como 0 e é avisado. (3) Contas pela data da despesa até o dia (não pelo mês de referência), não pagas até o dia. (4) Cartão: só as faturas já importadas até o mês do dia; compra ainda não importada não entra (avisado). (5) Prestadores, multas, reservas e caixa das vans como no fim do mês, cortados no dia. (6) Só hoje ou dias que já passaram.
Alternativa: (1) gravar o saldo de cada dia consultado; (3) contar todas as despesas do mês do dia, mesmo as lançadas depois.
Se estiver errado: só leitura; trocar = mudar `public.giro_no_dia` numa migration nova.
Arquivos: supabase/migrations/20261210000132_giro_no_dia.sql, web/src/componentes/GiroNoDia.tsx
Situação: aguardando Thábata

## D-154 · A · 2026-12-10 · U30 Giro da empresa (dinheiro)
Dúvida: o pedido diz "foto do fim do mês", mas não diz como tratar o que foi pago depois do último dia, o cliente que pagou a mais, a semana de prestador que vira o mês, nem quais semanas olhar.
Escolhi: (1) a foto é calculada "como estava no último dia" pelas datas de cada coisa, sem congelar: o Carlos pode digitar o saldo do extrato dias depois e a conta bate; pagamento lançado depois com data antiga corrige a foto antiga. (2) A receber = faturas até o mês (serviços + ajustes) − pagamentos com data até o último dia, por cliente (estorno feito depois ainda contava o pagamento). Cliente com crédito (pagou a mais) não abate de quem deve: entra no a pagar como "crédito de clientes". Atendimento finalizado sem fatura gerada não entra e é avisado. (3) Contas = despesas pelo mês de referência até o mês, não pagas até o último dia (compras do cartão contam pela fatura); fatura do cartão pelo mês da fatura. (4) Semanas de prestadores: as 10 últimas semanas que tocam o mês, não pagas até o último dia; quem foi pago depois entra pelo valor congelado no pagamento; a semana que vira o mês conta só os dias até o último dia (extra e ajuste ficam no mês do sábado); semana negativa (vale maior que o ganho) conta 0. (5) Multas pela data da multa, não pagas até o último dia. (6) O saldo pode ser negativo e se digita no Fechamento ou no próprio cartão do giro; sem saldo, o giro fica em branco e a variação só aparece com os dois meses digitados. (7) Thábata 10/12: "coloca tudo que faz parte de um giro" (pensando na venda: o giro é o que é do dono). Entram o dinheiro no caixa das vans (último caixa de cada van no mês; fechado = o contado, aberto = o calculado) e, no a pagar, o saldo das reservas de férias dos prestadores no último dia. Contas fixas que ainda não geraram a conta continuam de fora (a conta do mês é gerada no começo dele).
Alternativa: (1) congelar os números no momento em que o Carlos digita o saldo; (2) somar o crédito de quem pagou a mais junto com o a receber (líquido); (4) contar a semana inteira no mês da segunda-feira.
Se estiver errado: só leitura, sem nada gravado além do saldo; trocar = mudar `priv.giro_foto` / `priv.giro_prestadores` numa migration nova.
Arquivos: supabase/migrations/20261210000130_giro_empresa.sql, supabase/migrations/20261210000131_giro_caixa_reservas.sql, web/src/componentes/GiroEmpresa.tsx, web/src/componentes/SaldoConta.tsx, web/src/paginas/Fechamento.tsx
Situação: aguardando Thábata

## D-145 · A · 2026-12-09 · U24 Fatura do cartão (dinheiro)
Dúvida: como a fatura vira conta a pagar sem contar a despesa duas vezes, e o que fazer com o estorno e com correções.
Escolhi: (1) a conta a pagar é a própria fatura (tabela nova), não um lançamento; cada compra é despesa do mês da fatura com o vencimento da fatura, ainda não paga; pagar a fatura marca a fatura e as compras como pagas na data (o fluxo de caixa sai com o total uma vez só). (2) Estorno (C) é despesa negativa na categoria escolhida, dividida como as compras. (3) Compra importada não se edita nem se apaga sozinha (o total deixaria de bater): para corrigir, apaga a fatura inteira (não paga, mês aberto) e importa de novo. (4) Fatura não se paga com cartão; a importação recusa categoria DAS e total D − C zero ou negativo.
Alternativa: (1) lançar o total como despesa e as compras só como detalhe; (3) deixar editar a compra e recalcular o total.
Se estiver errado: (1) estrutural (migration nova); (3) tirar o gatilho `fatura_cartao_travada` e recalcular o total ao editar.
Arquivos: supabase/migrations/20261209000123_fatura_cartao.sql, web/src/paginas/FaturaCartao.tsx, web/src/paginas/ContasPagar.tsx
Situação: aprovada (Thábata 10/12)

## D-143 · A · 2026-12-09 · U23 Contas a pagar (dinheiro)
Dúvida: o pedido não diz o que acontece com as despesas já lançadas nem quando o valor pode mudar ao pagar.
Escolhi: (1) todas as despesas que já existiam ficam "pagas na data do lançamento"; o fluxo de caixa passou a somar despesas pela data do pagamento, então um mês passado com despesa lançada com data de outro mês muda de valor no fluxo (o resultado das vans não muda). (2) Corrigir o valor ao pagar só na conta gerada por conta fixa marcada "valor varia" (e só em mês aberto); nas outras, edita em Despesas. (3) "Marcar como paga" é livre em mês fechado só para a conta ainda não paga; trocar a data de uma já paga em mês fechado pede reabrir.
Alternativa: (1) as antigas pagas no mês de referência (o fluxo passado fica igual); (2) qualquer despesa muda o valor ao pagar.
Se estiver errado: (1) um UPDATE nas antigas; (2) e (3) uma linha cada em `marcar_conta_paga`.
Arquivos: supabase/migrations/20261209000121_contas_a_pagar.sql
Situação: aprovada (Thábata 09/12: ainda não há despesa real lançada, então não muda nada)

## Nível B

## D-159 · B · 2026-12-10 · Fornecedores por planilha
Dúvida: a Thábata pediu (10/12) que os fornecedores com CNPJ achados na planilha do cartão entrem na lista de Fornecedores, com CNPJ e categoria, para ela revisar. Os dados reais não podem ir para o repositório (seed), então precisam entrar pelo app.
Escolhi: em Cadastros › Fornecedores, "Subir planilha (Nome, CNPJ, Categoria)", com a coluna opcional Recibo. Fornecedor novo é cadastrado. Se já existe um com o mesmo nome (sem diferença de maiúsculas) ou o mesmo CNPJ, só completa CNPJ e categoria que estejam vazios e liga o recibo. O que já está preenchido não muda (correção é no cadastro). Categoria que não existe recusa a planilha inteira, dizendo qual. A lista para revisar foi entregue fora do repositório (Fornecedores_para_revisar.xlsx).
Alternativa: cadastrar um por um na tela.
Se estiver errado: editar ou desativar o fornecedor no cadastro.
Arquivos: supabase/migrations/20261210000138_importar_fornecedores.sql, web/src/componentes/CadastrosContas.tsx, web/src/lib/contasPagar.ts
Situação: aguardando Thábata

## D-158 · B · 2026-12-10 · Van de cada compra do cartão (valor por van)
Dúvida: a Thábata disse (10/12) que nem toda compra do cartão é para todas as vans: a parcela seguinte deve vir com a van da anterior e a compra nova deve ficar em aberto para ela dizer (para o contador não importa, para o sistema sim). Na planilha dela há compras divididas em valores diferentes entre duas vans (ex.: R$ 338,00 na Van 2 e R$ 127,50 na Van 3).
Escolhi: na conferência, a van de toda compra nova começa vazia e a fatura não salva sem ela. As opções são "Todas as vans (dividir igual)", uma van, ou "Valor por van" (um campo por van ativa, que precisa somar o valor da linha). A parcela seguinte vem com a divisão da anterior. Se o valor mudar (centavos da última parcela), reparte na mesma proporção. Se a van foi desativada, fica em aberto. Valor por van é despesa da van (como "valor por van" em Despesas do mês). A planilha pode trazer a coluna Van ("Todas", "Van 2", "Van 2 e Van 3" ou "Van 2 R$ 338,00 + Van 3 R$ 127,50"), e a planilha do contador sai nesse mesmo formato, então ela pode ser completada e subida de volta. "Recibo" na coluna NF não vira número de NF.
Alternativa: manter "Todas" como padrão (mais rápido, mas erra a despesa por van sem ninguém ver).
Se estiver errado: voltar o padrão para "Todas" na tela (uma linha).
Arquivos: supabase/migrations/20261210000137_fatura_cartao_valor_por_van.sql, web/src/paginas/FaturaCartao.tsx, web/src/lib/faturaCartao.ts
Situação: aguardando Thábata

## D-157 · B · 2026-12-10 · Fornecedor que manda recibo (Uber, Zul)
Dúvida: Uber e Zul não emitem NF; a Thábata manda o recibo. Como não destacar essas linhas como "sem NF"?
Escolhi: opção "Não emite NF: manda recibo" no cadastro do fornecedor (liga em qualquer um). Despesa ou compra do cartão desse fornecedor sem NF sai com "Recibo" no lugar da NF em "Pagamentos do mês" e na planilha da fatura para o contador, sem destaque. Uber (Transporte) e Zul (Estacionamento) já vêm cadastrados com recibo. "Zul" e "Pare Azul" na descrição sugerem Estacionamento.
Alternativa: digitar "recibo" no campo NF a cada linha.
Se estiver errado: desligar a opção no fornecedor.
Arquivos: supabase/migrations/20261210000136_fornecedor_recibo.sql, web/src/componentes/CadastrosContas.tsx
Situação: aguardando Thábata

## D-153 · B · 2026-12-10 · U21 Lista suspensa sempre que possível
Dúvida: quais escolhas em botão viram lista e quais ficam.
Escolhi: viraram lista suspensa porte e sexo do pet (sexo vazio = "não informado"), espécie e porte-padrão da raça em Preços (vazio = "no pet"), forma de cobrança do cliente, tipo (despesa/receita) e divisão em Despesas, forma de pagamento do prestador, abrangência do feriado, "onde a categoria aparece" e "Como encaixar" (A encaixar). Ficaram em botão: abas (Mês/Previsão), filtros (Fechamento), o dia no calendário do prestador, o "principal" de cada contato (marca uma linha) e tudo do app da van. Em Acessos, o perfil já vem do botão "+ Novo administrador / + Novo login de van" (ação), então não mudou.
Alternativa: manter em botão as listas de 2 opções (cobrança, tipo, Como encaixar), que são um toque só.
Se estiver errado: voltar o componente de cada tela (um bloco cada).
Arquivos: web/src/componentes/PetForm.tsx, web/src/paginas/{Precos,ClienteEditar,Despesas,PrestadorEditar,Cadastros,AEncaixar}.tsx
Situação: aguardando Thábata

## D-152 · B · 2026-12-10 · U29 Previsão do próximo mês
Dúvida: detalhes não ditos da previsão.
Escolhi: (1) a previsão é do mês seguinte ao escolhido na aba Previsão (escolher novembro mostra dezembro). (2) Faturamento usa os atendimentos já na agenda e, para os dias que a projeção diária (56 dias) ainda não criou, a agenda fixa calculada na hora, sem criar atendimento; preço = o vigente no dia de cada atendimento; serviço sem preço conta R$ 0 e aparece "N serviços sem preço". (3) Contas = só as com vencimento dentro do mês e não pagas (as atrasadas de meses anteriores ficam de fora); conta fixa ainda não gerada entra pelo valor cadastrado, marcada "prevista". Compras da fatura não contam sozinhas, só a fatura. (4) Sobra prevista = faturamento esperado − contas (prestadores, DAS e reservas não entram, porque não são "contas a pagar" cadastradas).
Alternativa: (3) incluir as contas atrasadas; (4) descontar também prestadores e DAS estimados.
Se estiver errado: (1) uma linha no front; (3) e (4) mudar a função previsao_proximo_mes (migration nova).
Arquivos: supabase/migrations/20261210000129_previsao_proximo_mes.sql, web/src/componentes/PrevisaoProximoMes.tsx
Situação: aguardando Thábata

## D-151 · B · 2026-12-10 · U28 Pagamentos do mês para o contador
Dúvida: detalhes não ditos do relatório.
Escolhi: (1) a fatura do cartão entra compra por compra (com fornecedor, CNPJ e NF de cada uma), na data em que a fatura foi paga, com a forma "cartão (fatura MM/AAAA)"; a soma = o valor pago. (2) Entram também os gastos do caixa das vans (forma dinheiro, sem NF) e os vales dos prestadores, porque também são dinheiro que saiu. (3) Prestador: uma linha por semana paga (pela data do "Pago"); a coluna NF mostra o valor da NF do mês da pessoa (o mesmo do relatório "NF do mês"), na primeira linha dela. (4) Destaque "sem NF" só em despesa, compra do cartão e gasto do caixa; prestador e vale não. (5) A retirada do sócio não entra. (6) Fica na aba Mês de Relatórios, depois do Fluxo de caixa.
Alternativa: (1) uma linha só com o total da fatura; (2) só despesas, fatura e prestadores; (5) incluir a retirada (pró-labore e distribuição).
Se estiver errado: uma parte do `pagamentos_contador` (migration nova) e a tela.
Arquivos: supabase/migrations/20261210000128_pagamentos_contador.sql, web/src/paginas/Relatorios.tsx
Situação: aguardando Thábata

## D-149 · B · 2026-12-10 · Histórico com período e retirada no Resultado por van (resposta da Thábata à D-148)
Dúvida: a Thábata aprovou o Capital Pet só dos meses confirmados (10/12), quer um fechamento real por van (entrada − despesa = quanto sobra para o Carlos) e perguntou se dá para escolher os meses do histórico.
Escolhi: (1) o "Resultado por van" da aba Mês já é o fechamento real (faturamento − despesas da van − prestadores + receitas − rateio − DAS − férias = Resultado); com a retirada do mês confirmada, ganha as colunas "Retirada do sócio" (parte de cada van) e "Fica na empresa" (resultado − retirada), também na planilha. (2) Histórico da Previsão com período escolhido: 3, 6, 12, 24 ou 36 meses, terminando no mês escolhido no topo de Relatórios (trocar o mês mostra outro ano).
Alternativa: (2) escolher mês inicial e final livres.
Se estiver errado: (1) só tela; (2) `previsao_indicadores(p_mes, p_hoje, p_meses)` já aceita 1 a 36 meses, mudar só a lista na tela.
Arquivos: supabase/migrations/20261210000126_historico_periodo.sql, web/src/paginas/Relatorios.tsx, web/src/componentes/IndicadoresPrevisao.tsx
Situação: aguardando Thábata

## D-147 · B · 2026-12-09 · U26 Indicadores, 12 meses e despesas por categoria
Dúvida: detalhes não ditos das contas da aba Previsão.
Escolhi: (1) custo = faturamento − resultado + receitas avulsas (o mesmo da meta, D-142), por van e no total; faturamento e resultado são os do "Resultado por van". (2) Dias trabalhados do total = soma dos dias das vans ÷ vans ativas de hoje; por van, número inteiro. (3) Dia perdido = dia útil já passado (antes de hoje) sem atendimento finalizado, só para vans ativas. (4) Faturamento por dia da semana = faturado nos dias com atendimento ÷ quantos desses dias houve (a empresa toda). (5) A média de 12 meses conta só os meses com movimento (faturamento ou custo), para os meses antes do sistema não puxarem a média para baixo. (6) Despesas por categoria = lançamentos de despesa pelo mês de referência (o estorno do cartão abate) + gastos do caixa das vans, mais as linhas "Prestadores" e "Reservas", para o total bater com o custo; variação = mês − média. (7) Fornecedores: os 10 com mais gasto no mês. (8) Retirada e Capital Pet ficam "—" no histórico até a U27.
Alternativa: (2) dividir pelas vans que trabalharam no mês; (5) média dos 12 meses inteiros; (6) só as categorias de despesa, sem prestadores e reservas.
Se estiver errado: uma linha cada em `previsao_indicadores` / `priv.ind_mes` / `priv.categorias_mes` (migration nova).
Arquivos: supabase/migrations/20261209000124_indicadores_previsao.sql, web/src/componentes/IndicadoresPrevisao.tsx, web/src/lib/indicadores.ts
Situação: aguardando Thábata

## D-146 · B · 2026-12-09 · U24 Fatura do cartão (detalhes)
Dúvida: detalhes não ditos da importação.
Escolhi: a tela "Fatura do cartão" abre pelo botão "Importar fatura do cartão" em Contas a pagar (não entrou no menu); lê a primeira aba, acha o cabeçalho Data/Descrição/Valor/C-D nas 30 primeiras linhas, ignora linhas sem data (resumo do fim) e de valor zero; data só com dia/mês usa o ano da fatura (mês depois do da fatura = ano anterior); sem coluna C/D, valor negativo = C. Parcela ("2/4", "02 DE 04", "PARC 1/3") aparece na conferência e fica na descrição, sem lançar as seguintes. Sugestão: última despesa com a mesma descrição (sem parcela) → fornecedor e categoria; senão fornecedor cujo nome aparece na descrição; senão palavras-chave (posto → Combustível, auto peças → Mecânica, petz → Produtos etc.). Van padrão "todas (dividir)" ou uma van. Fornecedor novo é criado ao salvar (nome igual a um existente usa o existente), com CNPJ opcional. Fatura do mesmo mês pede para marcar "importar de novo mesmo assim". O .xlsx do contador baixa logo depois de salvar e na lista de faturas importadas, com o total D − C no fim. Aviso no sino da fatura (3 dias e no dia), não das compras.
Alternativa: tela no menu; parcela nos campos de parcela.
Se estiver errado: uma linha cada na tela ou em `web/src/lib/faturaCartao.ts`.
Arquivos: web/src/lib/faturaCartao.ts, web/src/paginas/FaturaCartao.tsx, supabase/migrations/20261209000123_fatura_cartao.sql

## D-142 · B · 2026-12-09 · U25 Meta do mês e acompanhamento
Dúvida: detalhes não ditos da meta (custo de um mês, projeção, vans, onde fica a tela).
Escolhi: custo de um mês fechado = despesas + prestadores + rateio + DAS + reservas (a receita avulsa não abate o custo, embora o requisito diga "faturamento − resultado"); vans ativas de hoje para a meta por van; projeção = faturado dos dias antes de hoje ÷ dias úteis antes de hoje × dias úteis do mês (hoje ainda está em andamento); "meta até hoje" conta o dia de hoje; Relatórios ganhou as abas "Mês" e "Previsão"; o cartão "Ontem" no Planejamento mostra o dia anterior a hoje (não ao dia aberto) e, sem meta, um link "Definir a meta"; meta_mes entra na lista da fase de testes.
Alternativa: custo = faturamento − resultado ao pé da letra (receita avulsa baixa a meta); vans ativas em cada dia.
Se estiver errado: uma linha na função meta_mes_acompanhamento.
Arquivos: supabase/migrations/20261209000120_meta_mes.sql, web/src/componentes/MetaDoMes.tsx, web/src/componentes/CartaoOntemMeta.tsx

## D-144 · B · 2026-12-09 · U23 Contas a pagar (detalhes)
Dúvida: detalhes não ditos de conta fixa, fornecedor e tela.
Escolhi: conta fixa divide em todas as vans, uma ou duas (sem "valor por van"), não aceita DAS; conta fixa com van desativada ou categoria só da van não gera a conta (sem aviso). A conta do mês é criada todo dia às 8h10 se ainda não existe (vale o "dia 1" mesmo se o job falhar) e ao abrir Planejamento ou Contas a pagar; conta fixa cadastrada depois do vencimento deste mês começa no mês seguinte; a conta do mês apagada não volta e não muda de mês. Fornecedor aceita CNPJ (14) ou CPF (11). "Desta semana" = hoje e os 6 dias seguintes; "a pagar neste mês" inclui as vencidas de meses anteriores. No formulário de Despesas os campos de pagamento são opcionais; vencimento sem "paga em" = fica em Contas a pagar. Fornecedores e Contas fixas ficam em Cadastros; Contas a pagar entra no menu depois de Despesas.
Alternativa: "valor por van" na conta fixa; semana de segunda a domingo; cadastros dentro da própria tela de Contas a pagar.
Se estiver errado: front (`web/src/lib/contasPagar.ts`, `componentes/CadastrosContas.tsx`) e `priv.gerar_contas_fixas`.
Arquivos: supabase/migrations/20261209000121_contas_a_pagar.sql, web/src/paginas/ContasPagar.tsx, web/src/componentes/CadastrosContas.tsx, web/src/paginas/Despesas.tsx
Situação: aguardando Thábata

## D-139 · B · 2026-12-09 · U19 Bairros atendidos
Dúvida: o pedido diz que os CEPs dos clientes vão formando a lista de áreas atendidas, sem trava; não diz a unidade (CEP, faixa de CEP ou bairro) nem onde aparece.
Escolhi: unidade = bairro + cidade (do condomínio ou da casa; sem acento e maiúsculas), com os CEPs listados em cada bairro; só clientes ativos; calculada na hora, sem tabela nova. Lista em Cadastros → "Bairros atendidos" (com busca). No cadastro do cliente, bairro sem nenhum outro cliente ativo mostra "Bairro novo: … Confira se a van atende. É só um aviso" e salva normalmente.
Alternativa: faixa de CEP (5 primeiros dígitos); tabela própria para marcar bairros "não atendemos" (seria o passo para virar trava).
Se estiver errado: só front (`web/src/lib/areas.ts`, Cadastros, ClienteEditar); virar trava ou ter "não atendemos" pede tabela nova.
Arquivos: web/src/lib/areas.ts, web/src/dados/clientes.ts, web/src/paginas/Cadastros.tsx, web/src/paginas/ClienteEditar.tsx
Situação: aguardando Thábata

## D-140 · B · 2026-12-09 · U20 Endereço comercial e lista suspensa
Dúvida: o pedido diz "Comercial" com nome da empresa e "lista suspensa sempre que possível"; não diz onde o nome da empresa aparece nem quais botões viram lista.
Escolhi: campo `empresa_nome` no cliente (obrigatório se Comercial; casa e condomínio ficam sem). Aparece na van como "Empresa X" no lugar de torre/apto e no planejamento no lugar do bairro. O nome do cliente continua sendo o dono/responsável. Tipo de endereço virou lista suspensa. As outras escolhas em botões do Carlos e do financeiro ficam para a U21; no app da van ficam os botões grandes (poucos toques).
Alternativa: usar o próprio nome do cliente como nome da empresa; trocar também os botões da van.
Se estiver errado: front (ClienteEditar, lib/van.ts, lib/planejamento.ts); o campo no banco fica.
Arquivos: supabase/migrations/20261209000109_endereco_comercial.sql, web/src/paginas/ClienteEditar.tsx, web/src/lib/contatos.ts, web/src/lib/van.ts, web/src/lib/planejamento.ts
Situação: aguardando Thábata

## Resolvidas


## D-141 · B · 2026-12-09 · U22 Categorias novas de despesa
Dúvida: o pedido diz que o Rastreador entra em Sistemas e telefone, mas não diz o que fazer com os lançamentos já feitos em Rastreador; também não diz a ordem da lista.
Escolhi: Rastreador é desativada e os lançamentos antigos continuam nela (nada muda em mês já fechado); os novos vão em Sistemas e telefone. "Laços, bandanas e toalhas" virou Toalhas e "Manutenção" virou Mecânica (lançamentos antigos ficam nelas). Ordem das telas = a ordem da lista nos requisitos.
Alternativa: mover os lançamentos de Rastreador para Sistemas e telefone (muda relatórios de meses passados).
Se estiver errado: uma migration curta que troca a categoria desses lançamentos.
Arquivos: supabase/migrations/20261209000110_categorias_novas.sql, supabase/seed.sql
Situação: aguardando Thábata
