# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-136.

## Nível A

## D-128 · A · 2026-12-04 · U15 Excluir na fase de testes
Dúvida: o pedido ("tudo que pode ser criado/lançado") não diz o que fazer com o que não pode sair sem quebrar o sistema, nem como abrir as travas que impedem apagar.
Escolhi: lista branca = toda tabela do banco menos empresa, usuario (acessos de login) e log_alteracao (o teste 087 obriga toda tabela nova, ex.: multas do U10, a entrar na lista). Se a exclusão alcança um acesso de login (ex.: excluir a Van 1, que tem o acesso "VAN 01"), recusa com a mensagem "troque a van do acesso antes"; a categoria fixa DAS também não sai. As travas de mês fechado e do vale do caixa abrem só dentro das funções de exclusão (variável local da transação + empresa em modo_teste + administrador); fora disso nada mudou. A escala apagada pela fase de testes não recalcula comissão linha a linha: a função recalcula no fim, para as vans e dias que sobraram, sem aviso no sino. Fotos de gasto no Storage não são apagadas junto (só a linha). Avisos ligados a um atendimento apagado ficam, sem o atendimento (a regra do banco já era essa). Empresas novas também começam em fase de testes.
Alternativa: apagar também o acesso de login da van; ou apagar as fotos do Storage.
Se estiver errado: trocar é uma migration pequena na função priv.mt_expandir (barato).
Arquivos: supabase/migrations/20261204000099_modo_teste_excluir.sql, supabase/tests/database/087_modo_teste_excluir.test.sql
Situação: aguardando Thábata

## Nível B

## D-136 · B · 2026-12-04 · U13 Pedir zona azul
Dúvida: forma de guardar o pedido e casos não descritos (atendimento de outro dia, cancelado, finalizado).
Escolhi: função nova pedir_zona_azul(id, atendimento, hora); o pedido é o próprio aviso do sino (tipo "zona_azul", id gerado no celular), sem tabela nem tipo novo. Só atendimento de hoje, da própria van, não cancelado (pedido guardado sem sinal que chegar depois da meia-noite fica "não aceito"). Os 30 min contam pela hora de chegada no banco. O botão some depois do Finalizado. O texto usa a hora do toque (ou a do servidor, se a do celular estiver no futuro). O Carlos não pede pelo administrador.
Alternativa: guardar como evento do atendimento (novo valor no tipo_evento) para entrar nos relatórios.
Se estiver errado: barato (uma migration trocando a função; os avisos antigos ficam).
Arquivos: supabase/migrations/20261204000105_pedir_zona_azul.sql, supabase/tests/database/091_pedir_zona_azul.test.sql, web/src/paginas/VanDia.tsx
Situação: aguardando Thábata

## D-134 · B · 2026-12-04 · U12 Caixa da van: teto do "Carlos deixou" pela van
Dúvida: o pedido não diz se a van pode registrar qualquer valor como dinheiro deixado pelo Carlos (um erro de digitação, R$ 5.000 em vez de R$ 50, aumenta o saldo e passa para o dia seguinte).
Escolhi: a van registra até R$ 1.000 por dia, somando o que ela mesma registrou no caixa do dia (o que o Carlos lança não conta nesse teto); acima disso, o banco recusa ("acima disso, o Carlos lança") e a ação vai para "Não aceitas". O Carlos lança sem teto em Caixas do dia. Pela van, mesmas regras do gasto: até 7 dias atrás e, com o caixa já fechado, fica guardado fora do saldo com aviso ao Carlos. Quando a van registra com o caixa aberto, o Carlos não recebe aviso no sino (vê na lista de Caixas do dia).
Alternativa: sem teto; ou teto por lançamento; ou aviso ao Carlos a cada registro da van.
Se estiver errado: troca de um número (ou de uma condição) na função registrar_dinheiro_carlos e na constante CARLOS_MAXIMO_VAN da tela (barato).
Arquivos: supabase/migrations/20261204000104_dinheiro_do_carlos.sql, web/src/paginas/VanCaixa.tsx
Situação: aguardando Thábata

## D-135 · B · 2026-12-04 · U12 "Carlos deixou" em Caixas do dia
Dúvida: como o Carlos lança o dinheiro que deixou, e o que fazer com caixa fechado ou ainda não aberto.
Escolhi: botão "+ Carlos deixou" em cada van de Caixas do dia (valor e observação opcional), no dia escolhido na tela (até hoje). Van sem caixa no dia: o caixa abre com o que sobrou no anterior e recebe o lançamento. Caixa fechado: o botão some e o banco recusa ("reabra o caixa antes de lançar"). Na lista e no resumo aparece como "Carlos deixou", com sinal de +. Não entra no resultado, nas faturas nem no fluxo de caixa.
Alternativa: lançar também em caixa fechado (guardado à parte, como o da van).
Se estiver errado: ajuste pequeno em lancar_dinheiro_carlos e na tela (barato).
Arquivos: supabase/migrations/20261204000104_dinheiro_do_carlos.sql, web/src/paginas/CaixasDoDia.tsx
Situação: aguardando Thábata

## D-133 · B · 2026-12-04 · U11 Relatório "Multas × motorista"
Dúvida: o pedido não diz quando a multa conta como vencida, o que mostrar com dois motoristas no dia ou só parte da escala, nem a ordem.
Escolhi: vencida = não paga e vencimento antes de hoje (no dia do vencimento ainda é "em aberto", embora o sino já avise). Dois motoristas na escala da van no dia: "Rui e Zeca"; profissional = todos os não motoristas ("Angela e José"). Cada coluna sem ninguém daquela função mostra "ninguém na escala" (escala só com motorista: profissional = "ninguém na escala"). Ordem pela data e hora da infração. A tela mostra "Paga em DD/MM/AAAA"; a planilha tem a coluna "Pago em". O arquivo sai como "Relatório Multas motorista <mês>.xlsx" (o "×" cai no nome do arquivo).
Alternativa: contar o dia do vencimento como vencida; ordenar por van.
Se estiver errado: troca de uma linha na função relatorio_multas (barato).
Arquivos: supabase/migrations/20261204000102_relatorio_multas.sql, web/src/paginas/Relatorios.tsx, web/src/lib/relatorios.ts
Situação: aguardando Thábata

## D-129 · B · 2026-12-04 · U15 Tela "Fase de testes"
Dúvida: onde fica a tela e o que conta como "lançamento" no "Apagar todos os lançamentos".
Escolhi: tela própria (/admin/fase-de-testes) com atalho no fim de Cadastros (não no menu), que some quando a fase acaba. Lançamentos = atendimentos (com serviços, valores, registros da van, correções e comissões), pedidos a encaixar, disponibilidade, escala, caixas e movimentos, ponto, faturas, ajustes, pagamentos, despesas e receitas, vales, semanas de pagamento, movimentos da reserva, fechamentos de mês e avisos. Ficam: clientes, contatos, pets, condomínios, prestadores e valores, vans, serviços, tabelas e preços, tipos de comissão, categorias, espécies, raças, feriados, agenda fixa e reservas. A confirmação aceita APAGAR/ENCERRAR em maiúsculas ou minúsculas.
Alternativa: item no menu; agenda fixa também como lançamento.
Se estiver errado: mudar a coluna lancamento em priv.modo_teste_tipo (uma linha de migration).
Arquivos: web/src/paginas/FaseTestes.tsx, web/src/dados/faseTestes.ts, web/src/paginas/Cadastros.tsx
Situação: aguardando Thábata

## D-130 · B · 2026-12-04 · U10 Avisos de licenciamento e multas
Dúvida: como gerar os avisos sem duplicar e o que fazer com marco que já passou quando o vencimento é cadastrado tarde.
Escolhi: função gerar_avisos_vans(), chamada pelo sino do Planejamento ao abrir e todo dia às 8h05 pelo pg_cron (se houver). Um aviso por marco (licenciamento: 30 e 7 dias antes; multa não paga: 7 dias antes e no dia), guardado no banco com índice único. Marco atrasado não gera os anteriores: cadastrou a 5 dias do vencimento, nasce só o de 7 dias; vencido também avisa ("venceu em …"). Renovou o licenciamento (data nova): os marcos voltam a valer para a nova data. Multa marcada como paga tira os avisos dela do sino; "Desmarcar paga" não traz de volta os avisos que já nasceram. Van desativada não recebe aviso de licenciamento.
Alternativa: gerar os marcos atrasados também; ou um aviso por dia até pagar.
Se estiver errado: mudar a função priv.gerar_avisos_vans numa migration nova (barato).
Arquivos: supabase/migrations/20261204000100_multas_licenciamento.sql, supabase/tests/database/088_multas_licenciamento.test.sql, web/src/paginas/Planejamento.tsx
Situação: aguardando Thábata

## D-131 · B · 2026-12-04 · U10 Tela das multas
Dúvida: onde ficam as multas e o que dá para fazer com elas.
Escolhi: em Cadastros → Vans, botão "Multas" em cada van abre a lista (mais recentes primeiro) com "+ Multa", "Marcar como paga" (paga hoje), "Desmarcar paga" e "Ver foto". O vencimento do licenciamento fica no formulário da van e aparece na linha dela. Foto do auto opcional, reduzida como a do cupom, no bucket privado "multas" (só o administrador grava e lê). Sem editar nem apagar multa por enquanto (na fase de testes, a tela "Fase de testes" apaga; a multa é lançamento).
Alternativa: tela própria "Multas" no menu; editar multa.
Se estiver errado: componente web/src/componentes/MultasVan.tsx (barato).
Arquivos: web/src/componentes/MultasVan.tsx, web/src/paginas/Cadastros.tsx, web/src/dados/cadastros.ts
Situação: aguardando Thábata

## Resolvidas

## D-132 · B · 2026-12-04 · U15 Exclusão em mês fechado não refaz o resumo do mês
Dúvida: excluir pet ou serviço com atendimento em mês já fechado recalcula a fatura, mas o resumo guardado em mes_financeiro (e por van) não é refeito.
Escolhi: deixar assim na fase de testes (limitação baixa: só dados de teste, e reabrir/fechar o mês refaz o resumo). Ajuste, fatura e vale do caixa excluídos já refazem fatura, saldos e situação (migration 0101).
Alternativa: refazer o resumo do mês fechado dentro da exclusão.
Se estiver errado: uma migration em priv.mt_apagar chamando o recálculo do fechamento para os meses fechados afetados (barato).
Arquivos: supabase/migrations/20261204000101_modo_teste_excluir_correcoes.sql
Situação: aguardando Thábata
