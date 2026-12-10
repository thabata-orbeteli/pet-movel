# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-148.

## Nível A

## D-148 · A · 2026-12-09 · U27 Retirada do sócio e Capital Pet (dinheiro)
Dúvida: detalhes não ditos da retirada.
Escolhi: (1) retirada padrão e pró-labore numa tabela só do administrador (`retirada_config`), editada em Cadastros › Retirada do sócio, e não na tabela da empresa, que a equipe da van lê. (2) Sem retirada padrão, não há sugestão: o Carlos digita o valor. (3) Pró-labore = o fixo, ou o valor retirado se for menor; distribuição = o resto; os dois ficam congelados na confirmação (mudar o pró-labore depois não muda meses já confirmados). (4) Confirmar de novo corrige o valor (vale a última); não se apaga a retirada; vale também em mês fechado, porque não muda o resultado das vans. (5) Capital Pet acumulado = soma dos meses com retirada confirmada (mês sem confirmação não entra). (6) A divisão pelas vans (parte de cada van ativa e sobra) aparece em Relatórios › Previsão, na seção da retirada, e não como colunas novas no "Resultado por van" da aba Mês; o centavo que sobra fica na última van. Sem nenhuma van ativa, nenhuma recebe parte. (7) No fluxo de caixa a retirada sai no mês de referência, não na data em que o Carlos confirmou.
Alternativa: (6) colunas "Retirada" e "Sobra" no Resultado por van da aba Mês; (7) pela data da confirmação.
Se estiver errado: (1) a (5) e (7) são uma migration nova pequena; (6) é só tela (`web/src/paginas/Relatorios.tsx`, chamando `retirada_mes_resumo`).
Arquivos: supabase/migrations/20261209000125_retirada_socio.sql, web/src/componentes/RetiradaSocio.tsx, web/src/paginas/Cadastros.tsx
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
