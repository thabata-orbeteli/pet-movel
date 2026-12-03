# Requisitos e decisões — Studio Pet Móvel

Fonte da verdade do produto. Consolidado em 02/12/2026 com as decisões tomadas com a Thábata nesse dia.

## Objetivo

Substituir a planilha de agenda, o papel do caixa, o Pet Control e as planilhas de contas por um sistema web único. A equipe registra o dia no celular da van e o Carlos planeja, paga a equipe e cobra os clientes sem redigitar nada.

- **Empresa:** Studio Pet Móvel. Banho e tosa em van desde 2011, com 3 vans, em São Bernardo, Santo André e São Caetano.
- **Plataforma:** web app responsivo e instalável no celular (PWA), para celular, tablet e computador.
- **Visão:** depois de validado na Studio Pet Móvel, virar produto para outros pet móveis. O banco já nasce com `empresa_id` em todas as tabelas, mas nenhuma funcionalidade de SaaS entra agora.
- **Escopo:** o sistema completo, construído até 30/12/2026. As etapas definem só a ordem de construção.

## Princípios

- **Tudo num lugar só:** agenda, van, cobrança, equipe e financeiro no mesmo sistema.
- **O Carlos controla agenda e cadastros:** só ele cadastra, agenda, reagenda e cancela. A equipe registra o que fez.
- **O Carlos preenche o mínimo:** tudo que puder vir de outra fonte (planilhas, Pet Control, agenda do celular, CEP) é importado ou sugerido.
- **Lista suspensa com busca** em toda opção que vem de cadastro ou lista fixa (condomínio, raça, espécie, porte, serviço, van, prestador, categoria de gasto, papel e "quem é" do contato, frequência, dia, cidade). Digitar só nomes novos, valores e comentários.
- **Ninguém digita hora:** "No local", "Iniciado", "Finalizado", "Entregue" e o ponto gravam a hora no toque. Só o "Finalizado" é obrigatório.
- **Horário combinado e horário real ficam separados;** um nunca sobrescreve o outro.
- **Margem da van e resultado com rateio são números diferentes.**
- **Registrar o que o Carlos já decide;** sugestões automáticas só depois, com dados coletados.
- **Custo zero de infraestrutura.**
- **A equipe não vê tabela de preços, preço por serviço, comissões nem faturas de outros clientes,** e isso é garantido no banco, não só na tela. Ela vê só o valor a receber do cliente que está pagando na hora.
- **Toda alteração fica registrada:** quem fez, quando, valor antigo e novo.

## Dados da empresa

| Campo | Valor |
| --- | --- |
| Nome | Studio Pet Móvel |
| Razão social | Studio Pet Móvel LTDA |
| CNPJ (também chave Pix) | 19.780.608/0001-04 |
| E-mail | falecom@studiopetmovel.com |
| Site | studiopetmovel.com.br |
| WhatsApp Business | (11) 96511-2022 |
| Identidade visual | amarelo #FDB934, cinza-escuro #2B2B2E, cinza-claro #BCBDBF; títulos em Barlow Condensed e texto em Source Sans 3 |

## Acessos

| Acesso | Quem | O que faz |
| --- | --- | --- |
| Administrador | Login `admin` (Carlos) e login `dev` (Thábata), com senha | Tudo |
| Operação (van) | Um login por van: `VAN 01`, `VAN 02`, `VAN 03`, no celular da empresa, que fica logado | Atendimentos do dia da própria van, confirmação da escala, observações, nome de quem leva e busca, "Avisar o Carlos", caixa da van e ponto. Sem tabela de preços nem comissões; vê só o valor a receber do cliente que está pagando |

- A equipe nunca digita senha: a senha de cada van é definida pelo Carlos e digitada por ele uma vez em cada celular, que fica logado.
- Celular perdido: o Carlos troca a senha da van e encerra as sessões abertas dela.
- Outros perfis (por exemplo, só financeiro) podem entrar depois. O cliente final não tem login; ele acessa só a página da fatura pelo link.

## Clientes, condomínios, contatos e pets

- **Cadastro:** feito só pelo Carlos. Cliente novo (inclusive avulso) é cadastrado antes de ser encaixado.
- **CEP obrigatório** em todo cliente novo. Ao digitar o CEP, rua, bairro e cidade se preenchem sozinhos (ViaCEP, gratuito); o Carlos completa só o número. Clientes migrados sem CEP ficam marcados para completar.
- **Condomínio:** entidade própria com endereço completo (CEP, rua, número, bairro, cidade). No cadastro do cliente, o Carlos escolhe o condomínio na lista (aparece com nome e bairro, para evitar duplicado) e o endereço vem junto; ele digita só torre e apto.
- **Cliente:** condomínio ou endereço de casa, torre e apto, restrições de horário ("a partir das 13h", "pronto até 11h"), recado para a equipe (portaria, interfone, vaga) e forma de cobrança (mensal ou no dia).
- **Contatos:** cada cliente tem um ou mais contatos, com WhatsApp no formato +55 DDD número, papéis e o campo **"quem é"** (dono, familiar, funcionária, portaria, outro):
  - **paga:** recebe a cobrança;
  - **agenda:** marca e remarca;
  - **leva e busca:** entrega e recebe o pet (pode ser o dono, um filho, a funcionária da casa etc.).
- Uma pessoa pode ter vários papéis, e um papel pode ter várias pessoas. Em cada papel (inclusive leva e busca), um contato é o **principal**. A van vê só o **nome e o "quem é"** dos contatos de leva e busca (o principal primeiro), **sem telefone**: as vans não têm WhatsApp e o contato com o cliente é sempre pelo Carlos.
- **Importação de contatos:** o Carlos exporta a agenda do celular (.vcf ou .csv do Google Contatos); um script casa os nomes com clientes e pets e preenche o WhatsApp. O que não casar com certeza vai para uma lista de conferência.
- **Pet:** nome, espécie, raça, sexo, porte (P, M, G), pelagem, nascimento e observações para a equipe. O porte vem da raça e pode ser mudado; ao trocar a raça, a tela sugere o porte novo.
- **Ficha do cliente:** mostra os preços próprios do cliente e de cada pet, o histórico e o registro de quem alterou o quê.

## Agenda e recorrência

- **Ciclo:** 4 semanas (A, B, C, D) que continua de um mês para o outro. Referência: a semana de 30/11/2026 é D (a de 02/03/2026 foi A).
- **Posição-padrão de cada cliente fixo:** frequência, semanas do ciclo, dia da semana, van sugerida, posição na lista, serviços-padrão, janela de horário e restrição de horário.
- **Van sugerida:** a van da posição-padrão é só sugestão. Os atendimentos nascem nela, mas o Carlos troca a van no planejamento só para aquele dia, sem mexer na posição-padrão, e a projeção diária não desfaz a troca.
- **Frequências:** semanal; quinzenal (A+C ou B+D); mensal (regra fixa, como "2ª terça do mês").
- **Regiões:** as vans não têm região fixa. O padrão (ex.: terça e sábado em Santo André) fica nas posições-padrão. Com os CEPs, uma sugestão de encaixe por proximidade fica para o futuro.
- **Agenda projetada:** o sistema mantém as próximas 8 semanas geradas a partir das posições-padrão. O Carlos agenda direto nas datas.
- **Alterações:** valem só para aquela data ou para sempre. "Para sempre" muda a posição-padrão a partir de uma data e refaz os dias projetados que ninguém alterou.
- **Trocar quinzena:** botão na ficha que muda A+C ⇄ B+D a partir de uma data, sem perder o histórico.
- **A agenda é por ordem, não por horário:** uma lista ordenada por van e por dia.
- **Janela de horário:** sempre uma janela (ex.: "entre 9h e 10h"), dentro de 8h–17h, em horas cheias ou meias horas. Capacidade de referência: cerca de 10 banhos por van por dia.
- **Situações do atendimento:** agendado, em andamento, finalizado e cancelado. Só o Carlos reagenda ou cancela, e a mudança aparece na hora no app da van. Cancelado não entra na fatura nem trava o fechamento.
- **Feriados:** lista de feriados nacionais, estaduais (SP) e das três cidades; o sistema avisa no planejamento. O Carlos decide quantas vans trabalham; a agenda não muda sozinha.
- **"A encaixar":** lista de pedidos sem data, do mais antigo para o mais novo. **Só o Carlos anota e encaixa**; o pedido exige cliente cadastrado. A van usa o recado para o Carlos ao finalizar. Ao encaixar, o pedido vira atendimento, ou recorrência se for fixo.
- **Migração da AGENDA.xlsx:** entram os clientes semanais (verde) e quinzenais (azul), com dia, van (que entra como van sugerida) e posição. Cores e comentários são ignorados. Número entre parênteses = quantidade de pets; "SC" = São Caetano do Sul; "NP" = Nova Petrópolis (bairro). Mensais entram à mão.

## Planejamento do dia e escala

- **Planejamento do dia:** as 3 vans lado a lado. O Carlos arrasta clientes para mudar a ordem ou trocar de van, e as mudanças aparecem na hora no app da van.
- **Escala do dia por van:** motorista + **uma** pessoa de banho e tosa (a banhista ou o tosador). É a base das diárias e das comissões automáticas.
- **Confirmação da escala:** ao abrir o dia, a van confirma quem está nela com um toque. Se for diferente, o Carlos é avisado e ajusta.
- **Atendimento avulso:** pode ser incluído no planejamento.
- **Acompanhamento ao vivo:** no planejamento, cada atendimento mostra o andamento (a caminho, no local, iniciado, finalizado, entregue). O card fica vermelho e piscando quando a equipe toca "Avisar o Carlos" ou quando uma espera passa do tempo definido pelo Carlos (padrão: 10 minutos): "No local" sem "Iniciado" (cliente não trouxe o pet) ou "Finalizado" sem "Entregue" (cliente não veio buscar). O alerta some quando a van toca qualquer botão do próximo atendimento.
- **Lembretes de amanhã:** abre o WhatsApp do contato principal de agenda de cada cliente, um por vez, com o texto pronto. Envio manual.

> Boa tarde, {nome}! Amanhã, {dia} ({data}), o Studio Pet Móvel vai até você para o {serviço} {do/da} {pet(s)}, entre {início} e {fim}. Se precisar remarcar, é só responder aqui.
> Grato
> STUDIO PET MÓVEL - Carlos

## App da van

- **Lista do dia em ordem.** Para cada atendimento: endereço que abre no Waze ou Maps; janela e restrição; recado do endereço; nome de quem leva e busca o pet (sem telefone); observações de cada pet; serviços a fazer.
- **Toques do atendimento:** um botão só, sempre no mesmo lugar, que muda de nome: "No local" → "Iniciado" → "Finalizado" → "Entregue". Cada toque grava a hora. "Finalizado" (serviço feito) é obrigatório; os outros são opcionais: a equipe pode pular, sem aviso e sem correção do Carlos.
- **Avisar o Carlos:** botão separado, que aparece nas duas esperas: depois do "No local" (cliente não trouxe o pet) e depois do "Finalizado" (cliente não veio buscar). Acende o alerta no painel do Carlos com o motivo; a equipe continua podendo ligar para ele.
- **Finalizar é obrigatório:** o toque "Finalizado" fecha o atendimento, manda para a cobrança e grava a hora.
- **Parada:** atendimentos seguidos na lista, da mesma van e dia, com o mesmo condomínio cadastrado, formam uma parada. "No local" é tocado uma vez e vale para todos; "Iniciado", "Finalizado" e "Entregue" são por cliente. Se a van sair e voltar ao condomínio mais tarde, é outra parada. Casas sem condomínio não são agrupadas.
- **Ao finalizar:** a equipe confirma os serviços feitos; pode adicionar um serviço feito a mais (entra na fatura); marca G quando o cão for muito grande; pode deixar um recado para o Carlos.
- **Atendimento finalizado** sempre gera cobrança e entra na fatura do mês do cliente.
- **Avulso que paga no dia:** ao finalizar, a van vê o total a cobrar, sem o preço de cada serviço, e registra no caixa o que recebeu.
- **Sem sinal:** a lista do dia fica guardada no celular. As ações ficam guardadas com a hora do celular e são enviadas quando a conexão volta.
- **Van e Carlos ao mesmo tempo:** a van registra só o que aconteceu; o Carlos mexe só no plano. O que a van registrou nunca é descartado. Se os dois se cruzarem, o registro é aplicado e o Carlos recebe um aviso para conferir. Uma ação antiga da van não desfaz uma correção mais nova do Carlos.
- **Esqueceu de finalizar:** o Carlos finaliza depois, com registro. Horas que faltam não são corrigidas.

## Preços

- **Preço por pet.** A fatura soma os pets do cliente.
- **Tabela:** serviço × espécie × porte (P, M, G). Serviços: banho (já inclui a tosa higiênica), tosa da raça, hidratação, trimming, stripping.
- **Novos serviços:** o Carlos cria serviços na tela de preços, com preço por espécie e porte e, se quiser, uma comissão ligada. Serviço que não é mais usado é desativado, sem perder o histórico.
- **Raças:** cada raça tem espécie e porte-padrão. Uma raça pode ter preço exclusivo para um serviço.
- **Preço próprio do cliente:** por serviço, para todos os pets dele ou para um pet específico. Sem vigência: mudar vale para o que ainda não foi finalizado.
- **Ordem do preço:** preço do pet → preço do cliente → preço exclusivo da raça → tabela por espécie e porte.
- **Antes de finalizar:** planejamento, ficha e fechamento mostram o valor previsto pelo preço vigente na data.
- **Valor gravado:** ao finalizar, o valor fica gravado no atendimento. Reajuste depois não muda o passado.
- **Reajuste:** cria uma tabela nova com data de início (percentual para todos ou valor por serviço), aplicada à tabela e aos preços de raça; preços próprios não mudam sozinhos, e o sistema lista quais ficam de fora.
- **Ajuste pontual:** o Carlos pode ajustar o valor de um atendimento, com registro; o atendimento fica marcado como "ajustado".

## Cobrança e fatura

- **Período da fatura: mês do calendário** (dia 1 ao último dia), pelos atendimentos finalizados no mês. O Carlos cobra a partir do dia 1 do mês seguinte.
- **Plano:** a maioria paga ao Carlos (Pix com comprovante). Poucos pagam em dinheiro na van; a equipe pode registrar, ou o Carlos dá baixa depois.
- **Quem paga no dia** fica com a fatura zerada.
- **Fechamento do mês:** total a cobrar, faturas por situação e pendências. Um atendimento agendado ou em andamento bloqueia a fatura daquele cliente até ser conferido.
- **Situações da fatura:** pronta, enviada, paga parcial, paga a conferir, paga.
- **Pagamentos:** cada fatura pode ter vários. Pagamento parcial deixa saldo, que passa para a fatura do mês seguinte e aparece na mensagem e na página.
- **Envio:** "Enviar cobranças" lista **só faturas com saldo em aberto** e abre o WhatsApp do contato pagador principal, um por vez, com o texto pronto. O Carlos toca em "Enviei · próxima".

> Boa tarde, {nome}! Segue o fechamento de {MÊS}:
>
> {data} · {pet} ({serviços}) · …
>
> Saldo de {mês anterior}: R$ {saldo} (quando houver)
>
> Total: R$ {total}
>
> PIX - CNPJ: 19780608000104
> Detalhes e Pix copia e cola: {link da fatura}
>
> Por gentileza, caso seja transferência via PIX, enviar comprovante.
>
> Grato
> STUDIO PET MÓVEL - Carlos

- **Página da fatura** (link sem login): atendimentos por data, pet e serviço com valores, saldo anterior, total, Pix copia e cola com o valor, botão para enviar o comprovante pelo WhatsApp e os dados da empresa.
- **Segurança do link:** código aleatório longo; a página mostra só primeiro nome, pets, serviços, valores e Pix, sem endereço nem telefone, e não aparece em buscadores.
- **Pix copia e cola:** BR Code estático (chave, valor, identificador), sem integração com banco.
- **Baixa:** o administrador marca como paga quando chega o comprovante; a van pode registrar no caixa que recebeu a fatura de um cliente (vê o valor em aberto e digita o recebido). Fica "a conferir" até o administrador confirmar; valor menor vira paga parcial.
- **Valor diferente do esperado:** o banco compara o digitado com o esperado (avulso: soma dos serviços finalizados no dia; fatura: saldo em aberto). Se não bater, a van vê "Valor diferente: esperado R$ X, recebido R$ Y. O Carlos foi avisado", e o Carlos recebe o aviso.
- **Fatura já enviada:** se o Carlos alterar um atendimento dela, o sistema avisa para reenviar.
- **Mês fechado:** depois do fechamento, alterações exigem reabrir o mês, só pelo administrador e com registro.

## Caixa da van

- **Só dinheiro.** Cartão fica com o Carlos.
- **Saldo:** saldo inicial (dinheiro de emergência, digitado ao abrir o caixa) e saldo do dia.
- **"Gastei":** valor, categoria (lista editável pelo Carlos; iniciais: água, gasolina, material de construção, material de limpeza, GLP, diversos, almoço Carlos) e foto do cupom.
- **"Recebi":** pagamento de avulso ou de fatura, com cliente e valor.
- **Vales:** registrados no caixa e descontados no sábado.
- **"Fechar o caixa do dia":** o Carlos confere e repõe a emergência.
- **Destino das despesas:** viram despesa daquela van.
- **Fotos:** no armazenamento do Supabase, reduzidas no celular para cerca de 150 KB.

## Prestadores e pagamento semanal

- **Cadastro:** função (banhista, tosador, motorista); forma de pagamento (diária ou hora) e valor; comissões liberadas (com valor próprio opcional por pessoa); WhatsApp, chave Pix e observações (só o administrador vê); ativo ou inativo.
- **Prestadores atuais:**

| Prestador | Função | Pagamento |
| --- | --- | --- |
| Angélica | Banhista | R$ 150 por diária |
| Larissa | Banhista | R$ 140 por diária |
| Thaís | Banhista | R$ 150 por diária |
| Tamires | Banhista | R$ 140 por diária |
| José Bispo | Tosador | R$ 19,38 por hora |
| Leonardo | Motorista | R$ 140 por diária |
| Edemir, Júnior, Bernardo, Juliano | Motoristas | R$ 150 por diária |
| Rubens, José | Motoristas | R$ 160 por diária |

- **Disponibilidade:** calendário por prestador ("vem" ou "não vem", com comentário). O planejamento avisa se alguém marcado "não vem" estiver na escala.
- **Mudança de valor:** a diária nova vale a partir de uma data; semanas já pagas não mudam.
- **Diárias:** saem da escala do dia, confirmada pela van. Se a van não confirmar, vale a escala do Carlos.
- **Ponto de quem recebe por hora (José Bispo):** o ponto é do prestador e da data. O botão aparece no celular da van em que ele está na escala; se não estiver, dá para escolher o nome e o Carlos é avisado. Quatro toques: entrada, saí para o almoço, voltei, saída. Esqueceu o almoço: desconta 1 hora. Esqueceu a saída: dia pendente para o Carlos. O Carlos pode corrigir qualquer marcação, com registro.
- **Semana de pagamento:** de segunda a sábado, paga no sábado. Trabalho num domingo conta na semana seguinte. "Semana em andamento" se atualiza sozinha: diárias + horas + comissões + extra − vales, com detalhe dia a dia.
- **Extra:** campo livre por pessoa na semana, com valor e motivo.
- **Pago:** um tique por pessoa grava data, hora e quem pagou; também "Marcar todos como pagos". Semana paga fica congelada: correção posterior entra como ajuste na semana em aberto.
- **Extrato:** "Enviar extrato da semana a cada um" abre o WhatsApp de cada prestador com o resumo.

## Comissões

| Comissão | Valor padrão | Quem pode ter |
| --- | --- | --- |
| Tosa da raça | R$ 25 | Tosador |
| Trimming | R$ 30 | Tosador |
| Stripping | R$ 30 | Tosador |
| Hidratação | R$ 5 | Banhista e tosador |
| G (cão muito grande) | R$ 10 | Banhista e tosador |

- **Tabela editável:** o Carlos edita os valores e pode criar outros tipos. O valor vale para os próximos atendimentos (fica gravado ao finalizar).
- **Valor por pessoa:** cada prestador pode ter valor próprio numa comissão (ex.: outro tosador com valor diferente). Sem valor próprio, vale o padrão (caso do José Bispo).
- **Valor gravado:** a comissão fica gravada no atendimento; o Carlos pode mudar a de um atendimento específico, com registro.
- **Quem recebe:** como cada van tem uma só pessoa de banho e tosa, a comissão vai para ela, se tiver aquela comissão liberada. Se por exceção houver duas pessoas com a mesma comissão liberada, fica pendente para o Carlos decidir na tela da semana.
- **G:** a equipe só marca ao finalizar que o cão era muito grande; não tem relação com o porte G da tabela de preços.
- **Tosa higiênica:** não gera comissão (faz parte do banho).
- **Motorista** não tem comissão.

## Financeiro

- **Mês financeiro = mês do calendário.**
- **O que entra em cada mês:**
  - faturamento dos atendimentos finalizados no mês;
  - despesas lançadas com aquele mês de referência;
  - **prestadores pelo regime de caixa:** a semana entra no mês do sábado em que foi paga. Ex.: a semana de 28/12/2026 a 02/01/2027 é paga em 02/01 e entra em janeiro. Meses com 5 sábados de pagamento têm mais gasto com prestadores (efeito aceito).
- **Despesas:** lançadas pelo Carlos em "Despesas do mês". Em cada lançamento: dividir pelas 3 vans igualmente, uma van, duas vans igualmente, ou valor específico por van.
- **Despesas do caixa da van:** entram sozinhas como despesa daquela van.
- **DAS:** rateado pela proporção do faturamento de cada van no mês anterior. No primeiro mês, o Carlos digita o faturamento de referência de cada van.
- **Parcelas de cartão:** aparecem mês a mês ("2/4").
- **Margem da van:** faturamento − despesas da van − prestadores.
- **Resultado da van:** margem − rateio das despesas divididas − DAS − reservas de férias.
- **Reserva de férias:** por prestador, opcional: saldo já guardado, valor mensal e divisão entre as vans. A tela mostra o total guardado, as saídas e o botão para usar.

## Relatórios

- **Números gerais do mês:** faturamento, visitas, pets atendidos, clientes ativos, média por cliente e valor em aberto, comparados com o mês anterior.
- **Procedimentos mais feitos:** por pet, com detalhe por porte e por van.
- **Clientes:** novos; os que pararam (sem atendimento há 60 dias); semanais, quinzenais, mensais e avulsos; condomínios com mais clientes; maiores faturas; clientes que mais fazem esperar, para entregar (do "No local" ao "Iniciado") e para buscar (do "Finalizado" ao "Entregue").
- **Resultado por van:** visitas, faturamento, despesas, prestadores, margem, rateio, DAS, reservas e resultado.
- **Prestadores:** dias, pets, pets por dia, intervalo médio entre finalizações, esperas médias e tempo médio de serviço (do "Iniciado" ao "Finalizado", só nos atendimentos com os toques, mostrando em quantos havia dado), tosas e recados de problema.
- **Exportação:** todos os relatórios podem ser baixados em planilha.
- **Contagem:** visita = parada; atendimento = cliente atendido; pets contados à parte.

## Modelo de dados

Todas as tabelas levam `empresa_id`, preenchido sozinho a partir do usuário logado; as permissões filtram sempre pela empresa. Toda tabela de negócio tem gatilho de auditoria (`log_alteracao`).

| Entidade | Principais campos |
| --- | --- |
| empresa | dados da empresa, chave Pix, textos padrão, minutos de espera para o alerta (padrão 10) |
| van | nome, placa, ativa |
| usuario | login, perfil (administrador ou van), van |
| feriado | data, nome, abrangência (nacional, estadual, municipal), cidade |
| condominio | nome, CEP, rua, número, bairro, cidade |
| cliente | condomínio, torre/apto, CEP e endereço (casa), restrições, recado, forma de cobrança |
| contato | cliente, nome, WhatsApp, "quem é", papéis (paga, agenda, leva e busca), principal por papel |
| especie / raca | nome; raça com espécie e porte-padrão |
| pet | cliente, nome, espécie, raça, sexo, porte, pelagem, nascimento, observações, comissões marcadas por padrão |
| servico | nome, descrição |
| tabela_preco / preco_servico | vigência; serviço × espécie × porte × valor |
| preco_raca | raça, serviço, valor, vigência |
| preco_cliente | cliente, pet (opcional), serviço, valor |
| recorrencia | cliente, pets, frequência, semanas do ciclo ou regra mensal, dia, van, posição, janela, serviços-padrão, vigência |
| pedido_encaixe | cliente, pedido, data, situação |
| atendimento | data, van, cliente, ordem, parada, situação, janela, horas de "No local", "Iniciado" e "Entregue" (opcionais), hora de finalização, alerta de espera (motivo, quando), origem, alterado manualmente, recado da equipe, conflito a conferir |
| atendimento_item / atendimento_item_valor | pet, serviço, agendado ou feito a mais; valor gravado, ajustado |
| atendimento_evento | tipo de ação, hora do celular, hora do servidor, dados (fila offline) |
| prestador / prestador_valor / prestador_comissao | cadastro; valor com vigência; comissões liberadas com valor próprio opcional |
| escala | data, van, prestador, função no dia, confirmado pela van |
| disponibilidade | prestador, data, vem ou não vem, comentário |
| categoria_gasto | nome, ativa |
| ponto | prestador, data, van, entrada, almoço, volta, saída |
| tipo_comissao / comissao | tipo e valor padrão; comissão gravada por atendimento, prestador, pendente de decisão |
| vale | prestador, data, valor, origem |
| semana_pagamento | prestador, semana, extra, motivo, ajuste, pago em, pago por |
| caixa_van / movimento_caixa | data, van, saldo inicial, fechamento; gasto, recebimento, vale, foto |
| lancamento_financeiro / lancamento_rateio | data, mês de referência, receita ou despesa, categoria, valor, parcela; valor por van |
| reserva / reserva_movimento | prestador, saldo, valor mensal, divisão; guardado ou usado |
| mes_financeiro | mês, situação (aberto ou fechado), faturamento de referência para o DAS (primeiro mês) |
| fatura / pagamento | cliente, mês, total, saldo anterior, situação, token do link; pagamentos |
| log_alteracao | tabela, registro, campo, valor antigo, valor novo, quem, quando |

### Como a equipe fica sem ver valores

- Preços, valores dos itens, comissões, faturas, pagamentos esperados e o log ficam em tabelas que só o administrador lê.
- A van grava por funções no banco (finalizar atendimento, registrar recebimento, toques, ponto), que calculam e guardam os valores no servidor.
- A van vê os prestadores por uma visão só com id e nome.
- A van vê o próprio caixa.
- A van vê o valor a receber só por uma função que devolve o total do cliente que está pagando.
- A van lê só clientes e pets dos atendimentos dela; de contatos, só nome e "quem é" de leva e busca, sem telefone.

## Stack

| Camada | Escolha |
| --- | --- |
| Banco, login, permissões, tempo real e arquivos | Supabase, plano grátis (Postgres, RLS, Realtime, Storage) |
| Telas | React + Vite + TypeScript + Tailwind, como PWA |
| Hospedagem | Cloudflare Pages, publicando pelo GitHub, num subdomínio de studiopetmovel.com.br |
| Scripts | Python: migração do Pet Control, da AGENDA.xlsx e dos contatos do celular; backup diário criptografado por GitHub Actions |
| CEP | ViaCEP (gratuito, sem chave) |
| Mensagens | links do WhatsApp com o texto pronto |

- **Logins das vans:** por trás de `VAN 01`, `VAN 02`, `VAN 03`, `admin` e `dev` ficam e-mails internos. A tela de login aceita o nome como está escrito, sem diferenciar maiúsculas.

## Telas

Referência visual em `docs/telas/`.

| Área | Telas |
| --- | --- |
| Dia a dia | Planejamento do dia, Ficha do cliente, Cadastro de cliente, A encaixar, Caixa da van, App da van, Ponto, Acessos |
| Fim do mês | Fechamento e cobrança, Enviar a cobrança, Página da fatura |
| Gestão | Relatórios, Prestadores e pagamento semanal, Cadastro de prestadores, Tabela de preços e raças, Despesas do mês, Feriados |

## Cronograma

| Até | Entrega |
| --- | --- |
| 6/12 | Projeto, banco com permissões e auditoria, login e cadastros |
| 12/12 | Ciclo A–D, agenda projetada, "A encaixar", planejamento do dia e escala; migração da AGENDA.xlsx e dos contatos |
| 18/12 | App da van (botão único de toques, "Avisar o Carlos", paradas, finalização, comissões, sem sinal), acompanhamento ao vivo com alertas, caixa da van e ponto; migração do Pet Control se a exportação chegar até 8/12 |
| 23/12 | Fechamento, fatura, cobrança, comissões, vales e pagamento semanal |
| 30/12 | Despesas com rateio, DAS, reservas, relatórios e exportação; revisão final |
| Janeiro | Uso real em paralelo com o processo atual e correções; primeiro fechamento inteiro pelo sistema até 30/1. Se der certo, o Pet Control é cancelado em fevereiro |

## Depois do sistema atual

- **Próxima fase:** nota fiscal por cliente; lembretes automáticos pela API do WhatsApp; cobrança de falta e cancelamento; Pix com confirmação automática; pacote mensal para o contador; portal do cliente; aniversariantes.
- **Futuro:** sugestão de encaixe por proximidade (CEP) e otimização de rota; duração estimada por serviço e porte; agendamento pelo cliente; produto para outros pet móveis.

## Riscos

- **Migração:** os dados vão precisar de limpeza (telefones, nomes de condomínio, preços próprios, raças).
- **Adoção pela equipe:** botões grandes e poucas ações. O papel fica como plano B no começo.
- **Escala errada distorce diárias e comissões:** a confirmação da van reduz o risco.
- **Inadimplência fica visível:** é preciso decidir o que fazer com quem não paga.
- **LGPD:** guardar só o necessário, acesso por perfil, link da fatura com dados mínimos e backup criptografado.
- **Plano grátis do Supabase:** projeto parado por uma semana é pausado; banco com limite de 500 MB e arquivos com 1 GB.

## Pendências com o Carlos

- Tabela de preços real e raças com preço exclusivo.
- Conferir a lista de raças (`docs/racas.md`).
- Exportação do Pet Control e quantidade de clientes ativos.
- Quantos clientes mensais existem.
- Comissão G marcada por padrão em alguns pets.
- WhatsApp e chave Pix de cada prestador.
- Exportar os contatos do celular.
- Tempo de espera que acende o alerta (padrão 10 minutos).
