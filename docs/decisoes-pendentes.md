# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-192.

## Nível A

## D-192 · A · 2026-12-14 · U62 Viagem do cliente fixo
Dúvida: como a viagem libera a vaga, se o dia da volta tem banho e o que acontece ao remover a viagem.
Escolhi: tabela `viagem_cliente` (só o admin). Ao anotar, os atendimentos **agendados** do cliente da ida até a volta (os dois dias inclusive, sem banho no dia da volta) são cancelados com o motivo "Viagem do cliente", e a projeção da agenda fixa pula esses dias. Os que já começaram ou foram finalizados não mudam. Remover a viagem: os dias da agenda fixa cancelados por ela são recriados como a posição de hoje (uma mudança que o Carlos tinha feito naquele dia, como trocar de van, se perde); avulso e encaixe voltam a agendado. Viagens sobrepostas são recusadas. A previsão do mês seguinte ainda não desconta viagens.
Alternativa: dia da volta com banho normal; ao remover, só reativar os dias cancelados (mantendo as mudanças do Carlos).
Se estiver errado: baixo (trocar "entre ida e volta" por "antes da volta" nas duas funções e no texto da tela).
Arquivos: supabase/migrations/20261214000173_viagem_cliente.sql, web/src/componentes/ViagensCliente.tsx, web/src/lib/viagem.ts
Situação: aguardando Thábata

## D-169 · A · 2026-12-12 · U38 Baixa do cliente pelo extrato (dinheiro)
Dúvida: em qual fatura cai o pagamento, o que fazer se o valor passa do saldo, e o que acontece com o pagamento quando a baixa é desfeita ou o extrato do mês é apagado.
Escolhi: o pagamento vai para a fatura mais recente do cliente (o saldo das anteriores já passou para ela), com a mesma regra da baixa manual: origem carlos, data = Data Movimento, valor até o saldo em aberto (passou = recusa com o saldo na mensagem; cliente sem fatura = recusa). "Desfazer baixa" estorna os pagamentos (ficam no histórico, motivo "Baixa pelo extrato desfeita"). Apagar o extrato do mês tira só a ligação: os pagamentos ficam. Só linha do tipo "cliente" dá baixa (depósito do dinheiro das vans continua fora). O valor da NF não muda (continua = linhas de cliente do banco + dinheiro das vans).
Alternativa: aceitar pagamento maior que o saldo como crédito; apagar o extrato estornar os pagamentos junto.
Se estiver errado: médio (mudar baixa_cliente_extrato e apagar_extrato_mes; os pagamentos já criados ficam ligados à linha em extrato_cliente).
Arquivos: supabase/migrations/20261212000154_baixa_pelo_extrato.sql, web/src/paginas/ExtratoBanco.tsx
Situação: aguardando Thábata

## D-167 · A · 2026-12-12 · U37 Saque com destino
Dúvida: o destino "dinheiro para o caixa de uma van" deve lançar uma entrada no caixa da van, e o destino "compra" deve virar despesa?
Escolhi: os destinos só registram para onde foi o dinheiro (tipo, van ou texto, valor) e entram na conferência do extrato; não lançam nada no caixa da van nem criam despesa. Pagamento de fornecedor ou prestador continua sendo a ligação ao lançamento de sempre e conta na soma do saque. Saque sem destino aparece na conferência com a diferença do valor todo.
Alternativa: lançar a entrada no caixa da van (mexe na conferência do caixa da equipe) e criar a despesa da compra.
Se estiver errado: médio (função nova que, ao salvar, cria o movimento do caixa ou a despesa; os destinos já guardados servem de base).
Arquivos: supabase/migrations/20261212000153_saque_destino.sql, web/src/paginas/ExtratoBanco.tsx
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

## D-190 · B · 2026-12-14 · U43 Trava do empresa_id
Dúvida: `log_alteracao` (auditoria) tem `empresa_id` que pode ficar nulo (scripts e alterações na própria tabela `empresa`); o teste novo exige `not null` em toda tabela.
Escolhi: deixar `log_alteracao` como exceção escrita no teste, com o motivo (RLS dela já filtra pela empresa). O guia `docs/nova-empresa.md` manda uma instalação separada por empresa e uma cópia do seed sem os dados da Studio (fora do repositório).
Alternativa: preencher o `empresa_id` da auditoria sempre e torná-lo `not null` (mexe no gatilho de auditoria de todas as tabelas).
Se estiver errado: migration que preenche o nulo e põe `not null`, e tirar a exceção do teste.
Arquivos: supabase/tests/database/132_empresa_id_rls.test.sql, docs/nova-empresa.md
Situação: aguardando Thábata

## D-189 · B · 2026-12-13 · U58 Visão da semana no Planejamento
Dúvida: rota própria ou alternância na mesma tela; que semana abre num domingo; como contar pets.
Escolhi: rota nova `/admin/semana?dia=…` (botão "Semana" no Planejamento, "Ver o dia" para voltar); num domingo abre a semana seguinte (a grade é de segunda a sábado); pets contados por atendimento (o mesmo pet em dois atendimentos conta duas vezes). Feriado municipal só aparece quando há parada na cidade, como no aviso do dia. Toque no nome do dia ou em qualquer célula abre o dia.
Alternativa: alternância Dia/Semana na mesma tela; domingo abrir a semana anterior.
Se estiver errado: baixo (só a tela, web/src/paginas/PlanejamentoSemana.tsx e web/src/lib/visaoSemana.ts).
Arquivos: web/src/paginas/PlanejamentoSemana.tsx, web/src/lib/visaoSemana.ts, web/src/dados/planejamento.ts
Situação: aguardando Thábata

## D-188 · B · 2026-12-13 · U59 Preços próprios com várias datas
Dúvida: como guardar o valor de antes da primeira data, e qual valor serve de base para um reajuste quando já há outro marcado.
Escolhi: tabela `preco_cliente_vigencia` só com os valores a partir de uma data; o valor de antes da primeira continua em `preco_cliente.valor` (evita uma "data inicial" inventada e não mexe no cadastro de preço novo). O reajuste usa como base o valor que vale no dia anterior à data escolhida (reajustes em datas diferentes se somam; refazer a mesma data parte do valor de antes dela). Na ficha, "O de hoje" muda o valor em vigor hoje (a última data que já chegou ou, sem ela, o valor inicial); só datas futuras têm "apagar". As vigências passadas ficam guardadas (servem a atendimentos abertos antes delas).
Alternativa: copiar o valor de hoje como vigência inicial com uma data antiga e deixar `preco_cliente.valor` sem uso; base do reajuste = valor de hoje.
Se estiver errado: baixo (migration que move o valor para uma vigência; mudar uma linha em reajustar_precos_proprios).
Arquivos: supabase/migrations/20261213000170_preco_cliente_vigencia.sql, web/src/componentes/PrecosCliente.tsx, web/src/lib/precos.ts
Situação: aguardando Thábata

## D-186 · B · 2026-12-13 · U54 Condomínio de prédios ou de casas
Dúvida: como guardar o tipo e onde a regra de parada muda.
Escolhi: `condominio.tipo` texto com check ('predios', 'casas'), padrão 'predios'; `priv.paradas` e `priv.visitas_van` tratam condomínio de casas como casa (parada sozinha), e o front usa a mesma regra (`lib/condominio.ts`, `chaveParada`). O "No local" da van segue a parada, então em casas marca só o cliente tocado. Lista da van guardada antes (sem `tipo`) conta como prédios até recarregar. No histórico, sem o condomínio à mão, os campos aparecem como "Torre / Quadra" e "Apto / Casa".
Alternativa: enum no banco; ou um campo por cliente "é parada sozinha".
Se estiver errado: barato (uma migration troca a coluna; a regra fica em duas funções e um helper).
Arquivos: supabase/migrations/20261213000168_condominio_tipo.sql, web/src/lib/condominio.ts, lib/van.ts, lib/planejamento.ts, componentes/CondominioForm.tsx, paginas/ClienteEditar.tsx
Situação: aguardando Thábata

## D-185 · B · 2026-12-13 · U53 Bairros atendidos com condomínios e cadastro manual
Dúvida: o condomínio escolhido no cadastro do cliente conta para tirar o aviso "Bairro novo"?
Escolhi: não conta (como o próprio cliente): o aviso some se houver outro cliente, outro condomínio ou cadastro à mão no bairro. Se contasse, cliente de condomínio nunca veria o aviso. Bairro e cidade são normalizados no banco (gatilho + `priv.sem_acento_minusculo`) para o "único por empresa"; remover é exclusão de verdade (só do cadastrado à mão).
Alternativa: o próprio condomínio também tira o aviso.
Se estiver errado: uma linha em `web/src/lib/areas.ts` (bairroNovo).
Arquivos: supabase/migrations/20261213000167_bairro_atendido.sql, web/src/lib/areas.ts, web/src/paginas/Cadastros.tsx, web/src/paginas/ClienteEditar.tsx, web/src/dados/clientes.ts
Situação: aguardando Thábata

## D-184 · B · 2026-12-13 · U52 Complexo de condomínios
Dúvida: detalhes não descritos do complexo.
Escolhi: complexo em branco vira nulo no banco (gatilho); o preenchimento pelo nome é a função `priv.preencher_complexo_pelo_nome()` (rodada uma vez na migration, só onde está vazio); na planilha uma linha por condomínio com o complexo ao lado (sem linha de total do complexo; o total está na tela); na lista de Condomínios o complexo aparece ao lado do nome e entra na busca.
Alternativa: linha de total por complexo na planilha.
Se estiver errado: só front (`lib/relatorios.ts`), troca simples.
Arquivos: supabase/migrations/20261213000166_complexo_condominio.sql, web/src/componentes/CondominioForm.tsx, web/src/paginas/Condominios.tsx, web/src/paginas/Relatorios.tsx, web/src/lib/relatorios.ts
Situação: aguardando Thábata

## D-183 · B · 2026-12-13 · U42 Tema num lugar só
Dúvida: onde ficam as cores que estavam soltas nas telas e o logo/ícones.
Escolhi: todas as cores no `@theme static` de `web/src/index.css`, com nomes (verde, verde-fundo, laranja, azul, rosa, vermelho, neutro-fundo, creme…), sem mudar nenhum valor; a imagem do extrato lê as mesmas variáveis em tempo de execução; `theme-color` e manifesto pegam `--color-escuro` no build. Logo e ícones mudaram para `web/public/marca/` (o ícone do app instalado passa a vir do caminho novo; quem já instalou não precisa fazer nada). Guia em `docs/tema.md`.
Alternativa: deixar os ícones na raiz de `public/` e só documentar.
Se estiver errado: baixo (web/src/index.css, web/vite.config.ts, web/index.html).
Arquivos: web/src/index.css, web/src/lib/extratoImagem.ts, web/vite.config.ts, web/index.html, web/public/marca/, docs/tema.md, telas com cor fixa
Situação: aguardando Thábata

## D-182 · B · 2026-12-13 · U41 Nome do responsável configurável
Dúvida: como montar "o Carlos" para qualquer nome, o que vale antes de ler o banco e como a instalação de hoje ganha o "Carlos".
Escolhi: `empresa.nome_responsavel` (até 40 letras; vazio é nulo), editável em Cadastros > Empresa (só admin; a van lê a linha da empresa como já lia e não altera). Os textos da tela usam artigo masculino fixo: "o Carlos", "do Carlos", "pelo Carlos"; vazio = "o administrador" (PROVISÓRIA: um nome feminino ficaria "o Ana"; se precisar, um campo de artigo depois). Antes de ler o banco (fatura pública, celular que nunca leu) vale `VITE_NOME_RESPONSAVEL`, padrão "Carlos". A migration grava "Carlos" na empresa que já existe. Lembrete padrão assinado "- <nome>"; sem nome, sem assinatura. Textos gravados pelo banco (avisos, motivo do alerta) não mudaram.
Alternativa: tirar o artigo ("Avisar Carlos") para servir a qualquer nome, mudando os textos de hoje.
Se estiver errado: baixo (web/src/lib/empresa.ts).
Arquivos: supabase/migrations/20261213000165_nome_responsavel.sql, web/src/lib/empresa.ts, web/src/dados/cadastros.ts, web/src/paginas/Cadastros.tsx, telas da van e do admin com "Carlos"
Situação: aguardando Thábata

## D-181 · B · 2026-12-13 · U40 Nome da empresa sem texto fixo
Dúvida: de onde vem o nome nos textos montados fora das telas (cobrança, extrato, imagem do extrato, lembrete) e o que acontece ao sair?
Escolhi: um lugar só (`web/src/lib/empresa.ts`): depois do login o sistema lê nome e razão social da tabela `empresa` e guarda no celular (a van abre sem sinal com o nome); os textos usam esse nome. Ao sair, o guardado é apagado e volta o padrão. Antes do login (tela Entrar, título da página, manifesto do PWA) valem `VITE_NOME_EMPRESA` e `VITE_NOME_CURTO`; o domínio de login vem de `VITE_DOMINIO_LOGIN` no front e `DOMINIO_LOGIN` na função "acessos"; vazio = valores de hoje (listados em `web/.env.example`). Na tela Entrar, a primeira palavra fica escura e o resto em amarelo, como hoje. O lembrete padrão continua assinado "- Carlos" (fica para a U41). Erro de backup: "Este arquivo não é um backup deste sistema."
Alternativa: passar o nome como parâmetro em cada texto (mais mudanças nas telas que montam os textos).
Se estiver errado: baixo (web/src/lib/empresa.ts).
Arquivos: web/src/lib/empresa.ts, web/src/auth/sessao.tsx, web/vite.config.ts, web/index.html, web/src/lib/login.ts, supabase/functions/_shared/login.ts, web/src/lib/cobranca.ts, extrato.ts, extratoImagem.ts, lembretes.ts
Situação: aguardando Thábata

## D-180 · B · 2026-12-13 · U51 Meio expediente e folga da empresa
Dúvida: coluna de fração ou tipo novo? E a meta do dia de meio expediente, a projeção e os "dias perdidos" dos indicadores?
Escolhi: abrangência nova "Dia da empresa" no cadastro de feriados, com "Expediente: Sem expediente / Meio expediente" (coluna `meio_expediente`, só vale no dia da empresa). Sem expediente conta 0 dia útil; meio expediente conta 0,5 e a meta do dia e da van é a metade; acumulado e projeção contam o meio dia como meio. Nos indicadores, o meio expediente sem atendimento ainda conta como dia perdido; a folga não. Dois cadastros no mesmo dia: vale o que conta menos. No planejamento aparece o aviso "Meio expediente: …" ou "Sem expediente: …".
Alternativa: coluna `fracao_util` livre (0 a 1) em qualquer feriado.
Se estiver errado: baixo (priv.fracao_util em supabase/migrations/20261213000164_meio_expediente.sql).
Arquivos: supabase/migrations/20261213000163_feriado_empresa_tipo.sql, supabase/migrations/20261213000164_meio_expediente.sql, web/src/lib/feriados.ts, web/src/paginas/Cadastros.tsx, web/src/lib/planejamento.ts, web/src/componentes/MetaDoMes.tsx
Situação: aguardando Thábata

## D-179 · B · 2026-12-13 · U50 Meta sem digitar todo mês
Dúvida: qual "custo do mês anterior" vale sem mês fechado, e a retirada sugerida entra na meta se nenhum sócio tiver retirada padrão?
Escolhi: o último custo por dia útil digitado em qualquer mês antes deste (o mais recente), não só o mês imediatamente anterior. Retirada vazia = soma da retirada padrão dos sócios ativos; sem sócio ativo com retirada, conta 0 e a tela pede para digitar. O que o Carlos digita no mês sempre ganha; a meta própria continua por cima. A tela mostra de onde veio cada valor e a conta por extenso ("custo R$ × N dias úteis + retirada = meta").
Alternativa: só o mês imediatamente anterior; sem retirada = sem meta calculada.
Se estiver errado: baixo (meta_mes_acompanhamento em supabase/migrations/20261213000162_meta_sem_digitar.sql).
Arquivos: supabase/migrations/20261213000162_meta_sem_digitar.sql, web/src/lib/meta.ts, web/src/componentes/MetaDoMes.tsx
Situação: aguardando Thábata

## D-178 · B · 2026-12-13 · U49 Anotação fixa do pet pela equipe
Dúvida: com o Problema marcado, o recado entra sozinho como anotação fixa do pet?
Escolhi: não. O campo "Anotar para as próximas vezes" abre vazio, com o recado como sugestão (aparece apagado dentro do campo) e o botão "Usar o recado"; só vira anotação se a equipe tocar ou escrever. Recados de problema costumam ser do dia ("cliente não estava") e não do pet. Anotação vazia é recusada pelo banco; reenvio da fila ou anotação mais antiga que a gravada não muda nada. Na ficha do pet o Carlos vê a anotação com "Copiar para as observações" e "Apagar anotação" (valem ao salvar).
Alternativa: o campo já vir preenchido com o recado (a equipe apaga se não quiser).
Se estiver errado: baixo (só a tela de finalização em web/src/paginas/VanDia.tsx).
Arquivos: supabase/migrations/20261213000161_nota_equipe_pet.sql, web/src/paginas/VanDia.tsx, web/src/componentes/PetForm.tsx
Situação: aguardando Thábata

## D-177 · B · 2026-12-13 · U48 "Pode mandar descer"
Dúvida: detalhes não ditos do botão e do alerta.
Escolhi: o botão aparece antes do "No local" em atendimento não cancelado e não finalizado; depois do envio a van vê "avisado às 10:32" e o botão volta depois de 15 min (o banco aceita o toque repetido, mas só gera aviso novo depois de 15 min). No Planejamento, o alerta amarelo "Pode mandar descer · 10:32" fica até a van tocar "No local". "Demora para descer" fica na ficha do cliente (junto do recado para a equipe) e é gravado à parte do salvar_cliente, por update direto; a van vê "Costuma demorar para descer" no card. A mudança de mandar_descer_em entra no log de alterações (não é escondida como as horas do toque).
Alternativa: o alerta sumir sozinho depois de um tempo; levar demora_descer para dentro do salvar_cliente.
Se estiver errado: tela (VanDia.tsx, Planejamento.tsx, lib/planejamento.ts) ou uma linha no registrar_evento; barato.
Arquivos: supabase/migrations/20261213000160_mandar_descer.sql, web/src/paginas/VanDia.tsx, web/src/lib/van.ts, web/src/lib/planejamento.ts, web/src/paginas/Planejamento.tsx, web/src/paginas/ClienteEditar.tsx, web/src/dados/clientes.ts
Situação: aguardando Thábata

## D-176 · B · 2026-12-13 · U14 Aba "Rotina" na van
Dúvida: detalhes não ditos da rotina (onde fica a aba, quem responde, o que é "atrasada" depois de um "Não fiz", quando nasce o aviso "sem resposta").
Escolhi: "Rotina" como aba própria no menu da van (Hoje, Caixa, Pedidos, Rotina, Ponto; o menu quebra linha se não couber). Quem responde é escolhido na escala de hoje (sem escala ou sem sinal, toda a equipe ativa) e vale para "Fiz" e "Não fiz". "Não fiz" não tira a tarefa da lista: ela segue atrasada até um "Fiz" ou até a próxima ocorrência; cada "Não fiz" é um aviso no sino. A tarefa tem "Começa em" também nos dias da semana (nada fica atrasado antes do cadastro). O aviso "sem resposta" nasce na rodada diária das contas a pagar (8h10 e ao abrir o Planejamento), para ocorrências dos últimos 7 dias sem nenhuma resposta, inclusive em dia sem expediente da van; resposta tardia pela fila tira esse aviso do sino. Cadastro e histórico ficam em Cadastros › Rotina das vans (histórico por tarefa, van e período).
Alternativa: Rotina dentro da aba Pedidos (como sugerido na D-175); ignorar dias sem escala no aviso "sem resposta".
Se estiver errado: tela (Layouts.tsx, VanRotina.tsx) ou um filtro em priv.gerar_avisos_rotina; barato.
Arquivos: supabase/migrations/20261213000159_rotina_van.sql, web/src/lib/rotina.ts, web/src/dados/rotina.ts, web/src/paginas/VanRotina.tsx, web/src/componentes/CadastrosRotina.tsx
Situação: aguardando Thábata

## D-175 · B · 2026-12-13 · U47 Pedidos da equipe
Dúvida: onde ficam as abas na van, quem pode pedir e detalhes do "Também precisa".
Escolhi: uma aba "Pedidos" no menu da van (ao lado de Hoje e Caixa), com Reposição e Reparos dentro dela (o menu de cima não cabe mais duas abas no celular; a "Rotina" da U14 pode seguir o mesmo caminho). Quem pede escolhe entre a escala de hoje; sem escala ou sem sinal, a lista mostra toda a equipe ativa, e o banco aceita qualquer prestador ativo da empresa (o pedido não se perde por escala desatualizada). Quem pediu não reforça o próprio pedido e cada pessoa reforça uma vez só. Pedido apagado tira também o aviso do sino; "OK, resolvido" resolve o aviso junto. O relatório filtra pela data do pedido; "Dias até resolver" conta dias corridos.
Alternativa: Reposição e Reparos como duas abas próprias no menu da van; banco exigir a escala do dia.
Se estiver errado: só tela (Layouts.tsx, VanPedidos.tsx) ou uma linha na função; barato.
Arquivos: supabase/migrations/20261213000158_pedidos_equipe.sql, web/src/paginas/VanPedidos.tsx, web/src/paginas/PedidosEquipe.tsx, web/src/lib/pedidosEquipe.ts, web/src/dados/pedidosEquipe.ts
Situação: aguardando Thábata

## D-174 · B · 2026-12-13 · U46 Anexar o cupom depois
Dúvida: como mostrar e o que fazer nos casos não ditos.
Escolhi: seção "Gastos sem cupom" no fim da tela Caixa da van (aparece mesmo com o caixa de hoje fechado ou ainda não aberto, porque os gastos podem ser de dias anteriores); "📷 Anexar cupom" abre o botão grande da foto e depois "Guardar foto" (dois toques, para conferir a miniatura). O "7 dias" conta pelo dia do caixa (igual ao limite de lançamento atrasado). Reenvio reconhecido pelo id da ação guardado no gasto (`movimento_caixa.cupom_acao_id`). Se o Storage recusar a foto de vez, a ação aparece em "Não aceitas" e o gasto continua na lista para tentar de novo.
Alternativa: um toque só (abrir a câmera direto no "Anexar cupom"); contar 7 dias pela hora do celular.
Se estiver errado: só tela (VanCaixa.tsx) e a regra dos 7 dias na função; barato.
Arquivos: supabase/migrations/20261213000157_anexar_cupom.sql, web/src/paginas/VanCaixa.tsx, web/src/dados/caixa.ts
Situação: aguardando Thábata

## D-173 · B · 2026-12-12 · U34 Recibo de distribuição (formato)
Dúvida: biblioteca de PDF, tamanho da página e o texto por extenso.
Escolhi: PDF de texto montado no próprio código (Helvetica, A4, sem dependência nova; abre e assina no gov.br como qualquer PDF); arquivo `recibo-012-2026-11-nome.pdf`. Extenso no padrão da língua, sem a vírgula depois de "mil" que aparece no modelo antigo. Endereço em até duas linhas, centralizado como no modelo. Data = último dia do mês da competência.
Alternativa: biblioteca jsPDF; tamanho carta como o modelo; manter a vírgula.
Se estiver errado: ajuste em `web/src/lib/reciboDistribuicao.ts` ou `extenso.ts`.
Arquivos: web/src/lib/pdfSimples.ts, web/src/lib/reciboDistribuicao.ts, web/src/lib/extenso.ts
Situação: aguardando Thábata

## D-171 · B · 2026-12-12 · U39 Nome do fornecedor pelo CNPJ
Dúvida: como sugerir o nome sem atropelar o que a pessoa digitou, e na fatura (onde o fornecedor novo já nasce com um nome).
Escolhi: no cadastro, o nome sugerido entra só se o Nome está vazio (ou ainda é a sugestão anterior); na fatura, aparece "Nome pelo CNPJ: X" com o botão "Usar este nome", que troca o nome em todas as linhas e partes. O nome vem como a Receita devolve (geralmente em maiúsculas). Consulta com limite de 6 s e guardada na memória da página. Não há CSP no `_headers`, então nada a liberar.
Alternativa: trocar o nome sozinho também na fatura; converter para "Primeira Maiúscula".
Se estiver errado: ajuste pequeno em `web/src/lib/consultaCnpj.ts` e nos dois pontos de uso.
Arquivos: web/src/lib/consultaCnpj.ts, web/src/componentes/CadastrosContas.tsx, web/src/paginas/FaturaCartao.tsx
Situação: aguardando Thábata

## D-170 · B · 2026-12-12 · U38 Sugestão do cliente pelo Pix
Dúvida: como sugerir o cliente e quando lembrar o pagador.
Escolhi: sugere pela regra do pagador (CPF/CNPJ + nome do Pix); sem regra, pelo nome do Pix igual (sem acento e sem maiúsculas) ao nome de um contato que paga ou do próprio cliente, só quando um cliente ativo bate. Lembra o pagador quando a entrada vai para um cliente só (depósito dividido entre vários não ensina). Não dá baixa sozinho na importação: o Carlos confirma.
Alternativa: comparar só o começo do nome (o banco às vezes corta); dar baixa sozinho quando a regra existe.
Se estiver errado: barato (priv.extrato_cliente_sugerido).
Arquivos: supabase/migrations/20261212000154_baixa_pelo_extrato.sql
Situação: aguardando Thábata

## D-168 · B · 2026-12-12 · U37 Saque com destino: NF e o que é saque
Dúvida: como reconhecer a linha de saque e se ela fica "sem NF".
Escolhi: é saque a saída cujo histórico começa com "SAQUE". O tipo e a NF da linha não mudaram: se o tipo for "outra saída" sem NF, continua pedindo justificativa (ex.: "dinheiro para o caixa"). A soma dos destinos não precisa bater para salvar (dá para salvar aos poucos); a diferença aparece na conferência.
Alternativa: dispensar a NF quando os destinos cobrem o saque.
Se estiver errado: barato (regra em priv.extrato_pendente).
Arquivos: supabase/migrations/20261212000153_saque_destino.sql
Situação: aguardando Thábata

## D-164 · B · 2026-12-12 · U31 Saldo do giro pelo extrato
Dúvida: qual linha dá o saldo e quando o extrato "cobre" o dia.
Escolhi: o Saldo da última linha com **data de lançamento** até o dia (o Saldo da Caixa anda na ordem do lançamento, então é o saldo real do banco naquele dia). O extrato vale quando cada conta (as ativas e as que têm linha no mês) tem ao menos uma linha lançada no mês do dia, até o dia, e essa última linha tem Saldo; senão o giro usa o saldo digitado. Com extrato, a tela mostra "saldo do extrato de DD/MM" no lugar do campo (no Fechamento e no cartão do giro); no giro do dia o campo continua e só vale sem extrato. O saldo digitado não é apagado.
Alternativa: pela data do movimento; exigir uma linha depois do dia para ter certeza de que o extrato chegou até ele.
Se estiver errado: só a função priv.saldo_extrato (baixo).
Arquivos: supabase/migrations/20261212000145_saldo_pelo_extrato.sql, web/src/componentes/SaldoConta.tsx, web/src/componentes/GiroNoDia.tsx
Situação: aguardando Thábata

## D-163 · B · 2026-12-12 · U32 Contas bancárias da empresa
Dúvida: detalhes não ditos do cadastro de contas.
Escolhi: cada empresa começa com a conta "Conta da empresa" (banco Caixa, agência e conta em branco para o Carlos completar); o cadastro fica no fim da tela Extrato do banco ("Contas bancárias", abre ao tocar); a escolha da conta só aparece com mais de uma (vem a primeira ativa); a planilha do contador sai por conta ("Extratos 2026 Inter.xlsx" quando há mais de uma); o cartão escolhe a conta numa lista ao lado dele em Fatura do cartão › Cartões (o que já existia ficou na conta inicial; "Sem conta" é possível). Importar ou apagar sem dizer a conta, com mais de uma ativa, é recusado.
Alternativa: tela própria de contas; mostrar todas as contas juntas no extrato.
Se estiver errado: só tela e textos (baixo).
Arquivos: supabase/migrations/20261212000144_contas_bancarias.sql, web/src/componentes/ContasBancarias.tsx, web/src/paginas/ExtratoBanco.tsx, web/src/componentes/CartoesEmpresa.tsx
Situação: aguardando Thábata

## D-161 · B · 2026-12-12 · Desembolo e Corte de unhas sem comissão
Dúvida: a Thábata pediu (11/12) os serviços desembolo e corte de unhas. Não disse se geram comissão.
Escolhi: os dois entram sem preço (o Carlos preenche na tela de Preços) e sem comissão ligada, como a tosa higiênica.
Alternativa: criar comissões para eles (o Carlos também pode criar pela tela de Preços).
Se estiver errado: o Carlos liga uma comissão ao serviço na tela de Preços.
Arquivos: supabase/migrations/20261212000142_desembolo_unhas.sql, supabase/seed.sql
Situação: aguardando Thábata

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

## D-166 · B · 2026-12-12 · U36 CNPJ do prestador (detalhes)
Dúvida: detalhes que a tarefa não dizia.
Escolhi: o CNPJ vale também para prestador inativo (o Pix pode ser de uma semana antiga); se o mesmo CNPJ estiver num fornecedor e num prestador, a linha entra como prestador; o CNPJ aparece no cadastro do prestador logo abaixo da chave Pix, como "CNPJ (MEI)".
Alternativa: só prestador ativo; fornecedor antes do prestador.
Se estiver errado: troca simples em `priv.extrato_tipo` (migration nova).
Arquivos: supabase/migrations/20261212000147_cnpj_prestador.sql, web/src/paginas/PrestadorEditar.tsx
Situação: aguardando Thábata

## D-165 · B · 2026-12-12 · U33 Sócios com pró-labore próprio (detalhes)
Dúvida: detalhes que a tarefa não dizia.
Escolhi: (1) quando o resultado do mês é menor que a soma das retiradas padrão, a sugestão de cada sócio é proporcional à retirada padrão dele (padrões 750 e 250, resultado 800 → 600 e 200); (2) o mês conta como confirmado (Capital Pet, fluxo de caixa, resultado por van) assim que o primeiro sócio é confirmado, somando só os confirmados; a tela diz quantos faltam; (3) o que estava na retirada padrão antiga virou um sócio chamado "Sócio" (sem CPF; o Carlos troca o nome e põe o CPF) e as retiradas já confirmadas passaram para ele; a tabela antiga saiu; (4) CPF do sócio é opcional (sem CPF o extrato só o reconhece pela regra aprendida); no extrato, o CPF mascarado da Caixa (***.456.789-**) é conferido pelos 6 dígitos visíveis e só vale se bater com um sócio ativo só; a regra da pessoa, quando existe e não é "sócio", vale mais que o CPF; (5) sócio inativo não recebe sugestão e só aparece nos meses em que tem retirada; (6) "Peguei isso" de uma vez só para um sócio ativo continua funcionando.
Alternativa: (1) dividir igual entre os sócios; (2) só contar o mês quando todos confirmarem.
Se estiver errado: troca simples em `priv.retirada_socios` e `confirmar_retirada_socio` (migration nova).
Arquivos: supabase/migrations/20261212000146_socios.sql, web/src/paginas/Cadastros.tsx, web/src/componentes/RetiradaSocio.tsx
Situação: aguardando Thábata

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
