# Requisitos e decisões — Studio Pet Móvel

Fonte da verdade do produto. Consolidado em 02/12/2026 com as decisões tomadas com a Thábata nesse dia.

## Objetivo

Substituir a planilha de agenda, o papel do caixa, o Pet Control e as planilhas de contas por um sistema web único. A equipe registra o dia no celular da van e o Carlos planeja, paga a equipe e cobra os clientes sem redigitar nada.

- **Empresa:** Studio Pet Móvel. Banho e tosa em van desde 2011, com 3 vans, em São Bernardo, Santo André e São Caetano.
- **Plataforma:** web app responsivo e instalável no celular (PWA), para celular, tablet e computador.
- **Visão:** depois de validado na Studio Pet Móvel, virar produto para outros pet móveis. O banco já nasce com `empresa_id` em todas as tabelas, mas nenhuma funcionalidade de SaaS entra agora. Preparação barata aprovada (Thábata 12/12, U40–U43): nome da empresa, domínio de login, nome do responsável (hoje "Carlos"), cores e logo saem da configuração, e não de texto fixo; guia para subir o sistema para outra empresa; teste que exige `empresa_id` em toda tabela. Guia de instalação separada em `docs/nova-empresa.md`; a trava é o teste `132_empresa_id_rls` (exceções: `empresa` e o `empresa_id` nulo de `log_alteracao`) (U43). O modelo de venda (uma instalação por cliente ou um sistema só para todos) ainda não foi decidido.
- **Escopo:** o sistema completo, construído até 30/12/2026. As etapas definem só a ordem de construção.

## Princípios

- **Tudo num lugar só:** agenda, van, cobrança, equipe e financeiro no mesmo sistema.
- **O Carlos controla agenda e cadastros:** só ele cadastra, agenda, reagenda e cancela. A equipe registra o que fez.
- **O Carlos preenche o mínimo:** tudo que puder vir de outra fonte (planilhas, Pet Control, agenda do celular, CEP) é importado ou sugerido.
- **Lista suspensa com busca** em toda opção que vem de cadastro ou lista fixa (condomínio, raça, espécie, porte, serviço, van, prestador, categoria de gasto, papel e "quem é" do contato, frequência, dia, cidade, tipo de endereço). Digitar só nomes novos, valores e comentários. **Regra geral (Thábata 09/12): lista suspensa sempre que possível** (as escolhas do Carlos e do financeiro que ainda são botões passam para lista suspensa, U21; no app da van ficam os botões grandes de um toque). Já em lista: porte e sexo do pet, espécie e porte-padrão da raça em Preços, forma de cobrança, tipo e divisão em Despesas, forma de pagamento do prestador, abrangência do feriado, onde a categoria aparece e "Como encaixar". Ficam em botão: abas, filtros, o dia no calendário do prestador, "principal" do contato e as ações (D-153).
- **Ninguém digita hora:** "No local", "Iniciado", "Finalizado", "Entregue" e o ponto gravam a hora no toque. Só o "Finalizado" é obrigatório.
- **Horário combinado e horário real ficam separados;** um nunca sobrescreve o outro.
- **Margem da van e resultado com rateio são números diferentes.**
- **Registrar o que o Carlos já decide;** sugestões automáticas só depois, com dados coletados.
- **Custo zero de infraestrutura.**
- **A equipe não vê tabela de preços, preço por serviço, comissões nem faturas de outros clientes,** e isso é garantido no banco, não só na tela. Ela vê só o valor a receber do cliente que está pagando na hora.
- **Toda alteração fica registrada:** quem fez, quando, valor antigo e novo.
- **Fase de testes (exceção ao "nunca apagar"):** enquanto `empresa.modo_teste` estiver ligado (começa ligado), o administrador exclui qualquer cadastro ou lançamento na tela **"Fase de testes"** (atalho no fim de Cadastros, só administrador, só nessa fase): escolhe o tipo e o registro em listas com busca, "Excluir" mostra quantos registros de cada tipo vão junto (tudo que depende dele, pelas chaves estrangeiras) e pede confirmação; tudo sai numa transação, inclusive de mês fechado e vale do caixa, e o histórico de alterações registra cada linha apagada. Fica de fora: empresa, acessos de login e o histórico; van com acesso de login não sai (trocar a van do acesso antes); a categoria fixa DAS não sai. "Apagar todos os lançamentos" (atendimentos, pedidos a encaixar, disponibilidade, escala, caixas e movimentos, ponto, faturas, ajustes, pagamentos, despesas e receitas, vales, semanas de pagamento, movimentos da reserva, fechamentos de mês e avisos; os cadastros ficam) pede digitar APAGAR. "Encerrar a fase de testes" pede digitar ENCERRAR, desliga para sempre (o banco recusa religar) e a tela some (Thábata 04/12, U15, D-128, D-129). **As fotos saem junto** (Thábata 05/12, U16): excluir um registro ou apagar os lançamentos tira do Storage as fotos das linhas apagadas (cupons do caixa, bucket `cupons`; autos de multa, bucket `multas`; toda coluna de foto nova entra na lista `priv.modo_teste_foto`, o teste 087 cobra); a prévia mostra "e N fotos"; as fotos saem depois da exclusão, em lotes de 100, e foto que não sair não desfaz a exclusão (a tela avisa "N fotos não saíram"). No Storage, só o administrador apaga, só na pasta da própria empresa e só com a fase de testes ligada (D-137). **Escolher o que manter** (Thábata 09/12): "Apagar todos os lançamentos" tem caixas "Manter (não apagar)", uma por tipo de lançamento (ex.: "Despesa ou receita", que inclui as contas a pagar); o tipo marcado fica, com as partes internas dele (ex.: divisão por van). Para manter só alguns registros de um tipo, marque o tipo e exclua os outros um por um. Se um registro mantido depender de outro lançamento que seria apagado, nada sai e a tela diz qual tipo marcar também.

## Dados da empresa

| Campo | Valor |
| --- | --- |
| Nome | Studio Pet Móvel |
| Razão social | Studio Pet Móvel LTDA |
| CNPJ (também chave Pix) | 19.780.608/0001-04 |
| E-mail | falecom@studiopetmovel.com |
| Site | studiopetmovel.com.br |
| WhatsApp Business | (11) 96511-2022 |
| Cidade no Pix | São Bernardo do Campo (no Pix: `SAO BERNARDO DO`, limite de 15 letras) |
| Identidade visual | amarelo #FDB934, cinza-escuro #2B2B2E, cinza-claro #BCBDBF; títulos em Barlow Condensed e texto em Source Sans 3 |

### E-mail da empresa dentro do app (Tata 14/12)

- O falecom (Locaweb) funciona dentro do app, só para administrador, sem custo: a Edge Function `email` fala com a Locaweb por SMTP (porta 465) e IMAP (porta 993). A senha fica só nos segredos do Supabase (`EMAIL_USUARIO`, `EMAIL_SENHA`), nunca no repositório nem no navegador. Opcionais: `EMAIL_HOST` (padrão `email-ssl.com.br`) e `EMAIL_NOME` (remetente; padrão é o nome da empresa).
- **Envio (etapa 1):** contato do cliente e prestador têm e-mail opcional. Em "Enviar cobranças" e "Enviar extrato da semana" (texto), quem tem e-mail ganha o botão "Enviar por e-mail" ao lado do WhatsApp; ele manda o mesmo texto do quadro e já marca como enviado/passa para o próximo. Cópia vai para a pasta Enviados. O WhatsApp continua sendo o principal: a fila segue exigindo WhatsApp (decisão D-193). O extrato em imagem (quem recebe por hora) ainda não vai por e-mail.
- Em Cadastros → Empresa, "Testar envio de e-mail pelo app" confere a senha.
- **Leitura (etapa 2):** menu **E-mail** no admin (`/admin/email`): últimas 30 da caixa de entrada ("Ver mais antigas" pagina), abrir (marca como lida, como no webmail), responder na mesma conversa (Re: + citação) e escrever um e-mail novo. Só texto: HTML vira texto (nada de HTML é mostrado no app) e os anexos aparecem só pelo nome, para abrir no webmail. Sem pastas, busca nem apagar.
- **Etapa 3 (Tata 14/12, "criar pasta, essas coisas normal"):** pastas da conta (Caixa de entrada, Enviados, Rascunhos, Spam, Lixeira e as do usuário), criar pasta (dentro da caixa de entrada), busca por texto na pasta, escolher várias e mover ("Mover para" também cria pasta nova), apagar (vai para a Lixeira; na Lixeira pede confirmação e apaga de vez), marcar como não lida, baixar anexos recebidos e anexar arquivos ao enviar (até 7 MB no total por e-mail). Pasta do usuário pode ser renomeada e apagada (com confirmação; as mensagens dela vão antes para a Lixeira; as do sistema não).
- **Padrão de e-mail (Tata 14/12, "faz tudo de padrão de e-mail"):** Para/Cc/Cco com vários endereços e sugestões ao digitar (e-mails de clientes e prestadores do app + quem já trocou e-mail com a conta nas últimas 300 da Caixa de entrada e de Enviados; a agenda de contatos do webmail da Locaweb não é acessível por IMAP/SMTP), responder a todos (os outros vão em Cc, menos a própria conta), encaminhar com os anexos, rascunhos (Salvar rascunho guarda em Rascunhos; abrir um rascunho continua a escrita; enviar tira o rascunho), assinatura (empresa.assinatura_email, 0177; entra no fim do texto novo, da resposta e do encaminhamento) e leitura do e-mail formatado (HTML) numa moldura isolada sem scripts, com imagens de fora bloqueadas até "Mostrar imagens". O envio continua em texto simples (sem editor de formatação).
- **Contatos de e-mail (Tata 14/12, "na contabilidade eu tenho vários e-mails"):** botão Contatos no menu E-mail: agenda própria (tabela contato_email, 0178, só admin) com nome, e-mail e grupo opcional (ex.: Contabilidade). Entram nas sugestões do Para; grupo com 2 ou mais e-mails vira a sugestão "<grupo> (todos)", que põe todos de uma vez. Na mensagem aberta, "Salvar nos contatos" cadastra o remetente.
- **Spam (Tata 15/12):** "É spam" move as escolhidas (ou a aberta) para a pasta Spam da conta; dentro do Spam vira "Não é spam" e volta para a Caixa de entrada. Sem pasta Spam na conta, o botão não aparece.
- **Funções do Outlook, pacote 1 (Tata 15/12):** número de não lidas em cada pasta (STATUS UNSEEN; menos Enviados e Lixeira) e no menu "E-mail" (Caixa de entrada; confere ao abrir, a cada 3 min com a aba visível e ao voltar para a aba); sinalizar/tirar sinal (\\Flagged, a mesma bandeirinha do webmail); filtro Todas / Não lidas / Sinalizadas; selecionar todas da página e marcar como lida/não lida em lote; imprimir a mensagem aberta (só a mensagem sai na impressão).
- **Respostas prontas (Tata 15/12):** textos que se repetem, com título (tabela resposta_pronta, só admin; título único). Botão "Respostas prontas" para cadastrar, editar e apagar; ao escrever, "Inserir resposta pronta" põe o texto onde está o cursor (sem cursor, antes da assinatura).
- **Escrever com formatação (Tata 15/12):** a mensagem tem barra de formatação: negrito, itálico, sublinhado, lista com marcadores, lista numerada, 5 cores e tirar formatação (editor do próprio navegador, sem biblioteca). O e-mail sai com texto e HTML juntos (multipart/alternative), então quem não lê HTML vê o texto; rascunho com formatação reabre formatado (só as marcas permitidas, sem scripts nem imagens). Fora por enquanto: imagens no corpo, tabelas, tamanho de fonte.
- Não inclui a API paga do WhatsApp.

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
  - **Condomínio de casas** (Thábata 13/12, U54): o condomínio tem um **tipo**, "Prédios" (padrão, todos os de hoje) ou "Casas" (ex.: Swiss Park, casa C 228), escolhido em lista no cadastro do condomínio. Os campos do cliente continuam os mesmos no banco (`torre`, `apto`); os rótulos seguem o tipo: **"Torre" e "Apto"** em condomínio de prédios, **"Quadra" e "Casa"** em condomínio de casas, aceitando letras e números (teclado normal). O app da van e o histórico usam os mesmos rótulos; onde só aparecem os valores ("Swiss Park L 622"), não muda. Em **condomínio de casas a van anda lá dentro**, então cada cliente é uma parada própria (como casa fora de condomínio): o "No local" é por cliente e a contagem de visitas também.
- **Complexo de condomínios** (Thábata 13/12, U52): campo opcional "Complexo" no cadastro do condomínio, para condomínios vizinhos do mesmo empreendimento (ex.: Domo Home, Domo Life e Domo Prime → Domo; Royale Merit, Royale Prestige e Royale Trésor → Royale; Casa, Home, Moov e Residencial Espaço Cerâmica → Espaço Cerâmica). Serve **só para agrupar nos relatórios**: cada condomínio continua separado no cadastro, no endereço do cliente, na parada e na rota. Lista suspensa com busca dos complexos já usados, digitando só nome novo. Condomínio sem complexo aparece sozinho nos relatórios.
- **Aviso de prédio sem condomínio** (Thábata 15/12, U65): quando **3 ou mais clientes ativos** de casa (sem condomínio e sem empresa) têm o **mesmo endereço** (rua e número, ou CEP e número), a tela **Clientes** mostra no topo um aviso por endereço: "5 clientes na Rua X, 100 · Bairro sem condomínio. Cadastrar como condomínio?", com os nomes. A comparação ignora maiúsculas, acentos, pontuação, "de/da/do" e abreviações (R./Rua, Av./Avenida, Dr./Doutor etc.); o número vale só pelos dígitos ("100-A" = "100"; número junto da rua também conta); sem número (s/n) não entra; CEP geral de cidade (terminado em 000) não junta ruas diferentes. **"Cadastrar condomínio"** abre a lista suspensa de condomínios: o Carlos escolhe um que já existe (se algum condomínio já tem esse endereço, ele vem escolhido) ou **só digita o nome** de um novo; o condomínio novo nasce com o endereço do primeiro cliente que tem CEP (tipo Prédios), e todos os clientes do aviso passam para ele, sem o endereço próprio (como no cadastro). Torre e apto ficam para completar na ficha. **"Ignorar"** guarda o endereço e o aviso não volta (tabela `predio_ignorado`). A conta é feita na tela, sobre os endereços que já existem (sem custo).
- **Bairros atendidos** (Thábata 09/12, U19): nem todo bairro é atendido. A lista nasce sozinha dos endereços dos clientes ativos (bairro e cidade do condomínio ou da casa, com os CEPs), em Cadastros → "Bairros atendidos", com busca. **Por enquanto não trava nada:** cliente em bairro sem nenhum outro cliente ativo só mostra o aviso "Bairro novo" no cadastro e salva normalmente (D-139). **Desde 13/12 (U53)** a lista junta três origens: clientes ativos, **condomínios cadastrados** (mesmo sem cliente) e **bairros cadastrados à mão** (botão "Cadastrar bairro", CEP opcional pelo ViaCEP; só o cadastrado à mão pode ser removido); cada linha mostra a origem ("2 clientes · 3 condomínios · cadastrado à mão"). O aviso "Bairro novo" considera as três origens (o próprio cliente e o condomínio dele não contam; D-185).
  - **Condomínios e cadastro manual** (Thábata 13/12, U53): a lista também inclui os bairros dos **condomínios cadastrados** (mesmo sem cliente ativo) e os bairros que o Carlos **cadastra à mão** (bairro e cidade; o CEP, opcional, preenche os dois pelo ViaCEP). Cada bairro mostra de onde vem: "N clientes", "N condomínios" e/ou "cadastrado à mão". Só o cadastrado à mão pode ser removido na tela (o que vem de cliente ou condomínio some quando o endereço sai). O aviso "Bairro novo" no cliente só aparece quando o bairro não está na lista por nenhuma das três origens. Bairro e cidade comparados sem acento, maiúsculas nem espaços extras (não duplica).
- **Tipo de endereço** (Thábata 09/12, U20): lista suspensa com Condomínio, Casa ou **Comercial** (pet que fica numa empresa). Comercial tem o endereço como o da casa (CEP, rua, número) e o **nome da empresa**, obrigatório, que aparece junto do endereço para o Carlos e para a van (D-140).
- **Outros endereços do cliente** (Thábata 14/12, U64): às vezes o pet é atendido em outro lugar (a creche onde fica durante o dia, a casa de outra pessoa). Na ficha, seção **"Outros endereços"**, o Carlos cadastra endereços extras com um **nome** ("Creche", "Casa da avó"), em condomínio (torre e apto) ou na rua (CEP pelo ViaCEP, rua, número, bairro, cidade), e um **recado para a equipe** daquele lugar (opcional). O endereço do cadastro continua sendo o **principal**. Ao agendar ou editar um dia (avulso na Agenda, "Editar este dia", encaixe "só uma vez" e mensal em Pendências), o campo **"Endereço"** vem no do cadastro e o Carlos pode escolher outro endereço do cliente ou **"Outro endereço, só neste dia"** (texto livre). A van vê o endereço escolhido (Waze e Maps vão para ele), o aviso "Hoje não é no endereço de sempre: Creche" e o recado do outro endereço no lugar do recado do cadastro (no endereço só deste dia, nenhum recado: o texto diz o que precisa). No card da Agenda aparece a etiqueta "📍 Creche". A parada segue o condomínio do endereço do dia. Mudar o endereço de um dia da agenda fixa marca o dia como alterado (a projeção não desfaz). "Remover" um endereço só o desativa: os dias que já usaram continuam mostrando onde foi. **Por enquanto a agenda fixa não tem endereço próprio** (cada dia é escolhido no "Editar este dia"); se algum cliente for sempre a outro endereço num dia da semana, dá para acrescentar depois (D-195). Quem paga não muda: continua pelo contato "paga" (ex.: a funcionária).
- **Cliente:** condomínio, endereço de casa ou comercial, torre e apto, restrições de horário ("a partir das 13h", "pronto até 11h"), recado para a equipe (portaria, interfone, vaga) e forma de cobrança (mensal ou no dia).
- **Contatos:** cada cliente tem um ou mais contatos, com WhatsApp no formato +55 DDD número, papéis e o campo **"quem é"** (dono, familiar, funcionária, portaria, outro):
  - **paga:** recebe a cobrança;
  - **agenda:** marca e remarca;
  - **leva e busca:** entrega e recebe o pet (pode ser o dono, um filho, a funcionária da casa etc.).
- Uma pessoa pode ter vários papéis, e um papel pode ter várias pessoas. Em cada papel (inclusive leva e busca), um contato é o **principal**. A van vê só o **nome e o "quem é"** dos contatos de leva e busca (o principal primeiro), **sem telefone**: as vans não têm WhatsApp e o contato com o cliente é sempre pelo Carlos.
- **Importação de contatos:** o Carlos exporta a agenda do celular (.vcf ou .csv do Google Contatos); um script casa os nomes com clientes e pets e preenche o WhatsApp. O que não casar com certeza vai para uma lista de conferência.
- **Pet:** nome, espécie, raça, sexo, porte (P, M, G), pelagem, nascimento e observações para a equipe. O porte vem da raça e pode ser mudado; ao trocar a raça, a tela sugere o porte novo. **Idoso** (Thábata 15/12, U66): caixa "Pet idoso" no cadastro, sem nada obrigatório; com a data de nascimento (opcional; se só souber o ano, 1º de janeiro), o app marca sozinho a partir de 8 anos. A equipe vê o aviso "Idoso" no pet do atendimento; doenças continuam nas observações.
- **Nota fiscal do cliente (Thábata 12/12 e 14/12, U60):** no cadastro, "Emitir NF: sim/não" (padrão não). Com sim, mostra o tomador: CPF ou CNPJ e o nome para a nota (vem o nome do cliente; para PJ, a razão social). **CPF/CNPJ é opcional** (Thábata 14/12: "não coloca como campo obrigatório"), mas, se preenchido, é validado pelos dígitos (o tipo, pessoa física ou jurídica, sai do número); cliente marcado sem CPF/CNPJ aparece com aviso "sem CPF" nas notas do mês. O cadastro (U60) não depende do contador; só as notas do mês (U35) esperam. O endereço é o do cadastro. Só administrador vê e edita; a equipe da van não lê: por isso os dados ficam numa tabela à parte (`cliente_nf`, uma linha por cliente; sem linha = não emite), e não em colunas do cliente, que a van lê (D-191, aprovada pela Thábata 14/12). Marcar "Não" guarda o CPF/CNPJ e o nome, que voltam ao marcar "Sim". Por enquanto serve só para o cálculo das notas do mês (Relatórios → Notas fiscais do mês); a emissão automática fica para a próxima fase (custo de integração; a empresa é do Simples e já tem certificado digital).
- **Ficha do cliente:** mostra os preços próprios do cliente e de cada pet, o histórico e o registro de quem alterou o quê.

## Agenda e recorrência

- **Ciclo:** 4 semanas (A, B, C, D) que continua de um mês para o outro. Referência: a semana de 30/11/2026 é D (a de 02/03/2026 foi A).
- **Posição-padrão de cada cliente fixo:** frequência, semanas do ciclo, dia da semana, van sugerida, posição na lista, serviços-padrão, janela de horário e restrição de horário.
- **Van sugerida:** a van da posição-padrão é só sugestão. Os atendimentos nascem nela, mas o Carlos troca a van na Agenda só para aquele dia, sem mexer na posição-padrão, e a projeção diária não desfaz a troca.
- **Frequências:** semanal; quinzenal (A+C ou B+D); mensal (regra fixa, como "2ª terça do mês").
- **Mensal sem dia fixo** (Thábata 14/12, U63): para quem faz cerca de um banho por mês sem dia nem van (os roxos da AGENDA.xlsx; o Carlos deixava na segunda e encaixava onde dava). **Não gera atendimento na agenda e não tem dia nem van de preferência.** Na ficha do cliente (Agenda fixa) o Carlos marca "+ Mensal sem dia fixo" com a data em que entra na lista, ou "Deixar de ser mensal". O cliente aparece em **"Pendências"** (seção "Mensais sem dia fixo") **no mês seguinte ao do último atendimento não cancelado**, desde o dia 1º, e pode ser encaixado em qualquer dia desse mês (sem a regra de "um mês exato", Thábata 14/12); sem nenhum atendimento, a partir da data de início. Se o mês acabar sem banho, continua na lista marcado **"Atrasado"**. "Encaixar" vira um atendimento comum (só uma vez, origem encaixe) e tira o cliente da lista até o mês seguinte ao do encaixe; se o encaixe for cancelado, ele volta. **"Pular este mês"**: sai da lista e volta no mês seguinte. Cliente inativo não aparece (D-194).
- **Regiões:** as vans não têm região fixa. O padrão (ex.: terça e sábado em Santo André) fica nas posições-padrão. Com os CEPs, uma sugestão de encaixe por proximidade fica para o futuro.
- **Agenda projetada:** o sistema mantém as próximas 8 semanas geradas a partir das posições-padrão. O Carlos agenda direto nas datas.
- **Alterações:** valem só para aquela data ("Editar este dia", na Agenda) ou de vez. O botão **"Mudar o dia"** (na agenda fixa da ficha; chamava "Mudar para sempre" até 14/12, renomeado pela Thábata) muda a posição-padrão a partir de uma data e refaz os dias projetados que ninguém alterou.
- **Trocar quinzena:** botão na ficha que muda A+C ⇄ B+D a partir de uma data, sem perder o histórico.
- **Viagem do cliente** (Thábata 14/12, U62): na ficha do cliente, seção "Viagens", o Carlos anota a viagem com **ida e volta** (sem atendimento da ida até a véspera da volta; **no dia da volta já tem banho**, Thábata 14/12, D-192) e uma observação opcional. Os atendimentos agendados do cliente no período são cancelados com o motivo "Viagem do cliente" (a vaga fica livre no planejamento e o cancelamento aparece no app da van) e a agenda fixa não cria dias nesse período, mesmo além das 8 semanas. Viagens do mesmo cliente não se sobrepõem. "Remover viagem" devolve os dias: os da agenda fixa são criados de novo como a posição de hoje; avulsos e encaixes voltam a agendado. A previsão do mês seguinte ainda não desconta a viagem.
- **A agenda é por ordem, não por horário:** uma lista ordenada por van e por dia.
- **Janela de horário:** sempre uma janela (ex.: "entre 9h e 10h"), dentro de 8h–17h, em horas cheias ou meias horas. Capacidade de referência: cerca de 10 banhos por van por dia.
- **Situações do atendimento:** agendado, em andamento, finalizado e cancelado. Só o Carlos reagenda ou cancela, e a mudança aparece na hora no app da van. Cancelado não entra na fatura nem trava o fechamento.
- **Feriados:** lista de feriados nacionais, estaduais (SP) e das três cidades; o sistema avisa na Agenda. O Carlos decide quantas vans trabalham; a agenda não muda sozinha.
- **"Pendências"** (chamava "A encaixar" até 14/12, renomeada pela Thábata): lista de pedidos sem data, do mais antigo para o mais novo. **Só o Carlos anota e encaixa**; o pedido exige cliente cadastrado. A van usa o recado para o Carlos ao finalizar. Ao encaixar, o pedido vira atendimento, ou recorrência se for fixo. Embaixo dos pedidos, a seção "Mensais sem dia fixo" (ver Agenda e recorrência).
- **Migração da AGENDA.xlsx:** entram os clientes semanais (verde) e quinzenais (azul), com dia, van (que entra como van sugerida) e posição. Cores e comentários são ignorados. Número entre parênteses = quantidade de pets; "SC" = São Caetano do Sul; "NP" = Nova Petrópolis (bairro). **Roxos = mensais sem dia fixo** (Thábata 14/12): entram como mensal sem dia fixo, sem posição; a data anotada junto do nome é o último banho (ex.: "D 163 18/11"); a vez é o mês seguinte, empurrada mês a mês até o primeiro mês do sistema (janeiro/2027). Mesmas regras dos fixos: só quem tem nome de pessoa e telefone, nome só da pessoa e condomínio com o nome do cadastro.

## Agenda do dia e escala

- **Agenda do dia** (tela chamada "Planejamento" até 14/12, renomeada pela Thábata; não confundir com a **agenda fixa** do cliente, que fica na ficha): as 3 vans lado a lado. O Carlos arrasta clientes para mudar a ordem ou trocar de van, e as mudanças aparecem na hora no app da van.
- **Visão da semana** (Thábata 13/12, U58): na Agenda, um botão "Semana" abre uma grade de segunda a sábado da semana do dia escolhido, com uma linha por van ativa e, em cada dia, o número de clientes e de pets (atendimentos não cancelados) e o total do dia. Feriado e dia da empresa sem expediente aparecem marcados. Setas para semana anterior e seguinte. Tocar num dia abre o Planejamento daquele dia. Só leitura: mover e editar continuam no dia.
- **Escala do dia por van:** motorista + **um profissional** (a banhista ou o tosador; na tela, o lugar se chama "Profissional", Thábata 04/12). É a base das diárias e das comissões automáticas.
- **Confirmação da escala:** ao abrir o dia, a van confirma quem está nela com um toque. Se for diferente, o Carlos é avisado e ajusta.
- **Atendimento avulso:** pode ser incluído na Agenda.
- **Acompanhamento ao vivo:** na Agenda, cada atendimento mostra o andamento (a caminho, no local, iniciado, finalizado, entregue). O card fica vermelho e piscando quando a equipe toca "Avisar o Carlos" ou quando uma espera passa do tempo definido pelo Carlos (padrão: 10 minutos): "No local" sem "Iniciado" (cliente não trouxe o pet) ou "Finalizado" sem "Entregue" (cliente não veio buscar). O alerta some quando a van toca qualquer botão do próximo atendimento.
- **Licenciamento e multas das vans** (U10, D-130/D-131): cada van tem o vencimento do licenciamento; as multas (data e hora da infração, local, descrição ou auto, valor, vencimento, pago em, observação, foto opcional do auto) ficam em Cadastros → Vans → "Multas", com "Marcar como paga". Avisos no sino, um por marco, sem duplicar: licenciamento 30 e 7 dias antes; multa não paga 7 dias antes e no dia do vencimento (marco atrasado não gera os anteriores; paga sai do sino). Só o administrador vê multas; a van não.
- **Lembretes de amanhã:** abre o WhatsApp do contato principal de agenda de cada cliente, um por vez, com o texto pronto. Envio manual.

> Boa tarde, {nome}! Amanhã, {dia} ({data}), o Studio Pet Móvel vai até você para o {serviço} {do/da} {pet(s)}, entre {início} e {fim}. Se precisar remarcar, é só responder aqui.
> Grato
> STUDIO PET MÓVEL - Carlos

## App da van

- **Lista do dia em ordem.** Para cada atendimento: endereço que abre no Waze ou Maps; janela e restrição; recado do endereço; nome de quem leva e busca o pet (sem telefone); observações de cada pet; serviços a fazer.
- **Toques do atendimento:** um botão só, sempre no mesmo lugar, que muda de nome: "No local" → "Iniciado" → "Finalizado" → "Entregue". Cada toque grava a hora. "Finalizado" (serviço feito) é obrigatório; os outros são opcionais: a equipe pode pular, sem aviso e sem correção do Carlos.
- **Avisar o Carlos:** botão separado, que aparece nas duas esperas: depois do "No local" (cliente não trouxe o pet) e depois do "Finalizado" (cliente não veio buscar). Acende o alerta no painel do Carlos com o motivo; a equipe continua podendo ligar para ele.
- **"Pode mandar descer" (Thábata 13/12, U48):** no card de hoje antes do "No local", a qualquer momento (ainda finalizando o cliente anterior ou em deslocamento), a equipe avisa o Carlos para ele chamar o cliente ("melhor o cliente esperar do que a van"). Botão próprio, separado do "Avisar o Carlos" (que é das esperas). Acende um alerta próprio na Agenda ("Pode mandar descer" com a hora) e cai no sino do Carlos. Sem WhatsApp por enquanto (WhatsApp direto ao cliente: fase 2). Aparece para todos os clientes; a ficha tem "Demora para descer", que destaca o botão.
- **Pedidos da equipe (Thábata 13/12, U47):** duas abas na van, **Reposição** (produtos e materiais do banho e tosa) e **Reparos** (o que quebrou ou falta na van), em texto livre, com quem pediu (escala do dia). Na van, a lista mostra **só os pedidos escritos hoje** (no dia seguinte começa vazia), sem "Também precisa"; a equipe edita ou apaga enquanto não resolvido. O histórico fica só na visão do Carlos (Thábata 14/12, D-175). O Carlos dá "OK, resolvido" na tela Pedidos da equipe e tem relatório por período (Excel). Pedido novo cai no sino. Funciona sem sinal.
- **Rotina (Thábata 13/12, U14):** tarefas recorrentes da van cadastradas pelo Carlos (dias da semana ou a cada N dias), ex.: tirar o lixo seg/qua/sex, pretinho no pneu a cada 15 dias. Na aba Rotina, "Fiz"/"Não fiz" + comentário; atrasada continua aparecendo; "Não fiz" e sem resposta caem no sino.
- **Pedir zona azul:** botão em cada atendimento (perto do endereço; some depois do Finalizado e no cancelado). Um toque manda ao sino do Carlos "Van 1 pede zona azul · Cliente · endereço · 10:32" (hora do toque); vai pela fila, funciona sem sinal e mostra "pedido a enviar" e depois "pedido enviado às 10:32". Só para atendimento de hoje da própria van; o mesmo atendimento não gera outro pedido por 30 minutos (o banco responde "repetido" sem aviso novo). Sem telefone nem valor. O Carlos marca como visto quando ativar (Thábata 04/12, U13, D-136).
- **Finalizar é obrigatório:** o toque "Finalizado" fecha o atendimento, manda para a cobrança e grava a hora.
- **Parada:** atendimentos seguidos na lista, da mesma van e dia, com o mesmo condomínio cadastrado, formam uma parada. "No local" é tocado uma vez e vale para todos; "Iniciado", "Finalizado" e "Entregue" são por cliente. Se a van sair e voltar ao condomínio mais tarde, é outra parada. Casas sem condomínio e clientes de condomínio do tipo "Casas" não são agrupados (Thábata 13/12, U54).
- **Ao finalizar:** a equipe confirma os serviços feitos; pode adicionar um serviço feito a mais (entra na fatura); marca G quando o cão for muito grande (na tela, só a caixa "G" ao lado do nome do pet, Thábata 14/12); pode deixar um recado para o Carlos e marcá-lo como problema com o botão "Problema" (um toque), que só libera depois de escrever o que aconteceu. O Problema aparece destacado no card do Planejamento e cai no sino do Carlos, um aviso por atendimento (Thábata 04/12). A exigência é da tela: o banco aceita um "problema" sem recado que já estava guardado no celular, para não travar a finalização (Thábata 04/12, D-092, D-126).
- **Anotação do pet pela equipe (Thábata 13/12, U49):** na finalização (ou depois, no card finalizado do dia), a equipe anota algo fixo do pet ("Anotar para as próximas vezes"); com Problema marcado, o campo abre vazio e o recado vem como sugestão (botão "Usar o recado"; D-178). Só em pet de atendimento de hoje da própria van, pela fila offline (funciona sem sinal). A nova anotação substitui a anterior (o histórico fica na auditoria). A anotação aparece em todas as próximas visitas ("Equipe: …"), separada das observações do Carlos, e cai no sino ("Van 1 anotou no pet Rex (Ana): …"); o Carlos edita, apaga ou copia para as observações na ficha do pet.
- **Atendimento finalizado** sempre gera cobrança e entra na fatura do mês do cliente.
- **Avulso que paga no dia:** ao finalizar, a van vê o total a cobrar, sem o preço de cada serviço, e registra no caixa o que recebeu.
- **Sem sinal:** a lista do dia fica guardada no celular. As ações ficam guardadas com a hora do celular e são enviadas quando a conexão volta.
- **Van e Carlos ao mesmo tempo:** a van registra só o que aconteceu; o Carlos mexe só no plano. O que a van registrou nunca é descartado. Se os dois se cruzarem, o registro é aplicado e o Carlos recebe um aviso para conferir. Uma ação antiga da van não desfaz uma correção mais nova do Carlos.
- **Esqueceu de finalizar:** o Carlos finaliza depois, com registro. Horas que faltam não são corrigidas.

## Preços

- **Preço por pet.** A fatura soma os pets do cliente.
- **Tabela:** serviço × espécie × porte (P, M, G). Serviços: banho (já inclui a tosa higiênica), tosa da raça, hidratação, trimming, stripping, desembolo e corte de unhas (Thábata 11/12; sem comissão ligada, D-161). A tosa da raça é um serviço separado, cobrado somado ao banho; a tosa higiênica já está incluída no banho (Thábata 11/12).
- **Novos serviços:** o Carlos cria serviços na tela de preços, com preço por espécie e porte e, se quiser, uma comissão ligada. Serviço que não é mais usado é desativado, sem perder o histórico.
- **Raças:** cada raça tem espécie e porte-padrão. Uma raça pode ter preço exclusivo para um serviço. Lista com os nomes oficiais (CBKC/FCI para cães, FIFe/TICA para gatos) e o nome popular entre parênteses; raças com tamanhos oficiais diferentes têm uma linha por tamanho (Poodle Toy/Anão/Médio/Gigante, Spitz Alemão Anão a Lobo, Schnauzer Miniatura/Standard/Gigante, Dachshund, Bull Terrier, Collie); lista em `docs/racas.md` (Thábata 15/12, U66).
- **Preço próprio do cliente:** por serviço, para todos os pets dele ou para um pet específico. Sem vigência: mudar vale para o que ainda não foi finalizado.
- **Ordem do preço:** preço do pet → preço do cliente → preço exclusivo da raça → tabela por espécie e porte.
- **Antes de finalizar:** Agenda, ficha e fechamento mostram o valor previsto pelo preço vigente na data.
- **Valor gravado:** ao finalizar, o valor fica gravado no atendimento. Reajuste depois não muda o passado.
- **Reajuste:** cria uma tabela nova com data de início (percentual para todos ou valor por serviço), aplicada à tabela e aos preços de raça; preços próprios não mudam sozinhos, e o sistema lista quais ficam de fora.
  - **Reajuste dos preços próprios** (Thábata 13/12, U57): na mesma seção Reajuste, uma opção separada só para os preços próprios dos clientes: percentual e data de início, com a lista dos clientes com preço próprio (todos marcados; o Carlos desmarca quem não reajusta). Antes de confirmar, mostra cada preço de hoje → novo. Atendimentos a partir da data usam o valor novo; os de antes continuam com o atual (os já finalizados nunca mudam). O reajuste da tabela continua sem mexer nos preços próprios. Arredondamento igual ao do reajuste da tabela. **Várias datas por preço** (Thábata 13/12, D-187 → U59): cada preço próprio guarda o histórico de valores com data de início (tabela de vigências), sem recusar um reajuste novo por já haver outro marcado ou atendimento aberto; cada atendimento usa o valor vigente na data dele, e o valor cobrado continua gravado no atendimento ao finalizar. O reajuste parte do valor que vale no dia anterior à data dele (mesma data: substitui). Na ficha do cliente aparecem o valor de hoje e as próximas datas; ao mudar um preço com data futura marcada, pergunta se muda o de hoje ou o de qual data; dá para apagar uma data futura (D-188).
- **Ajuste pontual:** o Carlos pode ajustar o valor de um atendimento, com registro; o atendimento fica marcado como "ajustado".

## Cobrança e fatura

- **Período da fatura: mês do calendário** (dia 1 ao último dia), pelos atendimentos finalizados no mês. O Carlos cobra a partir do dia 1 do mês seguinte.
- **Plano:** a maioria paga ao Carlos (Pix com comprovante). Poucos pagam em dinheiro na van; a equipe pode registrar, ou o Carlos dá baixa depois.
- **Quem paga no dia** fica com a fatura zerada.
- **Ajuste à mão na fatura:** o Carlos lança um acréscimo ou desconto na fatura, com motivo (ex.: o saldo de quem ficou devendo dezembro, na fatura de janeiro). Entra no total, no em aberto, no saldo do mês seguinte e no texto da cobrança, e o motivo aparece para o cliente (na cobrança e na página da fatura). Ajuste errado não se apaga: lança-se outro com o valor contrário. Não é faturamento do mês (fechamento, resultado por van e relatórios só com os serviços; em "maiores faturas" a fatura aparece com o ajuste). Desconto maior que os serviços deixa a fatura em R$ 0. Mês fechado não aceita ajuste (Thábata 04/12, D-115.4, D-125). **Saldo de meses anteriores** (ficha do cliente): o que ficou em aberto ou de crédito de antes do sistema, de qualquer mês ou ano, é lançado uma linha por mês ou por ano ("Saldo de dezembro de 2026", "Saldo de 2025") na fatura do mês atual, mesmo sem atendimento no mês; o cliente vê o resumo linha por linha na cobrança (Thábata 04/12, U09).
- **Fechamento do mês:** total a cobrar, faturas por situação e pendências. Um atendimento agendado ou em andamento bloqueia a fatura daquele cliente até ser conferido. A tela abre no mês anterior; em mês aberto gera e atualiza as faturas ao abrir. Cartões: a cobrar (o que está em aberto das faturas do mês, com o saldo antigo), enviadas e prontas, pagas e o saldo do mês anterior que ainda está em aberto. "Quem paga" é o contato pagador principal (sem ele: "paga no dia" ou "sem pagador"). "Fechar o mês" fica desligado com a lista do porquê (Thábata 04/12, D-065).
- **Situações da fatura:** pronta, enviada, paga parcial, paga a conferir, paga.
- **Pagamentos:** cada fatura pode ter vários. Pagamento parcial deixa saldo, que passa para a fatura do mês seguinte e aparece na mensagem e na página.
- **Envio:** "Enviar cobranças" lista **só faturas com saldo em aberto** e abre o WhatsApp do contato pagador principal, um por vez, com o texto pronto. O Carlos toca em "Enviei · próxima". "Pular esta" só passa para a próxima nesta rodada (ao abrir de novo, a fatura volta). Fatura sem pagador principal com WhatsApp vai para "Pendências" (Thábata 04/12, D-071).
- **Texto da cobrança, casos especiais:** o valor da linha é a soma dos serviços feitos daquele pet naquele dia (se um deles não tem preço, a linha inteira sai "a confirmar"); "tosa higiênica" vira "higiênica" depois de "com" ("banho com higiênica"); dois atendimentos do mesmo pet no mesmo dia saem em duas linhas (Thábata 04/12, D-105).

> Olá, {primeiro nome}!
> *Fechamento de {Mês}*
>
> - {dd/mm} - {pet} ({serviço} com {outros serviços}) - R$ {valor} (sem preço: "a confirmar")
>
> Saldo de {mês anterior}: R$ {saldo} (ou "Crédito de {mês anterior}", quando houver)
>
> Total: R$ {total}
>
> PIX - CNPJ: 19780608000104
> Detalhes e Pix copia e cola: {link da fatura}
>
> Por gentileza, caso seja transferência via PIX, enviar comprovante.
>
> Grato,
> *Studio Pet Móvel*

- **Página da fatura** (link sem login): atendimentos por data, pet e serviço com valores, saldo anterior, total, Pix copia e cola com o valor, botão para enviar o comprovante pelo WhatsApp e os dados da empresa.
- **Segurança do link:** código aleatório longo; a página mostra só primeiro nome, pets, serviços, valores e Pix, sem endereço nem telefone, e não aparece em buscadores.
- **Pix copia e cola:** BR Code estático (chave, valor, identificador), sem integração com banco.
- **Baixa:** o administrador marca como paga quando chega o comprovante; a van pode registrar no caixa que recebeu a fatura de um cliente (vê o valor em aberto e digita o recebido). Fica "a conferir" até o administrador confirmar; valor menor vira paga parcial. Na fatura do cliente, "Dar baixa" já vem com o valor em aberto (o Carlos troca se recebeu menos) e a data de hoje, e só aparece na fatura mais recente com saldo; estorno exige motivo. Em "Caixas do dia", o bloco "A conferir" no topo lista todos os recebimentos da van ainda não conferidos, de qualquer dia (Thábata 04/12, D-066).
- **Valor diferente do esperado:** o banco compara o digitado com o esperado (avulso: soma dos serviços finalizados no dia; fatura: saldo em aberto). Se não bater, a van vê "Valor diferente: esperado R$ X, recebido R$ Y. O Carlos foi avisado", e o Carlos recebe o aviso.
- **Fatura já enviada:** se o Carlos alterar um atendimento dela, o sistema avisa para reenviar.
- **Mês fechado:** depois do fechamento, alterações em atendimentos, valores, despesas e reservas exigem reabrir o mês, só pelo administrador, com motivo e registro. Pagamentos continuam livres.

## Caixa da van

- **Só dinheiro.** Cartão fica com o Carlos.
- **Saldo:** o caixa do dia começa com o que sobrou no caixa anterior da mesma van (sem caixa anterior, R$ 0); a van não digita o saldo inicial. Mostra também o saldo do dia: começo + recebimentos + suprimento − gastos − vales. Na tela, o começo do dia aparece como "sobrou do dia anterior" + "suprimento" (Thábata 09/12, U17).
- **"Gastei":** valor, categoria (lista editável pelo Carlos; iniciais: água, gasolina, material de construção, material de limpeza, GLP, diversos, almoço Carlos) e foto do cupom. A foto é opcional, mas o botão é grande e, sem foto, o app pergunta "Guardar assim mesmo?" (U45). Gasto sem foto dos últimos 7 dias ganha "Anexar cupom": a equipe só anexa a foto, sem mudar valor nem categoria (Thábata 13/12, U46).
- **"Recebi":** pagamento de avulso ou de fatura, com cliente e valor.
- **"Suprimento"** (antes "Carlos deixou"; nome trocado pela Thábata em 09/12, U17): dinheiro que a empresa coloca no caixa da van (troco, emergência). **Só o Carlos lança**, em Caixas do dia (Thábata 13/12, U44: saiu da tela da van; antes a van lançava até R$ 500 no dia). A van vê o suprimento no saldo e na lista. Soma no saldo do caixa como entrada e aparece na lista de movimentos; não é faturamento nem recebimento de cliente: fica fora do resultado, das faturas e do fluxo de caixa (é dinheiro da própria empresa mudando de lugar). O Carlos lança sem teto (Thábata 04/12, U12; o teto da van, D-134/D-135, deixou de valer em 13/12).
- **Vales:** registrados no caixa e descontados no sábado. Pela van: só no dia, só para quem está na escala daquela van e até R$ 100 por pessoa no dia (somados). O Carlos lança sem limite.
- **"Conferi o caixa" (equipe, no fim do dia; Thábata 09/12, U17, U18, D-138):** a equipe fecha o caixa e o Carlos só revisa o que não bateu. A van vê o saldo calculado e confirma que o dinheiro bate: **bateu, o caixa fecha na hora** (saldo calculado passa para o dia seguinte; reposição da emergência vira suprimento no dia seguinte). Se não bater, o app pede primeiro para conferir se falta lançar algum gasto, vale, recebimento ou suprimento (quase sempre é isso); só com tudo lançado a equipe digita quanto contou, o caixa **fica aberto** e a diferença vai para o sino do Carlos. Pode conferir de novo (vale a última). Conferência com o caixa já fechado só fica guardada.
- **"Fechar o caixa do dia" (Carlos):** só para o que a equipe não fechou: diferença ou equipe que esqueceu de conferir (nada trava). "Conferir e fechar" mostra o saldo calculado e fecha, sem pedir o dinheiro contado; com diferença da equipe, já vem marcado "fechar com o que a equipe contou" (desmarcado: o calculado). Reposição e observação são opcionais. Fica como saldo do fechamento (o que passa para o dia seguinte) o escolhido; negativo fica R$ 0 (Thábata 04/12, D-044, D-127; 09/12, U18). Em Caixas do dia, cada van mostra "Equipe conferiu às HH:MM: bateu", a diferença (em vermelho) ou "Equipe ainda não conferiu o caixa".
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

- **Disponibilidade:** calendário por prestador ("vem" ou "não vem", com comentário). A Agenda avisa se alguém marcado "não vem" estiver na escala.
- **Mudança de valor:** a diária nova vale a partir de uma data; semanas já pagas não mudam.
- **Diárias:** saem da escala do dia, confirmada pela van. Se a van não confirmar, vale a escala do Carlos.
- **Ponto de quem recebe por hora (José Bispo):** o ponto é do prestador e da data. A aba **Ponto** só aparece no celular da van em que alguém que recebe por hora está na escala do dia; fora da escala, a aba some (o Carlos põe a pessoa na escala e a aba aparece). Sem sinal e sem a escala de hoje guardada no celular, a aba aparece, para não impedir a marcação (Thábata 04/12). Na aba, ainda dá para escolher outro nome, e o Carlos é avisado. Quatro toques: entrada, saí para o almoço, voltei, saída. Esqueceu o almoço: desconta 1 hora. Esqueceu a saída: dia pendente para o Carlos. O Carlos pode corrigir qualquer marcação, com registro. **Valor das horas pela semana**, como a planilha: horas da semana × valor da hora, arredondado uma vez (ex.: 44h00 × R$ 19,38 = R$ 852,72; Thábata 04/12, D-119).
- **Semana de pagamento:** de segunda a sábado, paga no sábado. Trabalho num domingo conta na semana seguinte. "Semana em andamento" se atualiza sozinha: diárias + horas + comissões + extra − vales, com detalhe dia a dia; na semana do último sábado do mês entra também o G do mês (ver Comissões).
- **Extra:** campo livre por pessoa na semana, com valor e motivo.
- **Tela "Pagamento semanal"** (em Prestadores): abre na semana em andamento e volta para semanas anteriores, nunca para a futura; a semana em andamento se atualiza sozinha. Cada pessoa mostra o total, as partes, as correções de semanas pagas e as marcas "van avisou diferença", "ponto pendente", "sem valor cadastrado" e "trabalhando hoje". O "Pago" fica apagado, com o motivo escrito, quando seria recusado; "Marcar todos como pagos" pede confirmação e depois mostra quem ficou de fora e por quê; "Desmarcar" pede motivo (Thábata 04/12, D-075).
- **Comissões e vales na tela da semana:** as comissões pendentes ficam num quadro no alto, com "Quem recebe" (só banho e tosa, ativos) e o valor já preenchido. Em cada pessoa, o Carlos muda a comissão (outra pessoa ou outro valor; 0 = sem comissão) e lança ou apaga vales da semana (dia desta semana até hoje; apagar pede motivo e o vale deixa de descontar). Mudança numa semana já paga vira ajuste na semana aberta (Thábata 04/12, D-076).
- **Pago:** um tique por pessoa grava data, hora e quem pagou; também "Marcar todos como pagos". Semana paga fica congelada: correção posterior entra como ajuste na semana em aberto. Semana com total negativo (vales maiores que o ganho) é paga com R$ 0 e o negativo entra como desconto na semana seguinte da pessoa, com aviso ao Carlos; a dívida não tem prazo: continua até ser descontada, mesmo depois de 6 meses (Thábata 04/12, D-093).
- **Extrato:** "Enviar extrato da semana a cada um" abre o WhatsApp de cada prestador com o resumo. Casos: diárias de valores diferentes na semana saem numa linha só ("Diárias: 30/11, 01/12 = R$ 290,00"); dois vales no mesmo dia saem somados numa linha; ajuste manual, saldo negativo trazido e acerto de semana paga têm linha própria; o total não leva "(pago)" (Thábata 04/12, D-104).
- **Extrato do José Bispo (por hora):** em vez de texto, a fila mostra uma imagem, com "Compartilhar imagem" (no celular), "Baixar imagem" e "Abrir conversa no WhatsApp" (o WhatsApp não aceita imagem direto pelo link). Período "Semana de 02/11 a 07/11/2026", de segunda a sábado (domingo só se ele trabalhou); comissões em uma coluna por tipo feito na semana; G do mês, acertos, ajuste e extra em uma linha cada antes dos vales; dia de ponto pendente aparece em vermelho e fica fora até a correção; "A receber" é o total do banco (Thábata 04/12, D-120).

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
- **Quem recebe:** como cada van tem uma só pessoa de banho e tosa, a comissão vai para ela, se tiver aquela comissão liberada. Se por exceção houver duas pessoas com a mesma comissão liberada, fica pendente para o Carlos decidir na tela da semana. A liberação de G e de hidratação é por pessoa e o Carlos decide (nem toda banhista tem G; no começo: G para Angélica, Larissa e Tamires, hidratação só para o tosador). Se a pessoa da escala fizer uma comissão que não tem liberada, fica sem comissão e o Carlos recebe um aviso (Thábata 04/12, D-115.2).
- **G:** a equipe só marca ao finalizar que o cão era muito grande; não tem relação com o porte G da tabela de preços.
- **G pago uma vez por mês:** o G não entra na semana em que foi feito. Acumula pelo "mês do G" (o mês do sábado da semana do atendimento: semana de 29/11 a 05/12 → dezembro; 27/12 a 02/01 → janeiro) e é pago na semana do **último sábado** desse mês, numa linha própria "G de {mês}: N × R$ X". As outras comissões continuam semanais. No regime de caixa, o G entra no mês em que é pago. Correção de G depois do pago vira acerto na semana em aberto, como as outras correções.
- **Tosa higiênica:** não gera comissão (faz parte do banho).
- **Motorista** não tem comissão.

## Financeiro

- **Mês financeiro = mês do calendário.**
- **O que entra em cada mês:**
  - faturamento dos atendimentos finalizados no mês;
  - despesas lançadas com aquele mês de referência;
  - **prestadores pelo regime de caixa:** a semana paga entra no mês do sábado da semana; semana não paga fica fora. Ex.: a semana de 28/12/2026 a 02/01/2027 é paga em 02/01 e entra em janeiro. Meses com 5 sábados de pagamento têm mais gasto com prestadores (efeito aceito). **Prestadores = valor total da semana da pessoa** (ganho bruto: diárias ou horas + comissões + G + extra, mais a parte de ganho das correções de semanas já pagas), repartido pela van onde o trabalho aconteceu; **os vales não entram** (são adiantamento e já estão dentro do valor da semana); vale apagado ou atrasado não mexe no resultado (Thábata 04/12, D-099/D-100).
- **Despesas e receitas avulsas:** lançadas pelo Carlos em "Despesas do mês" (receita avulsa, como Petlove ou venda de produto, usa o mesmo lançamento). Em cada lançamento: dividir pelas vans ativas igualmente, uma van, duas vans igualmente, ou valor específico por van. A receita avulsa entra no resultado da van (ou vans) escolhida.
- **Tela "Despesas do mês":** no menu depois de Fechamento, abre no mês de hoje; o mesmo formulário lança despesa ou receita avulsa. Na categoria DAS não há divisão nem parcelas. Apagar pede motivo; mês fechado é só leitura, com aviso para reabrir no Fechamento (Thábata 04/12, D-101).
- **Despesas do caixa da van:** entram sozinhas como despesa daquela van.
- **DAS:** entra no mês em que foi pago, rateado pela proporção do faturamento de cada van no mês anterior. O faturamento de referência digitado pelo Carlos só vale quando o mês anterior não tem faturamento no sistema.
- **Parcelas de cartão:** aparecem mês a mês ("2/4"); os centavos ficam na primeira; dá para apagar "esta e as seguintes".
- **Margem da van:** faturamento − despesas da van − prestadores.
- **Resultado da van:** margem − rateio das despesas divididas − DAS − reservas de férias.
- **Reserva de férias:** por prestador, opcional: saldo já guardado, valor mensal e divisão entre as vans em percentuais. O valor mensal é guardado sozinho todo mês e conta no resultado quando é guardado, não quando é usado; o saldo de antes entra só como saldo inicial. A tela mostra o total guardado, as saídas e o botão para usar. Tela própria "Reservas de férias" (botão no topo de Prestadores): um cartão por pessoa, "Usar a reserva" recusa valor acima do saldo, a divisão entre vans soma 100% e só mostra vans ativas; não há "apagar reserva" (desmarcar "ativa" pausa) (Thábata 04/12, D-102).
- **Fluxo de caixa do mês** (separado do resultado da van): recebido no mês (pagamentos pela data do recebimento) + receitas avulsas − despesas pagas no mês (pela data do pagamento; conta a pagar ainda não paga fica fora) − gastos do caixa das vans − prestadores pagos − vales − retirada do sócio (Thábata 09/12, U23).

### Contas a pagar, cartão e notas fiscais (Thábata 09/12)

- **Despesa com vencimento:** toda despesa de "Despesas do mês" ganha vencimento (opcional), "paga em", forma de pagamento (Pix, boleto, cartão, débito, dinheiro), fornecedor (opcional, lista suspensa) e número da NF (opcional). Sem vencimento, vale o de hoje: paga na data do lançamento. O mês de referência continua sendo o mês em que a despesa conta no resultado (ex.: produtos consumidos em novembro e pagos em dezembro contam em novembro). Marcar como paga é livre mesmo em mês fechado, como os pagamentos de clientes (U23).
- **Fornecedores:** cadastro simples (nome, CNPJ, categoria padrão, ativo). Ao escolher o fornecedor, a categoria vem preenchida (U23). **Nome pelo CNPJ (Thábata 12/12, U39):** ao digitar um CNPJ válido (cadastro do fornecedor e fornecedor novo da fatura do cartão, inclusive nas partes de compra dividida), o app consulta a BrasilAPI (pública, grátis, direto do navegador) e sugere o nome fantasia (ou a razão social). No cadastro, preenche o Nome se estiver vazio; na fatura, mostra "Nome pelo CNPJ: … [Usar este nome]". A pessoa pode trocar. Sem internet ou CNPJ não achado, segue sem sugestão. CPF nunca é consultado (D-171).
- **Contas fixas:** cadastro de contas que se repetem (descrição, fornecedor, categoria, valor previsto ou "valor varia", dia do vencimento, divisão pelas vans, ativa). No dia 1 de cada mês o sistema cria a conta do mês "a pagar", com o mês de referência do vencimento; conta de valor variável entra com o valor previsto e o Carlos corrige ao pagar. Desativar não apaga as já criadas (U23). Campo opcional "Começa em" (mês/ano): nenhuma conta antes desse mês; sem ele, cadastrar no meio do mês cria a conta deste mês se o vencimento ainda não passou (Thábata, 13/12; U55).
- **Aviso no sino:** conta não paga gera aviso 3 dias antes e no dia do vencimento ("Pagar: {descrição} · R$ {valor} · vence {dd/mm}"), um por marco, sem duplicar; paga sai do sino (U23).
- **Tela "Contas a pagar"** (Gestão, só administrador): vencidas (em vermelho), desta semana e próximas, com total a pagar no mês; "Marcar como paga" pede data, forma e NF (U23).
- **Fatura do cartão (importar):** o Carlos escolhe o mês da fatura e o vencimento e sobe o .xlsx no formato já usado (Data, Descrição, Valor, C/D). O sistema mostra uma tela de conferência com uma linha por compra e as colunas fornecedor (lista suspensa; o sugerido pela descrição), CNPJ (para fornecedor novo, que é cadastrado na hora), NF e categoria sugerida (pela última categoria usada para descrição ou fornecedor parecido, e por palavras-chave, ex.: "AUTO PEÇAS" → Mecânica), parcela lida da descrição ("2/4", "02 DE 04"), van (sem padrão: a compra nova fica em aberto até o Carlos escolher "Todas as vans", uma van ou "Valor por van", que precisa somar o valor da linha; Thábata 10/12, D-158). Ele confere e salva tudo de uma vez. Cada linha D vira despesa (forma cartão, mês de referência = mês da fatura); linha C (estorno) vira despesa negativa na mesma categoria. Parcela importada lança só aquela parcela (a próxima vem na próxima fatura; não usa o "parcelas mês a mês"). O total (D − C) vira uma conta a pagar "Fatura do cartão {mês}" no vencimento; pagar a fatura não lança despesa de novo. Fatura do mesmo mês já importada pede confirmação. A fatura conferida baixa em .xlsx para o contador (Data, Descrição, Fornecedor, CNPJ, NF, Categoria, Valor, C/D; sem a van, Thábata 10/12), e entra também em "Pagamentos do mês" (Thábata 09/12, U24; exemplo da planilha a receber). A conta a pagar é a própria fatura: as compras ficam a pagar com o vencimento dela e pagar a fatura marca todas como pagas; compra importada não se edita sozinha (apagar a fatura inteira e importar de novo); fatura não se paga com cartão (D-145, D-146).
- **Cartões da empresa (Thábata 10/12):** sempre prever mais de um cartão. Cada cartão tem nome, final (opcional) e dia do vencimento (hoje dia 15), que o Carlos muda na tela "Fatura do cartão". Ao importar, escolhe o cartão; o vencimento vem pelo dia do cartão. O sino lembra de importar a fatura antes do vencimento e de novo se vencer sem importar, e de pagar (3 dias antes e no dia). Numa compra parcelada, a parcela seguinte já vem com fornecedor, CNPJ, NF, categoria e van da anterior (mesma data da compra e mesma descrição); tudo continua editável. Fornecedor já cadastrado sem CNPJ ganha o campo CNPJ na linha. A planilha pode trazer as colunas opcionais Fornecedor, CNPJ, NF, Categoria e Van ("Todas", "Van 2", "Van 2 e Van 3" ou "Van 2 R$ 338,00 + Van 3 R$ 127,50"), que já entram preenchidas; a planilha do contador sai no mesmo formato e pode ser subida de volta. A parcela seguinte vem com a divisão por van da anterior (no valor desta parcela, na mesma proporção) (D-158). A planilha antiga do cartão (uma aba por mês) sobe como histórico de parcelas, só para sugerir NF, CNPJ e categoria nas próximas parcelas (D-156, aprovada pela Thábata em 10/12). O cartão é identificado pelo final; cada cartão pertence a uma conta bancária da empresa (U32).
- **Fornecedores por planilha (Thábata 10/12):** em Cadastros › Fornecedores, sobe-se um .xlsx com Nome, CNPJ, Categoria e Recibo (opcionais, menos o nome). Fornecedor novo é cadastrado; o que já existe (mesmo nome ou mesmo CNPJ) só ganha CNPJ e categoria que estejam vazios; nada que já está preenchido muda (D-159).
- **Fornecedor que não emite NF (Thábata 10 e 12/12):** exceção marcada no cadastro do fornecedor (Uber, Zul), com o texto que sai no lugar da NF (vazio = "Relatório"; ex.: o contador da Pet Móvel, "NF lançada pela contabilidade"). A regra continua NF obrigatória. Sem NF, sai esse texto no lugar da NF (no relatório do contador, no extrato e na planilha da fatura) e a linha não fica destacada. Zul é Estacionamento (D-157). A planilha da fatura do cartão para o contador não tem a coluna Van (Thábata 10/12).
- **Notas fiscais do mês (Thábata 15/12, U35):** em Relatórios, ao lado de "Pagamentos do mês para o contador" (só administrador). Regime de competência (contadora 15/12): total = faturamento dos atendimentos finalizados no mês (o mesmo dos Números gerais), pago ou não. Uma nota por cliente com "Emitir NF" (nome para a nota, CPF/CNPJ formatado ou aviso "sem CPF", valor = serviços desse cliente finalizados no mês) e **uma nota sem tomador** com o restante (total − individuais), só para a prefeitura recolher o imposto. Cliente marcado sem atendimento no mês não aparece. Ajustes na fatura (desconto, acréscimo, saldo de meses anteriores) ficam fora, como no faturamento. Copiar a lista e baixar .xlsx (Nota, Tomador, CPF/CNPJ, Valor). Não emite nada.
- **Pagamentos do mês para o contador:** relatório e .xlsx com tudo que foi pago no mês, pela data do pagamento: data, fornecedor, CNPJ, descrição, categoria, forma, valor e NF (despesas, fatura do cartão, prestadores pagos com o valor da NF de cada um). Linha sem NF fica destacada. O extrato do banco fica na tela "Extrato do banco" (abaixo).
- **Extrato do banco (Thábata 10/12, U28):** só administrador (o Carlos sobe). Tela "Extrato do banco" (link em Contas a pagar e em Relatórios). Ele sobe o .xlsx que a Caixa exporta (título "Extrato de …", depois Data Lancamento, Data Movimento, Histórico, Documento, Valor Lançamento, Saldo, CPF/CNPJ, Nome/Razão Social; tudo texto, débito com "-"). As linhas "SALDO DIA" ficam de fora. Cada linha fica no **mês da Data Movimento**: a Caixa filtra pela data de lançamento, então o arquivo de um mês traz os Pix do dia 31 do mês anterior (lançados no dia útil seguinte) e os do último dia do mês só vêm no arquivo seguinte; a mesma linha vinda em dois arquivos não duplica. Também aceita a planilha antiga do ano (uma aba por mês, com a coluna NF): o texto "Pró-Labore", "Retirada Sócio", "Empréstimo", "Estorno", "Planilha Cartões" vira o tipo da linha e ensina quem é o sócio; aba no formato antigo (débito sem sinal) fica de fora com aviso.
  - **Tipo de cada linha:** entradas (cliente, sócio: empréstimo/aporte, sócio: estorno, depósito, devolução de Pix, outra) e saídas (fornecedor, prestador, fatura do cartão, sócio: pró-labore, sócio: retirada, imposto, banco, outra). O sistema sugere pela regra da pessoa (CPF/CNPJ + nome), pelo histórico (tarifa, empréstimo, capitalização = banco; órgão do governo, Receita Federal, município = imposto), pelo nome "CARTOES…" (cartão) e pelo CNPJ de fornecedor cadastrado. Ao trocar o tipo, o sistema guarda a regra da pessoa para as próximas importações. Pix para o sócio = pró-labore quando o valor é o pró-labore cadastrado em Retirada, senão retirada (distribuição de lucros); Pix do sócio para a empresa = empréstimo. **CNPJ do prestador (Thábata 12/12, U36):** o cadastro do prestador tem o CNPJ do MEI (opcional, validado, um por empresa; a van não vê); Pix para esse CNPJ entra como prestador e liga sozinho à semana ou ao vale dele pelo valor, como a regra aprendida; a regra do Carlos para a pessoa vale antes (D-166).
  - **Ligação com o sistema:** cada saída se liga ao que já foi lançado: despesa paga (Contas a pagar/Despesas, fora cartão e dinheiro), semana paga do prestador, vale do Carlos, fatura do cartão. Na importação liga sozinho quando há um candidato: fatura do cartão pelo **total** (compras − estornos), despesa pelo CNPJ do fornecedor (ou o da regra) e valor até 5 dias da data do pagamento, semana ou vale do prestador da regra pelo valor, ou despesa paga no mesmo dia com o mesmo valor se for a única. À mão: uma linha pode ter vários lançamentos (Pix do prestador = semana + despesa da pilha que ele comprou); cada lançamento fica em uma linha só; mostra a diferença entre o banco e a soma.
  - **NF da linha:** a digitada; senão a dos lançamentos ligados ("Recibo" para fornecedor que manda recibo). Pix do prestador (com semana ou vale ligado) não usa a NF da compra junto: a NF é a dele, inteira. A NF do prestador pode ir para os outros Pix dele no mês de uma vez. Sem NF: justificativa. Fornecedor, prestador e outra saída sem NF e sem justificativa ficam pendentes; a tela mostra os meses com pendência (dá para completar a NF meses depois).
  - **Conferência:** no banco e não no sistema (saída sem ligação), no sistema e não no banco (lançado e pago no mês sem linha do banco) e valor diferente do lançado.
  - **Valor da NF de serviços:** o mesmo total de "Notas fiscais do mês" (Relatórios): serviços finalizados no mês, pela competência (contadora 15/12). Até novembro/26 a NF saiu pelo que entrou no banco + dinheiro das vans; esse critério antigo deixa de valer.
  - **Notas do mês:** ficam em Relatórios → "Notas fiscais do mês" (abaixo), não aqui.
  - **Planilha do contador:** "Extratos AAAA.xlsx", uma aba por mês (MM.AA) no formato da Caixa com a coluna NF (a NF, senão a justificativa, senão o tipo: Pró-Labore, Retirada Sócio, Empréstimo, Estorno, Planilha Cartões, Imposto, Banco).
  - Apagar o extrato do mês (arquivo errado) apaga as linhas e as ligações; as regras ficam.
  - **Várias NFs (Thábata 11/12):** uma compra (cartão, despesa) ou uma linha do extrato pode ter mais de uma NF: o campo NF aceita várias separadas por vírgula, até 200 letras. Ligar o Pix do prestador à despesa da pilha não muda nada no fechamento: a semana do prestador continua sem a pilha e a pilha continua como despesa; só a NF da linha do banco é a do prestador.
  - D-160 aprovada pela Thábata (10/12). **Mais de uma conta bancária** (Thábata 10/12, pensando em vender o sistema para outras empresas): a conciliação é por conta bancária da empresa (banco, agência, conta); o extrato sobe para uma conta escolhida (vem escolhida quando só há uma); "já importado", a mesma linha que não duplica, a planilha do contador e apagar o extrato do mês são por conta; cada empresa começa com uma conta ("Conta da empresa", Caixa), cadastro em Extrato do banco › Contas bancárias (banco, agência, conta, nome curto, ativa); cada cartão pode ser ligado a uma conta (U32, D-163).
  - **Saque com destino (Thábata 12/12, U37):** a linha de saque (saída com histórico "SAQUE…") diz para onde foi o dinheiro, em um ou mais destinos com o valor de cada: pagamento de fornecedor ou prestador (a ligação ao lançamento, como nas outras saídas), dinheiro para o caixa de uma van, compra (despesa, com texto opcional) ou outro (com texto). Ligações + destinos = o valor do saque; a diferença (inclusive saque sem destino) aparece na conferência. Só administrador. Os destinos só registram; não lançam no caixa da van nem criam despesa, porque o saque nem sempre vai para o caixa (D-167 aprovada pela Thábata 14/12, D-168).
  - **Baixa do cliente pelo extrato (Thábata 12/12, U38):** entrada de cliente (Pix ou depósito em dinheiro, tipo "cliente") pergunta de qual cliente é e dá baixa na fatura dele: registra o pagamento (origem carlos, na data do movimento) na fatura mais recente do cliente. **Valor maior que o saldo em aberto vira crédito** do cliente, que passa para o mês seguinte (Thábata 14/12, D-169); cliente sem nenhuma fatura é recusado. Apagar o extrato do mês mantém os pagamentos. Sugere o cliente pelo nome do Pix (contatos que pagam e o nome do cliente) e lembra o pagador para as próximas; depósito em dinheiro pode ser de vários clientes (valor de cada). "Desfazer baixa" estorna os pagamentos. Não conta de novo no valor da NF; depósito do dinheiro das vans continua fora (D-169, D-170).
  - **Clientes em aberto que podem ter pago (Thábata 15/12, U67):** o Carlos dá baixa à mão quando chega o comprovante; às vezes esquece, ou o cliente não avisa, e ele recobra quem já pagou. No topo da tela Extrato do banco, o ponto de partida são os **clientes com valor em aberto** (quem já tem baixa nem entra), olhando todos os extratos já subidos (normalmente no fim do mês). Para cada um, os Pix ainda sem dono que podem ser dele: "Pode ter pago: Pix de FULANO, R$ X em DD/MM", com **Provável** (pagador já confirmado antes; nome do Pix igual ao do contato que paga ou do cliente; CPF/CNPJ do Pix confere com o da nota do cliente; primeiro nome igual e só um cliente em aberto com ele) ou **Talvez** (primeiro nome bate com 2 ou 3 clientes em aberto). **O valor sozinho nunca sugere** (muitos planos têm o mesmo valor). Pix de pagador que já é de outro cliente, e Pix que parece ser de uma baixa já feita pelo comprovante (mesmo valor, de 5 dias antes a 20 depois, cliente com o mesmo primeiro nome), ficam fora. O Carlos toca em "Dar baixa com este Pix" (valor do Pix; menor que o em aberto = parcial, maior = crédito) ou "Não é". Sem nada no extrato, nada muda: a baixa continua à mão. A tela conta quantos clientes em aberto não têm nenhum Pix parecido. Nada recebe baixa sem o Carlos confirmar.
  - **Opcional, quando ele tiver tempo (U67):** aba "Entradas sem cliente" com os Pix de cliente sem dono do mês e sugestões (só clientes em aberto). Se o Pix é de uma baixa já feita pelo comprovante, "É esta baixa" liga os dois sem criar outro pagamento (não duplica); ao abrir a tela, o sistema já liga sozinho o Pix de pagador conhecido à única baixa manual dele de mesmo valor. Desfazer essa ligação não estorna a baixa do comprovante.
- **"O que foi" (Thábata 12/12):** campo opcional de texto livre (até 120 letras) para o Carlos dizer o que foi o gasto (ex.: "óleo do gerador") e ver para onde vão as despesas. Fica em cada compra da fatura do cartão (na conferência) e em cada saída do extrato do banco. No extrato, cada saída mostra também "Para onde foi": categoria e "o que foi" do que está ligado a ela (a despesa lançada no dia a dia, com a descrição dela; a fatura do cartão aberta nas compras, somadas por categoria). Não vai para o arquivo do contador. Despesa digitada já tem a descrição livre.
- **Compra com vários fornecedores (Thábata 12/12, pensando no Mercado Livre):** na conferência da fatura do cartão, "Dividir entre fornecedores" abre uma parte por vendedor, cada uma com fornecedor (lista suspensa dos cadastrados, com "Cadastrar" para um novo), NF, valor e categoria (vem a da compra). A soma das partes tem que bater com o valor da compra. Cada parte vira uma linha própria (despesas, relatórios e arquivo do contador com o CNPJ e a NF de cada vendedor); a parcela seguinte vem dividida igual, na mesma proporção. Com partes, a van é uma só ou todas (não dá para dividir por valor de van). Quando só se sabe os CNPJs e não o valor de cada um (planilha antiga, célula com vários CNPJs), a compra guarda a lista "CNPJs da compra", que sai no arquivo do contador. **Regra geral:** fornecedor, CNPJ e categoria sempre em lista suspensa com busca do que já está cadastrado, com opção de cadastrar/criar quando não existe.

### Meta, retirada e capital de giro (Thábata 09/12)

- **Dias úteis do mês:** segunda a sábado, menos os feriados nacionais e estaduais cadastrados (feriado só municipal não tira o dia, porque as vans trabalham nas outras cidades) e os dias da empresa "sem expediente"; dia de "meio expediente" conta 0,5 e tem metade da meta (do dia e da van), e a tabela do acompanhamento mostra "meio expediente" no dia. Dois cadastros no mesmo dia: vale o que conta menos (U51).
- **Custo por dia útil:** sugestão do sistema = custo total dos meses fechados (até os 12 últimos: despesas, prestadores, DAS e reservas, ou seja, faturamento − resultado das vans) ÷ dias úteis desses meses. **Editável:** o Carlos pode digitar outro valor; sem mês fechado, começa vazio e ele digita. Assim um mês com 5 sábados já tem meta maior, sem margem fixa (U25).
- **Meta do mês** = custo por dia útil × dias úteis do mês + retirada prevista do sócio. **Editável:** o Carlos pode trocar a meta calculada por um valor próprio (a tela mostra as duas). Guardada por mês (U25).
- **Sem digitar todo mês (Thábata 13/12, U50, U51):** retirada prevista vazia = soma da retirada padrão dos sócios ativos; custo vazio = média dos meses fechados ou, sem mês fechado, o último custo digitado. Sem margem: o custo por dia útil já faz o mês de 5 semanas ter meta maior; folga extra vai na meta própria. Tudo editável pelo Carlos no mês. Em Feriados, o Carlos cadastra dia da empresa "sem expediente" (conta 0) ou "meio expediente" (conta 0,5, ex.: véspera de Natal); os dias úteis passam a aceitar fração.
- **Meta por dia** = meta do mês ÷ dias úteis. **Meta por van** = meta por dia ÷ vans ativas.
- **Acompanhamento:** faturado por dia e por van (atendimentos finalizados) × meta da van × diferença. Dia que não é útil (feriado, domingo) não tem meta: o que entrar é "a mais". Acumulado do mês × meta até hoje e projeção do fim do mês (faturado ÷ dias úteis já passados × dias úteis do mês). Na Agenda do dia, o administrador vê um cartão "Ontem: faturado × meta" por van (U25). Custo de um mês fechado = despesas + prestadores + rateio + DAS + reservas (receita avulsa não abate); meta por van usa as vans ativas de hoje; a projeção usa os dias úteis antes de hoje; Relatórios tem as abas "Mês" e "Previsão" (D-142).
- **Retirada do sócio:** valor padrão mensal e pró-labore ficam nos dados da empresa (só administrador; preenchidos pelo Carlos). No fim do mês o sistema sugere a retirada = o padrão, ou o resultado do mês se for menor (zero se negativo). O Carlos confirma: "Peguei isso", ou digita quanto pegou (mais ou menos). A retirada se divide em pró-labore (valor fixo) e distribuição de lucros (o resto). Não é despesa da van: aparece depois do resultado (U27). **Sócios (Thábata 10/12):** cadastro de sócios (nome, CPF, pró-labore de cada um, ativo), porque pode haver mais de um; o pró-labore é por sócio e o resto da retirada de cada sócio é distribuição de lucros; o extrato reconhece o sócio pelo CPF cadastrado (U33). Feito em U33: cadastro em Cadastros › Sócios (nome, CPF validado, pró-labore, retirada padrão, ativo); a sugestão do mês é a soma das retiradas padrão dos sócios ativos, ou o resultado se for menor, dividida pela retirada padrão de cada um; o Carlos confirma a retirada de cada sócio ("Peguei isso" ou o valor); o total do mês é a soma dos sócios e o mês conta como confirmado a partir do primeiro sócio confirmado (a tela avisa quem falta); sócio inativo só aparece no mês em que tem retirada; no extrato, o CPF mascarado da Caixa (***.123.456-**) é conferido pelos dígitos visíveis e o Pix para o sócio é pró-labore quando o valor é o pró-labore dele (D-165). **Recibo de distribuição de lucros** (Thábata 10/12): todo mês o sistema gera o recibo de cada sócio em PDF para enviar ao contador; o sócio assina pelo gov.br. Modelo do recibo que a Thábata já usa: razão social, CNPJ e endereço da empresa; título "Distribuição de Lucro"; "Recibo No." com número sequencial de 3 dígitos; valor; "Associado:" nome; CPF; "Recebi a quantia de R$ X, (valor por extenso.)"; "Proveniente Antecipação de Lucros."; "Referente à Competência do mês MM/AAAA."; cidade e data por extenso (último dia do mês); linha para a assinatura com o nome do sócio (U34). Feito em U34: PDF gerado no próprio navegador (sem biblioteca nova), baixado na aba Previsão (Retirada do sócio, para cada sócio com distribuição confirmada > 0) e em Relatórios › Pagamentos para o contador. Razão social, CNPJ, endereço, cidade do recibo e número do primeiro recibo (continua a numeração de papel) ficam em Cadastros › Empresa. O número segue por empresa; gerar de novo o mesmo mês com o mesmo valor reusa o número; se o valor mudou, sai um recibo novo com número novo e a tela avisa que o anterior não vale mais (o anterior fica guardado; D-172 aprovada pela Thábata em 12/12). Valor por extenso no padrão da língua ("dezoito mil trezentos e setenta e três reais"), sem a vírgula depois do "mil" do modelo antigo (D-172, D-173).
- **Capital Pet:** resultado do mês (vans somadas) − retirada confirmada = o que ficou de capital de giro; mês a mês e acumulado. No resultado por van, a retirada aparece dividida pelas vans de acordo com o resultado de cada uma (faturamento − despesas da van; Thábata 10/12): a parte é proporcional ao resultado positivo; van com resultado zero ou negativo não paga parte; se nenhuma teve resultado positivo, divide igual entre as ativas; com a sobra de cada van; a van negativa continua com o resultado negativo à mostra e entra no total da empresa e no Capital Pet, só não entra na divisão da retirada; o total é a soma (U27, D-150 aprovada pela Thábata em 10/12). O acumulado soma só os meses com retirada confirmada: o Carlos confirma todo mês (Thábata 10/12). Retirada padrão e pró-labore ficam no cadastro de cada sócio, só do administrador (Cadastros › Sócios; U33); pró-labore = o fixo, ou o valor retirado se for menor, congelado na confirmação; confirmar de novo corrige; a retirada sai no fluxo de caixa do mês de referência. No "Resultado por van" da aba Mês, com a retirada confirmada, aparecem "Retirada do sócio" e "Fica na empresa" por van (D-148, D-149).
- **Giro da empresa:** foto do fim do mês: saldo da conta (o Carlos digita no fechamento) + caixa das vans + a receber dos clientes (faturas em aberto, inclusive atrasadas) − a pagar (contas e fatura do cartão não pagas, semanas de prestadores em aberto, multas em aberto, reservas dos prestadores) = giro. Mostra a variação contra o mês anterior ("a empresa cresceu / diminuiu R$ X") (U30; feita já em dezembro a pedido da Thábata, 10/12, para estar pronta quando os lançamentos reais começarem). A foto é calculada como estava no último dia do mês, pelas datas (o que foi pago depois ainda conta como aberto). A receber = faturas até o mês − pagamentos até o último dia, por cliente; quem pagou a mais entra no a pagar como crédito; atendimento finalizado sem fatura é avisado. Contas pelo mês de referência; semana de prestador que vira o mês conta só os dias até o último dia; semana negativa conta 0. Entram também o dinheiro no caixa das vans (último caixa de cada van no mês) e, no a pagar, as reservas de férias dos prestadores: o giro é o que é do dono, já tirado tudo o que a empresa deve (Thábata 10/12, pensando na venda da empresa). O saldo é digitado no Fechamento ou no próprio cartão do giro (pode ser negativo); sem saldo, o giro fica em branco (D-154). Também dá para calcular o giro num dia qualquer (ex.: o dia da venda), digitando o saldo da conta daquele dia, que não fica gravado; o a receber inclui os serviços finalizados no mês até o dia, mesmo sem fatura (Thábata 10/12, D-155) D-154 e D-155 aprovadas pela Thábata (10/12). Quando o extrato do banco do mês (ou do dia) já foi importado, o saldo vem dele (coluna Saldo da última linha até o dia); digitar continua possível quando não há extrato (U31). O saldo é o da última linha pela data de lançamento até o dia, e só vale quando todas as contas têm extrato no mês até o dia com a coluna Saldo preenchida; a tela mostra "saldo do extrato de DD/MM" (D-164). Com mais de uma conta bancária, o saldo é a soma das contas (U32).

## Relatórios

- **Números gerais do mês:** faturamento, visitas, pets atendidos, clientes ativos, média por cliente e valor em aberto, comparados com o mês anterior em porcentagem ("+ 12%"; sem porcentagem quando o mês anterior é zero; Thábata 04/12, D-110).
- **Como contar:** só atendimentos finalizados do mês; pets atendidos somam por atendimento (o mesmo pet em 4 dias conta 4); clientes ativos são os com ao menos um finalizado no mês; média por cliente = faturamento ÷ clientes ativos; "valor em aberto" é a dívida acumulada calculada hoje, e mês sem faturas geradas mostra "—", não 0 (Thábata 04/12, D-107).
- **Procedimentos mais feitos:** por pet e serviço em cada atendimento, com detalhe por porte (o do cadastro de hoje) e por van.
- **Clientes:** novos; os que pararam (90 dias sem atendimento finalizado, contados do último; cliente com agenda fixa ativa ou já agendado não conta; é só uma lista do relatório, o cliente continua ativo no cadastro; Thábata 04/12, D-108); semanais, quinzenais, mensais e avulsos; condomínios com mais clientes (agrupados pelo complexo quando houver, com o total do complexo e o detalhe de cada condomínio dele; U52); maiores faturas; clientes que mais fazem esperar, para entregar (do "No local" ao "Iniciado") e para buscar (do "Finalizado" ao "Entregue").
- **Resultado por van:** visitas, faturamento, despesas, prestadores, margem, rateio, DAS, reservas e resultado.
- **NF do mês por prestador:** valor da nota fiscal de cada prestador no mês do pagamento (semanas pagas com sábado no mês): semana (diárias ou horas) + todas as comissões (com o G) + extra + ajuste à mão do Carlos (com sinal; D-123) + a parte de ganho das correções de semanas já pagas (conta no mês em que a semana que recebeu a correção é paga). Vales e correções de vale ficam fora. Copiar o texto para o WhatsApp, curto, só o valor ("Olá, José! Valor da nota de novembro: R$ …"; D-122), e baixar planilha (Thábata 04/12, R87, D-121).
- **Prestadores:** dias, pets, pets por dia, intervalo médio entre finalizações, esperas médias e tempo médio de serviço (do "Iniciado" ao "Finalizado", só nos atendimentos com os toques, mostrando em quantos havia dado), tosas e recados de problema. Contagem pela escala do dia (inclusive motorista, sem tempo de serviço): pets por dia = pets ÷ dias na escala; esperas e tempo de serviço só nos atendimentos com os dois toques; tosas = tosa da raça, trimming e stripping; sem valores de diária, hora ou comissão (Thábata 04/12, D-109).
- **Duplas:** dupla = profissional + motorista na escala da mesma van e dia. Por dupla: dias juntos, atendimentos, pets, pets por dia, intervalo médio entre finalizações, esperas médias para entregar e para buscar, tempo médio de serviço ("em N de M"), tosas, recados e recados de problema, "Avisar o Carlos" e faturamento (total e por dia, dos serviços feitos nos finalizados). Ordem: mais pets por dia primeiro. Só o administrador (Thábata 04/12).
- **Multas × motorista:** multas das vans do mês pela data da infração (Brasília), em ordem de data e hora: data e hora, van, local, descrição, valor, vencimento, situação (paga, em aberto, vencida = não paga com vencimento antes de hoje) e quem estava na escala daquela van naquele dia (motorista e profissional; sem ninguém daquela função = "ninguém na escala"). Mês sem multas: "Nenhuma multa neste mês." Baixa em .xlsx. Só o administrador (Thábata 04/12, U11; D-133).
- **Exportação:** todos os relatórios podem ser baixados em .xlsx, um arquivo por relatório, com uma aba por tabela; dinheiro vai como número em R$ (dá para somar). "Despesas do mês" também baixa, com abas de lançamentos e de gastos do caixa das vans (Thábata 04/12, D-111).
- **Contagem:** visita = parada; atendimento = cliente atendido; pets contados à parte.
- **Aba "Previsão"** (Relatórios, só administrador; Thábata 09/12): reúne meta do mês e acompanhamento (U25), indicadores, histórico de 12 meses, despesas por categoria (U26), retirada e Capital Pet (U27), previsão do próximo mês (U29) e o giro da empresa (U30).
- **Indicadores do mês** (total e por van): dias trabalhados = dias de van com ao menos um atendimento finalizado ÷ vans ativas, com uma casa decimal (ex.: 23 dias úteis com uma van parada 2 dias = 67 ÷ 3 = 22,3); procedimentos = pets atendidos; faturamento por dia trabalhado; procedimentos por dia; ticket médio por procedimento; custo por procedimento e por dia; lucro por procedimento (ticket − custo por procedimento). Também: dias perdidos por van (dia útil sem atendimento finalizado) e faturamento médio por dia da semana (U26).
- **Histórico de 12 meses:** período escolhido na tela (3, 6, 12, 24 ou 36 meses, padrão 12) terminando no mês escolhido; os meses lado a lado, com a média: faturamento, custo, resultado, retirada, Capital Pet, dias trabalhados, procedimentos, ticket médio, lucro por procedimento e despesas por categoria (U26).
- **Despesas por categoria:** quanto foi para cada categoria no mês, % do total, média de 12 meses e variação; fornecedores com mais gasto (U26).
- **Previsão do próximo mês:** faturamento esperado pela agenda projetada × preço vigente, contra a meta, e as contas a pagar já conhecidas (U29) Na aba Previsão, o mês seguinte ao escolhido. Faturamento = cada pet × serviço da agenda do mês × preço vigente no dia: atendimentos já criados (não cancelados) e, nos dias que a projeção ainda não criou, a agenda fixa de clientes ativos (dia movido ou cancelado não conta de novo); serviço sem preço entra como R$ 0 e é avisado. Por van. Contas conhecidas = não pagas com vencimento no mês: despesas, faturas do cartão e contas fixas ativas que ainda não geraram a conta (pelo valor previsto). Mostra meta, diferença e sobra prevista (faturamento − contas) (D-152).

## Regras detalhadas aprovadas

Regras que as sessões decidiram sozinhas e a Thábata aprovou. O número entre parênteses é a decisão (detalhes no histórico do git de `docs/decisoes-pendentes.md`).

### Agenda fixa e Agenda do dia

- **Cliente com duas posições no mesmo dia:** vira um atendimento só, com os pets e serviços das duas. Van, ordem e janela vêm da posição mais alta na lista (D-025).
- **"Mudar o dia"** (antes "Para sempre"): encerra a posição-padrão na data e cria outra; o histórico fica. A projeção ajusta só os dias que ninguém mexeu; reordenar não conta como mexer (D-013).
- **Cliente desativado:** as posições são encerradas e os dias futuros não alterados saem da agenda (D-013).
- **Mensal:** "1ª a 4ª" ou "última" semana do mês. A janela de horário é opcional; clientes migrados vêm sem janela (D-013).
- **"Não atendido":** na Agenda, em "Mais", para atendimento em andamento. Pede o motivo (vem "Cliente não trouxe o pet") e cancela, mantendo horas e toques da van. Dá para reativar (D-047).
- **Alerta de espera:** calculado na tela do Carlos, de 1 a 120 minutos (padrão 10). Sino no topo com os avisos não vistos e "Marcar como visto" (D-041).
- **"Finalizar pelo Carlos":** em "Mais", para hoje ou dias passados ainda não finalizados (D-041).
- **Trocar de van sem limite:** o Carlos passa para outra van também o atendimento já "No local" ou "Iniciado" (ex.: van quebrou), e o finalizado em "Mais › Trocar de van", com motivo obrigatório. Os toques ficam; a van nova passa a ver e a antiga deixa de ver; no finalizado as comissões automáticas são refeitas pela escala da van nova e o faturamento por van acompanha. Cancelado não muda de lugar; mês fechado trava (D-034, D-106).

### Migração da AGENDA.xlsx

- **Duas passadas:** a primeira gera um mapa (texto da célula → cliente, nº de pets, restrição de horário, sugestões de "mesmo cliente que…") para a Thábata e o Carlos editarem; só a segunda gera o SQL, que a Thábata roda no Supabase (D-018, D-021).
- **O que entra:** cada cliente marcado "completar endereço"; pets como "Pet 1", "Pet 2"…, Cão, porte M, com observação "conferir"; posição-padrão com Banho (D-018).
- **Verde que alterna de van** (só A+C numa van e B+D em outra) vira duas posições quinzenais. Semanal só quando aparece nas 4 semanas na mesma van e dia (D-020).

### Equipe da van e escala

- **"Está diferente":** aceita 1 ou 2 pessoas cadastradas, em duas listas, **Motorista** e **Profissional**, cada uma só com quem tem aquela função (a van vê o nome e a função de quem está ativo, nada mais; Thábata 04/12); não muda a escala e avisa o Carlos. Só no próprio dia. Se o Carlos trocar alguém da escala, a confirmação da van é desfeita (D-030).
- **Correção da escala refaz as comissões** automáticas dos atendimentos já finalizados naquele dia e van; as definidas à mão ficam. Semana já paga recebe a diferença como ajuste (D-049, D-074).
- **Toques que chegam depois de o Carlos cancelar ou mover o atendimento** ficam guardados, viram aviso e não mudam horas nem situação. Hora já gravada nunca é sobrescrita (D-031).
- **Finalização:** precisa de pelo menos um serviço feito; o que não foi marcado fica "não feito" e não cobra. Recado até 500 letras; "Avisar o Carlos" com motivo até 200 letras (D-031, D-033).
- **Sem sinal:** as ações ficam no celular até o banco confirmar e vão em ordem quando o sinal volta. Nada é apagado sem a equipe descartar (D-036).
- **Celular perdido:** trocar a senha ou desativar a van corta o acesso na hora (D-011).
- **Abrir sem sinal:** o celular guarda o último acesso confirmado e abre direto com a lista do dia guardada; assim que o banco responde, vale a resposta dele (acesso recusado ou "Sair" apagam o acesso e as listas). Limite: celular perdido sem sinal ainda mostra a lista de hoje e ontem até pegar sinal (Thábata 04/12, D-117).
- **Sair e fontes:** ao sair ou quando o acesso deixa de existir, o celular apaga as listas guardadas (nomes, endereços, recados, caixa, ponto, avisos não confirmados); ações ainda não enviadas ficam. "Sair" vale na hora, mesmo sem sinal. As fontes vêm do próprio site e ficam guardadas no celular (Thábata 04/12, D-116).

### Valores, comissões e correções

- **Serviço sem preço:** finaliza mesmo assim, com valor vazio e aviso ao Carlos, que preenche pelo ajuste (com motivo). Fatura com serviço sem preço fica "em conferência" (D-032, D-059).
- **Comissão:** calculada uma vez ao finalizar. Ninguém de banho e tosa na escala, ou duas pessoas com a mesma comissão, fica pendente com o valor padrão para o Carlos decidir (D-032).
- **Corrigir atendimento finalizado:** só o Carlos, com motivo. Serviço que passa a contar ganha o preço da data; o desmarcado deixa de contar; as comissões automáticas são refeitas (D-056).

### Caixa da van e vales

- **Um caixa por van e dia.** Se a van registrar algo sem abrir, o caixa abre sozinho. Gasto e recebimento até 7 dias atrás; vale só no dia (D-042, D-088).
- **Movimento que chega depois do fechamento** fica guardado à parte, fora do saldo conferido, com aviso ao Carlos. O Carlos pode reabrir o caixa com motivo (D-050).
- **Vale apagado** não some: guarda quem, quando e por quê, e deixa de descontar. O Carlos lança vale até 60 dias atrás (D-073).

### Cobrança e fatura

- **Quem tem fatura:** todo cliente com atendimento não cancelado no mês, inclusive quem paga no dia, e quem tem saldo de meses anteriores. Agendado ou em andamento no mês bloqueia a fatura (D-059).
- **Saldo anterior e em aberto:** a baixa quita sempre o mês mais antigo primeiro. A baixa do Carlos é na fatura mais recente; a antiga mostra o link para ela (D-060, D-080, D-082).
- **Situação da fatura é calculada,** nunca digitada. Estorno exige motivo e não mexe no caixa da van (D-060).
- **Recebimento na van vira pagamento "a conferir"** na fatura mais recente do cliente. Na van, o "Em aberto" mostra só os meses já terminados (D-062, D-082).
- **Teto do recebimento na van:** acima do em aberto que a van vê, é recusado. Quando a van não tem o valor (fatura ainda não gerada, cliente de outra van, serviço sem preço, atendimento de ontem pago hoje), entra "a conferir" sem teto e com aviso ao Carlos, sem mostrar valor (D-088).
- **Fatura enviada que muda** é recalculada sozinha e o Carlos recebe o aviso para reenviar (D-064).
- **Fechar o mês:** só depois que o mês terminou e sem atendimento aberto nem serviço sem preço. O que a van ainda manda depois (horas, recado) continua aceito (D-061).
- **Página da fatura:** mostra só o primeiro nome do pagador principal; link errado mostra a mesma página vazia (D-068).

### Prestadores e pagamento semanal

- **Ponto e horas valem só para quem recebe por hora** (hoje o José Bispo); os outros recebem por dia (D-072).
- **Forma e valor de pagamento** têm vigência; cada dia usa os vigentes no dia. Diária só até hoje; valor não cadastrado conta R$ 0 e a pessoa vem marcada "sem valor" (D-072).
- **Ponto:** almoço não marcado desconta 1 hora; dia sem saída fica pendente. O Carlos corrige com motivo; corrigir sem horas = falta (D-045, D-054).
- **Extra** não pode ser negativo; desconto vai em "ajuste", com motivo (D-072).
- **"Pago"** recusa com ponto pendente, valor não cadastrado ou ponto de hoje sem saída. Desmarcar exige motivo e vale só para a semana paga mais recente (D-074).

### Financeiro por van

- **Faturamento da van:** valores gravados dos atendimentos finalizados no mês, pela van do atendimento (D-085).
- **Prestadores por van:** o ganho da semana (sem vales) vai para a van onde aconteceu. Diárias e horas pela van da escala do dia; comissões e G pela van do atendimento; extra e ajuste à mão pela van que o Carlos escolher (ou a van da semana); a parte de ganho de uma correção de semana paga pela van da semana de origem. A repartição do ganho fica congelada no "Pago" (D-089, D-099.1, D-100, D-123).
- **Categorias (Thábata 10-12/12, D-162 aprovada 12/12):** uma lista só, em dois níveis, grupo › categoria, para despesas, cartão, extrato e caixa da van, com "onde aparece" (caixa da van, despesas do mês ou as duas). O nome não repete o grupo (Vans › Manutenção, Gerador › Manutenção). Lista: **Vans** (Combustível, Manutenção, Peças e equipamentos, Lavagem, Estacionamento, Multas, IPVA e licenciamento); **Gerador** (Combustível, Manutenção, Peças e equipamentos; Thábata 12/12: o combustível do gerador sai do mesmo posto que o das vans); **Aquecedor** (Gás, Manutenção, Peças e equipamentos); **Equipamentos de banho e tosa** (Compra, Manutenção de máquinas, Manutenção de secador, Manutenção de soprador, Afiação de tesouras); **Insumos** (Produtos; Laços, bandanas, gravatas e adesivos; Toalhas; Água e limpeza); **Equipe** (Alimentação, Uniformes, Férias); **Transporte** (Pessoas, Envio de equipamentos; o Uber vem com Pessoas sugerido); **Administrativo** (Sistemas e telefone, Contador, Material de escritório); **Impostos** (DAS, fixa; Outros impostos); **Financeiro** (Tarifas, Financiamento e juros); **Sócios** (Plano de saúde; Thábata 12/12); **Outros** (Diversos). Lojas que vendem de tudo (Mercado Livre, Mercado Pago, Leroy, Shopee, Amazon e parecidas) e postos de combustível (van ou gerador) nunca vêm com categoria sugerida, nem pela compra anterior igual nem pelo fornecedor: o Carlos classifica cada compra (Thábata 12/12). Exceção: vendedor com nome no Mercado Livre/Mercado Pago (ex.: "MERCADOLIVRE*NOMEDALOJA") vende sempre a mesma coisa e segue a categoria da compra igual anterior; só o genérico ("MERCADOLIVRE*MERCADOLIVRE") fica sem. Posto também pode ser manutenção, não só combustível. A parcela seguinte de uma compra já classificada herda a categoria da anterior. As listas mostram "Grupo › Categoria" com busca e "+ criar" (digite "Grupo › Nome"); em Cadastros a categoria tem grupo, que se escolhe ou cria. Relatórios (despesas por categoria) somam por grupo e abrem por categoria. As categorias antigas foram renomeadas ou juntadas na nova (o que estava nelas passou junto); "Manutenção e equipamentos" e "Material de construção" foram para Outros › Diversos. Nada foi apagado.
- **Despesa apagada** não some: guarda quem, quando e o motivo. Centavo da divisão vai para a primeira van em ordem de nome (D-086).
- **Backup:** artefato do GitHub por 90 dias (Thábata 04/12, D-112; o workflow avisa quando passar de 400 MB dos 500 MB do plano grátis), cifrado com chave pública; a chave privada fica só com a Thábata; a restauração num projeto novo segue um roteiro que não abre permissões e tem teste de ida e volta, mas vale um ensaio num projeto de teste antes de precisar (Thábata 04/12, D-113); sem as fotos dos cupons (D-080).

## Modelo de dados

Todas as tabelas levam `empresa_id`, preenchido sozinho a partir do usuário logado; as permissões filtram sempre pela empresa. Toda tabela de negócio tem gatilho de auditoria (`log_alteracao`). Os toques da van não entram no histórico (ficam no atendimento: `atendimento_evento`, horas e situação); recado, serviços feitos e G continuam no histórico por mexerem em valor (D-124); o histórico guarda 1 ano e uma limpeza diária apaga o mais antigo (Thábata 04/12, D-115.3).

| Entidade | Principais campos |
| --- | --- |
| empresa | dados da empresa, chave Pix, textos padrão, minutos de espera para o alerta (padrão 10), retirada padrão e pró-labore do sócio |
| van | nome, placa, ativa, vencimento do licenciamento |
| multa_van | van, data e hora da infração, local, descrição/auto, valor, vencimento, pago em, observação, foto |
| usuario | login, perfil (administrador ou van), van |
| feriado | data, nome, abrangência (nacional, estadual, municipal, empresa), cidade, meio expediente (só no dia da empresa) |
| condominio | nome, complexo (opcional, só para relatórios), CEP, rua, número, bairro, cidade |
| cliente | condomínio, torre/apto, CEP e endereço (casa), restrições, recado, forma de cobrança, emitir NF, CPF/CNPJ e nome para a nota |
| contato | cliente, nome, WhatsApp, "quem é", papéis (paga, agenda, leva e busca), principal por papel |
| predio_ignorado | endereço que o Carlos marcou como "não é condomínio" no aviso da tela Clientes (U65): chave de rua+número ou CEP+número |
| endereco_cliente | outros endereços do cliente (U64): nome, condomínio com torre/apto ou CEP/rua/número/bairro/cidade, recado para a equipe, ativo |
| especie / raca | nome; raça com espécie e porte-padrão |
| pet | cliente, nome, espécie, raça, sexo, porte, pelagem, nascimento, idoso, observações (sem "G por padrão": a equipe marca o G na finalização e o Carlos inclui depois pelo "Corrigir serviços"; Thábata 04/12, D-115.1) |
| servico | nome, descrição |
| tabela_preco / preco_servico | vigência; serviço × espécie × porte × valor |
| preco_raca | raça, serviço, valor, vigência |
| preco_cliente | cliente, pet (opcional), serviço, valor |
| recorrencia | cliente, pets, frequência, semanas do ciclo ou regra mensal, dia, van, posição, janela, serviços-padrão, vigência |
| pedido_encaixe | cliente, pedido, data, situação |
| atendimento | data, van, cliente, endereço do dia (outro endereço do cliente ou texto avulso; vazio = o do cadastro), ordem, parada, situação, janela, horas de "No local", "Iniciado" e "Entregue" (opcionais), hora de finalização, alerta de espera (motivo, quando), origem, alterado manualmente, recado da equipe, conflito a conferir |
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
| lancamento_financeiro / lancamento_rateio | data, mês de referência, receita ou despesa, categoria, valor, parcela, vencimento, pago em, forma, fornecedor, NF, conta fixa, fatura do cartão; valor por van |
| fornecedor | nome, CNPJ, categoria padrão, manda recibo (não emite NF), ativo |
| parcela_historico | data da compra, descrição, CNPJ, NF, observação (planilha antiga do cartão, só sugestão) |
| conta_fixa | descrição, fornecedor, categoria, valor previsto, valor varia, dia do vencimento, divisão pelas vans, ativa |
| cartao | nome, final, dia do vencimento, ativo |
| fatura_cartao | cartão, mês, vencimento, total, pago em, arquivo importado |
| meta_mes | mês, custo por dia útil digitado, retirada prevista, meta digitada |
| retirada_socio | mês, sugerida, retirada, pró-labore, distribuição, confirmada por, quando |
| saldo_conta | mês, saldo da conta no último dia do mês (giro), quem digitou |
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
| Dia a dia | Agenda do dia, Ficha do cliente, Cadastro de cliente, Pendências, Caixa da van, App da van, Ponto, Acessos |
| Fim do mês | Fechamento e cobrança, Enviar a cobrança, Página da fatura |
| Gestão | Relatórios (com a aba Previsão), Prestadores com pagamento semanal e ponto (o Ponto saiu do menu e fica dentro de Prestadores, Thábata 14/12), Cadastro de prestadores, Tabela de preços e raças, Despesas do mês, Contas a pagar, Contas fixas, Fornecedores, Fatura do cartão, Feriados, Fase de testes (só até encerrar) |

## Cronograma

| Até | Entrega |
| --- | --- |
| 6/12 | Projeto, banco com permissões e auditoria, login e cadastros |
| 12/12 | Ciclo A–D, agenda projetada, "A encaixar", planejamento do dia e escala; migração da AGENDA.xlsx e dos contatos |
| 18/12 | App da van (botão único de toques, "Avisar o Carlos", paradas, finalização, comissões, sem sinal), acompanhamento ao vivo com alertas, caixa da van e ponto; migração do Pet Control se a exportação chegar até 8/12 |
| 23/12 | Fechamento, fatura, cobrança, comissões, vales e pagamento semanal |
| 30/12 | Despesas com rateio, DAS, reservas, relatórios e exportação; categorias novas, contas a pagar com aviso, NF, fatura do cartão, meta e acompanhamento, indicadores, histórico de 12 meses, retirada e Capital Pet, pagamentos para o contador, previsão do próximo mês (Thábata 09/12), giro da empresa (adiantado de janeiro, Thábata 10/12); revisão final |
| Janeiro | Começar a lançar no sistema em janeiro, em paralelo com o processo atual, e corrigir o que aparecer. O saldo de quem fica devendo dezembro entra como ajuste à mão na fatura de janeiro (sem campo de saldo inicial) |
| Começo de fevereiro | Fechar janeiro pelo sistema (o mês só fecha depois de terminar). Se der certo, o Pet Control é cancelado em fevereiro (Thábata 04/12, D-115.4 e D-115.5) |

## Depois do sistema atual

- **Próxima fase:** emissão automática da nota fiscal por cliente e da nota sem tomador (o cadastro e o cálculo já existem, U35); lembretes automáticos pela API do WhatsApp; cobrança de falta e cancelamento; Pix com confirmação automática; pacote mensal para o contador; portal do cliente; aniversariantes.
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
- WhatsApp e chave Pix de cada prestador.
- Exportar os contatos do celular.
- Tempo de espera que acende o alerta (padrão 10 minutos).
- ~~Aba Manutenção (U14)~~: resolvida em 13/12 (Thábata): virou a aba Rotina; o próprio Carlos cadastra as tarefas no sistema.
- Lista das contas fixas (fornecedor, CNPJ, valor aproximado, dia do vencimento) e dos fornecedores mais frequentes (Thábata vai passar, 09/12).
- Conferir a lista nova de categorias de despesa (U22).
- Retirada padrão e pró-labore, digitados no sistema (não vão para o repositório).

## Pendências com o contador

- **Base da nota fiscal de serviços (respondido 15/12):** a empresa está no Simples por **competência** e a NF é emitida no mês em que o serviço foi prestado. A Thábata vai perguntar se vale mudar para regime de caixa (recebe por Pix, risco de inadimplência, reforma tributária); se mudar, a U35 se ajusta. Também perguntar: como acertar os serviços de novembro/26 pagos em dezembro, que ficariam sem nota na troca do critério.
- Lucro isento: pela presunção de 32% ou pela contabilidade, mensal ou acumulado.
