# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-129.

## Nível A

## D-128 · A · 2026-12-04 · U15 Excluir na fase de testes
Dúvida: o pedido ("tudo que pode ser criado/lançado") não diz o que fazer com o que não pode sair sem quebrar o sistema, nem como abrir as travas que impedem apagar.
Escolhi: lista branca = toda tabela do banco menos empresa, usuario (acessos de login) e log_alteracao (o teste 087 obriga toda tabela nova, ex.: multas do U10, a entrar na lista). Se a exclusão alcança um acesso de login (ex.: excluir a Van 1, que tem o acesso "VAN 01"), recusa com a mensagem "troque a van do acesso antes"; a categoria fixa DAS também não sai. As travas de mês fechado e do vale do caixa abrem só dentro das funções de exclusão (variável local da transação + empresa em modo_teste + administrador); fora disso nada mudou. A escala apagada pela fase de testes não recalcula comissão linha a linha: a função recalcula no fim, para as vans e dias que sobraram, sem aviso no sino. Fotos de gasto no Storage não são apagadas junto (só a linha). Avisos ligados a um atendimento apagado ficam, sem o atendimento (a regra do banco já era essa). Empresas novas também começam em fase de testes.
Alternativa: apagar também o acesso de login da van; ou apagar as fotos do Storage.
Se estiver errado: trocar é uma migration pequena na função priv.mt_expandir (barato).
Arquivos: supabase/migrations/20261204000099_modo_teste_excluir.sql, supabase/tests/database/087_modo_teste_excluir.test.sql
Situação: aguardando Thábata

## Nível B

## D-129 · B · 2026-12-04 · U15 Tela "Fase de testes"
Dúvida: onde fica a tela e o que conta como "lançamento" no "Apagar todos os lançamentos".
Escolhi: tela própria (/admin/fase-de-testes) com atalho no fim de Cadastros (não no menu), que some quando a fase acaba. Lançamentos = atendimentos (com serviços, valores, registros da van, correções e comissões), pedidos a encaixar, disponibilidade, escala, caixas e movimentos, ponto, faturas, ajustes, pagamentos, despesas e receitas, vales, semanas de pagamento, movimentos da reserva, fechamentos de mês e avisos. Ficam: clientes, contatos, pets, condomínios, prestadores e valores, vans, serviços, tabelas e preços, tipos de comissão, categorias, espécies, raças, feriados, agenda fixa e reservas. A confirmação aceita APAGAR/ENCERRAR em maiúsculas ou minúsculas.
Alternativa: item no menu; agenda fixa também como lançamento.
Se estiver errado: mudar a coluna lancamento em priv.modo_teste_tipo (uma linha de migration).
Arquivos: web/src/paginas/FaseTestes.tsx, web/src/dados/faseTestes.ts, web/src/paginas/Cadastros.tsx
Situação: aguardando Thábata

## Resolvidas

