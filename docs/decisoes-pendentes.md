# Decisões para a Thábata revisar

Cada decisão tomada sem você vem para cá. Nível **A** (estrutural ou bloqueante) fica no topo; **B** (reversível) embaixo.

Para responder, escreva na linha "Situação": `aprovada` ou `trocar por: …`. A próxima sessão aplica.

Decisão respondida sai deste arquivo (fica no histórico do git; a regra vai para `docs/requisitos.md`). Último número usado: D-192.

## Nível A

## Nível B

## D-190 · B · 2026-12-14 · U43 Trava do empresa_id
Dúvida: `log_alteracao` (auditoria) tem `empresa_id` que pode ficar nulo (scripts e alterações na própria tabela `empresa`); o teste novo exige `not null` em toda tabela.
Escolhi: deixar `log_alteracao` como exceção escrita no teste, com o motivo (RLS dela já filtra pela empresa). O guia `docs/nova-empresa.md` manda uma instalação separada por empresa e uma cópia do seed sem os dados da Studio (fora do repositório).
Alternativa: preencher o `empresa_id` da auditoria sempre e torná-lo `not null` (mexe no gatilho de auditoria de todas as tabelas).
Se estiver errado: migration que preenche o nulo e põe `not null`, e tirar a exceção do teste.
Arquivos: supabase/tests/database/132_empresa_id_rls.test.sql, docs/nova-empresa.md
Situação: aguardando Thábata

## D-188 · B · 2026-12-13 · U59 Preços próprios com várias datas
Dúvida: como guardar o valor de antes da primeira data, e qual valor serve de base para um reajuste quando já há outro marcado.
Escolhi: tabela `preco_cliente_vigencia` só com os valores a partir de uma data; o valor de antes da primeira continua em `preco_cliente.valor` (evita uma "data inicial" inventada e não mexe no cadastro de preço novo). O reajuste usa como base o valor que vale no dia anterior à data escolhida (reajustes em datas diferentes se somam; refazer a mesma data parte do valor de antes dela). Na ficha, "O de hoje" muda o valor em vigor hoje (a última data que já chegou ou, sem ela, o valor inicial); só datas futuras têm "apagar". As vigências passadas ficam guardadas (servem a atendimentos abertos antes delas).
Alternativa: copiar o valor de hoje como vigência inicial com uma data antiga e deixar `preco_cliente.valor` sem uso; base do reajuste = valor de hoje.
Se estiver errado: baixo (migration que move o valor para uma vigência; mudar uma linha em reajustar_precos_proprios).
Arquivos: supabase/migrations/20261213000170_preco_cliente_vigencia.sql, web/src/componentes/PrecosCliente.tsx, web/src/lib/precos.ts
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

## D-161 · B · 2026-12-12 · Desembolo e Corte de unhas sem comissão
Dúvida: a Thábata pediu (11/12) os serviços desembolo e corte de unhas. Não disse se geram comissão.
Escolhi: os dois entram sem preço (o Carlos preenche na tela de Preços) e sem comissão ligada, como a tosa higiênica.
Alternativa: criar comissões para eles (o Carlos também pode criar pela tela de Preços).
Se estiver errado: o Carlos liga uma comissão ao serviço na tela de Preços.
Arquivos: supabase/migrations/20261212000142_desembolo_unhas.sql, supabase/seed.sql
Situação: aguardando Thábata

## D-153 · B · 2026-12-10 · U21 Lista suspensa sempre que possível
Dúvida: quais escolhas em botão viram lista e quais ficam.
Escolhi: viraram lista suspensa porte e sexo do pet (sexo vazio = "não informado"), espécie e porte-padrão da raça em Preços (vazio = "no pet"), forma de cobrança do cliente, tipo (despesa/receita) e divisão em Despesas, forma de pagamento do prestador, abrangência do feriado, "onde a categoria aparece" e "Como encaixar" (A encaixar). Ficaram em botão: abas (Mês/Previsão), filtros (Fechamento), o dia no calendário do prestador, o "principal" de cada contato (marca uma linha) e tudo do app da van. Em Acessos, o perfil já vem do botão "+ Novo administrador / + Novo login de van" (ação), então não mudou.
Alternativa: manter em botão as listas de 2 opções (cobrança, tipo, Como encaixar), que são um toque só.
Se estiver errado: voltar o componente de cada tela (um bloco cada).
Arquivos: web/src/componentes/PetForm.tsx, web/src/paginas/{Precos,ClienteEditar,Despesas,PrestadorEditar,Cadastros,AEncaixar}.tsx
Situação: aguardando Thábata

## D-166 · B · 2026-12-12 · U36 CNPJ do prestador (detalhes)
Dúvida: detalhes que a tarefa não dizia.
Escolhi: o CNPJ vale também para prestador inativo (o Pix pode ser de uma semana antiga); se o mesmo CNPJ estiver num fornecedor e num prestador, a linha entra como prestador; o CNPJ aparece no cadastro do prestador logo abaixo da chave Pix, como "CNPJ (MEI)".
Alternativa: só prestador ativo; fornecedor antes do prestador.
Se estiver errado: troca simples em `priv.extrato_tipo` (migration nova).
Arquivos: supabase/migrations/20261212000147_cnpj_prestador.sql, web/src/paginas/PrestadorEditar.tsx
Situação: aguardando Thábata

## Resolvidas


