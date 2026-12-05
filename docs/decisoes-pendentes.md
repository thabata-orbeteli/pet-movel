# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-137.

## Nível A

## Nível B

## D-137 · B · 2026-12-05 · U16 Fase de testes apaga as fotos
Dúvida: como devolver as fotos e o que fazer quando uma foto não sai do Storage.
Escolhi: `previa_exclusao`, `excluir_registro` e `apagar_lancamentos` devolvem o mesmo formato (por tipo de registro: quantidade, bucket e caminhos das fotos); o banco apaga as linhas e o front tira as fotos logo depois, 100 por chamada. Foto que não sai (erro ou sem permissão) não desfaz a exclusão: a tela diz "Excluído: … e N fotos" e avisa "N fotos não saíram do armazenamento". Só entram caminhos dentro da pasta da empresa. Política de DELETE no Storage (`cupons` e `multas`): administrador, pasta da própria empresa, empresa em fase de testes.
Alternativa: apagar as fotos no próprio banco (direto em storage.objects deixa o arquivo órfão no disco do Storage; o Supabase recomenda a API), ou desfazer a exclusão quando a foto não sai (exclusão e Storage não ficam numa transação só).
Se estiver errado: só a tela e o texto mudam; as fotos que ficarem órfãs podem ser apagadas à mão no painel do Supabase.
Arquivos: supabase/migrations/20261205000106_modo_teste_fotos.sql, web/src/lib/fotosFaseTestes.ts, web/src/dados/faseTestes.ts, web/src/paginas/FaseTestes.tsx
Situação: aguardando Thábata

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

## D-131 · B · 2026-12-04 · U10 Tela das multas
Dúvida: onde ficam as multas e o que dá para fazer com elas.
Escolhi: em Cadastros → Vans, botão "Multas" em cada van abre a lista (mais recentes primeiro) com "+ Multa", "Marcar como paga" (paga hoje), "Desmarcar paga" e "Ver foto". O vencimento do licenciamento fica no formulário da van e aparece na linha dela. Foto do auto opcional, reduzida como a do cupom, no bucket privado "multas" (só o administrador grava e lê). Sem editar nem apagar multa por enquanto (na fase de testes, a tela "Fase de testes" apaga; a multa é lançamento).
Alternativa: tela própria "Multas" no menu; editar multa.
Se estiver errado: componente web/src/componentes/MultasVan.tsx (barato).
Arquivos: web/src/componentes/MultasVan.tsx, web/src/paginas/Cadastros.tsx, web/src/dados/cadastros.ts
Situação: aguardando Thábata

## Resolvidas

