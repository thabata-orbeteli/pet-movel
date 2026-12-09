# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-142.

## Nível A

## Nível B

## D-142 · B · 2026-12-09 · U25 Meta do mês e acompanhamento
Dúvida: detalhes não ditos da meta (custo de um mês, projeção, vans, onde fica a tela).
Escolhi: custo de um mês fechado = despesas + prestadores + rateio + DAS + reservas (a receita avulsa não abate o custo, embora o requisito diga "faturamento − resultado"); vans ativas de hoje para a meta por van; projeção = faturado dos dias antes de hoje ÷ dias úteis antes de hoje × dias úteis do mês (hoje ainda está em andamento); "meta até hoje" conta o dia de hoje; Relatórios ganhou as abas "Mês" e "Previsão"; o cartão "Ontem" no Planejamento mostra o dia anterior a hoje (não ao dia aberto) e, sem meta, um link "Definir a meta"; meta_mes entra na lista da fase de testes.
Alternativa: custo = faturamento − resultado ao pé da letra (receita avulsa baixa a meta); vans ativas em cada dia.
Se estiver errado: uma linha na função meta_mes_acompanhamento.
Arquivos: supabase/migrations/20261209000120_meta_mes.sql, web/src/componentes/MetaDoMes.tsx, web/src/componentes/CartaoOntemMeta.tsx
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
