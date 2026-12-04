# T83 · Revisão final contra `docs/requisitos.md`

Data: 04/12/2026 · commit revisado: `5f977d0` (main = origin/main) · nenhum arquivo do repositório foi alterado.

## 0. Resumo

O sistema cobre quase todo o requisito. Faltam para o uso real: **um defeito que quebra a tela "Enviar cobranças" no Supabase de verdade e deixa o GitHub Actions vermelho há 25 commits** (A1), **uma tela que não existe** (fluxo de caixa, A2), **um cadastro que não tem efeito** (G por padrão do pet, A3) e o que depende da Thábata e do Carlos: publicar, 12 decisões nível A sem resposta, preços reais (hoje a tabela está vazia) e os dados do Pet Control (T39).

### O que rodei

| Verificação | Resultado |
| --- | --- |
| `scripts/banco_local/testar.sh` | 68 arquivos, 1.248 testes, todos passam |
| `cd web && npm test` | 64 arquivos, 480 testes, todos passam |
| `cd web && npm run build` | passa (PWA gerado; aviso de pacote > 500 kB) |
| `python3 -m unittest discover scripts/testes` | 57 testes, todos passam |
| GitHub Actions, workflow "Testes" na `main` | **falha** desde o commit "R67: texto da cobrança" (25 execuções seguidas); job "Banco", passo "Consultas do front no PostgREST (fumaça)". Jobs "Front" e "Scripts" passam |
| Banco temporário: RLS, políticas, permissões de `anon` e `authenticated` | 50 tabelas, todas com RLS, `empresa_id` (menos `empresa`) e gatilho de auditoria (menos `log_alteracao`); `anon` não lê tabela nenhuma e só executa `fatura_publica` |
| Simulação de 100 atendimentos completos (4 toques, 2 serviços) | 12,6 KB por atendimento, 76% em `log_alteracao` (base da estimativa da seção 5) |

Não verifiquei: nada no Supabase online nem no Cloudflare (ainda não publicados; "Publicar banco" só tem execuções puladas); telas em celular de verdade (roteiros 7, 8 e 8b de `docs/publicacao.md` são da Thábata).

---

## 1. Seção por seção

### Objetivo e Princípios

| Princípio | Situação |
| --- | --- |
| Tudo num lugar só | Implementado: 22 rotas de admin, 3 da van e a fatura pública (`web/src/App.tsx`). |
| O Carlos controla agenda e cadastros | Implementado no banco: van só tem `SELECT` em `atendimento`, `atendimento_item`, `cliente`, `pet`, `condominio`, `escala`, `caixa_van`, `movimento_caixa` e listas (políticas `van_le`/`empresa_le`); grava só por função (`registrar_evento`, `finalizar_atendimento`, `confirmar_escala`, caixa, ponto). |
| "tudo que puder vir de outra fonte (planilhas, Pet Control, agenda do celular, CEP) é importado" | AGENDA (`scripts/migrar_agenda.py`), contatos (`scripts/importar_contatos.py`) e CEP (`web/src/lib/viacep.ts`) feitos. **Falta o Pet Control:** `scripts/migrar_petcontrol.py` não existe (T39 bloqueada). |
| "Lista suspensa com busca em toda opção que vem de cadastro ou lista fixa (… espécie, porte, … cidade)" | Nenhum `<select>` nativo no front; `ListaBusca` em 20 arquivos. **Diverge:** cidade do cliente e do condomínio é texto livre (`ClienteEditar.tsx:262`, `CondominioForm.tsx:82`); porte, sexo, espécie (na tela de Preços), forma de cobrança e forma de pagamento são botões de escolha (telas aprovadas em bloco nas D-006 a D-009). Ver A9. |
| Ninguém digita hora | Implementado (`registrar_evento`, `bater_ponto`, hora do celular). Só o Carlos digita hora, na correção do ponto (`PontoAdmin.tsx`), como o requisito permite. |
| Horário combinado × real separados | `atendimento.janela_inicio/fim` × `hora_no_local/iniciado/finalizado/entregue`. |
| Margem × resultado | `resultado_mes` (migration 0070) e bloco "Resultado por van" em `Relatorios.tsx`. |
| Custo zero | Supabase grátis, Cloudflare Pages, GitHub Actions. Ver limites na seção 5. |
| Equipe sem valores, garantido no banco | Ver "Como a equipe fica sem ver valores" abaixo. |
| Toda alteração registrada | `priv.auditar` em 49 de 50 tabelas; ficha mostra o registro (`HistoricoCliente.tsx`). |

### Dados da empresa

Implementado em `supabase/seed.sql` (nome, razão social, CNPJ, chave Pix, e-mail, site, WhatsApp, `pix_cidade = 'SAO BERNARDO DO'`). Identidade visual em `web/src/index.css` e `web/index.html`.

Falta: **não há tela para mudar os dados da empresa**; só "minutos de espera" é editável (`dados/cadastros.ts:97`). Trocar chave Pix ou WhatsApp exige SQL. O modelo de dados cita "textos padrão": `empresa.texto_lembrete` é lido (`dados/lembretes.ts:27`) mas não tem onde editar; `empresa.texto_cobranca` não é usado em lugar nenhum. Ver A8.

### Acessos

Implementado: login por nome (`web/src/lib/login.ts`, `supabase/functions/_shared/login.ts`); tela `Acessos.tsx`; Edge Function `supabase/functions/acessos/index.ts` (criar, trocar senha, desativar; trocar senha ou desativar encerra as sessões); sessão apagada perde o acesso na hora (migration 0011, teste 014). Rotas por perfil em `layout/Layouts.tsx` (`Protegida`). Cliente final sem login: `/f/:token`.

Falta: nada no código. Depende de publicação: os logins `admin` e `dev` são criados à mão (passo 4 de `publicacao.md`) e os das vans pelo Carlos em Acessos.

### Clientes, condomínios, contatos e pets

Implementado: `ClienteEditar.tsx`, `Clientes.tsx`, `Condominios.tsx`, `CondominioForm.tsx`, `CampoCep.tsx`, `PetForm.tsx`, `PrecosCliente.tsx`, `AtendimentosCliente.tsx`, `HistoricoCliente.tsx`, `AgendaFixa.tsx`; `salvar_cliente` (0007), principal por papel (0012), raça × espécie (0015); a van lê contatos só por `v_contato_equipe` (id, cliente, nome, quem é, principal; sem telefone); importação em `scripts/importar_contatos.py`.

Falta ou diverge:
- "pet: … comissões marcadas por padrão" (Modelo de dados) e a pendência "Comissão G marcada por padrão em alguns pets": a ficha grava em `pet_comissao_padrao` (`dados/pets.ts:80-95`), mas **nada lê esse dado**: nenhuma migration depois da 0006 cita a tabela e a van não tem acesso a ela. Marcar não muda nada na finalização. Ver A3.
- Cidade em texto livre (ver Princípios).

### Agenda e recorrência

Implementado: ciclo conferido no banco (`semana_ciclo('2026-11-30') = D`, `'2026-03-02' = A`, `'2027-01-04' = A`); recorrência, projeção de 8 semanas, "para sempre", trocar quinzena (0016 a 0021); projeção diária às 5h por pg_cron (0023), que testei sem usuário logado e funciona; `AEncaixar.tsx`, `EditarDia.tsx`, feriados em `Cadastros.tsx` e aviso no planejamento (`lib/planejamento.ts:309`); `scripts/migrar_agenda.py` em duas passadas.

Falta ou diverge:
- "Feriados: lista de feriados nacionais, estaduais (SP) e das três cidades": o seed tem nacionais e o estadual até o fim de 2027 e **nenhum municipal** (comentário no `seed.sql`: "Municipais: o Carlos cadastra"). Ver A6.
- Mensais entram à mão (previsto no requisito); a quantidade é pendência com o Carlos.

### Planejamento do dia e escala

Implementado: `Planejamento.tsx` (3 vans, arrastar com `@dnd-kit`, escala, aviso de "não vem" na linha 318, avulso em `AtendimentoAvulso.tsx`, tempo real em `dados/planejamento.ts:176`, alerta de espera, sino, "Finalizar pelo Carlos", "Não atendido", trocar de van); `Lembretes.tsx` e `lib/lembretes.ts` com o texto do requisito.

Falta: nada encontrado.

### App da van

Implementado: `VanDia.tsx`, `lib/van.ts` (Waze e Maps nas linhas 111 e 115), botão único, "Avisar o Carlos", paradas (`priv.paradas`), finalização com serviço a mais, G, recado e "Problema" (0062), fila offline em `lib/fila.ts` (IndexedDB), conflitos (0025, 0029), `NaoAceitas.tsx`, `RespostasVan.tsx`.

Falta: nada no código. **A seção está duplicada no documento** (ver "Cobrança e fatura").

### Preços

Implementado: `Precos.tsx` (tabela, criar e desativar serviço, raças, preço de raça, reajuste), `TiposComissao.tsx`, `preco_vigente` (0003, 0010, 0013), reajuste (0008), valor gravado e ajuste (0026, 0039, `ValoresAtendimento.tsx`).

Falta ou diverge:
- "Antes de finalizar: planejamento, ficha e **fechamento** mostram o valor previsto": planejamento e ficha mostram; o Fechamento não (`Fechamento.tsx` e `resumo_fechamento` não têm previsto; mostram só o faturado e a lista de pendências). Ver A7.
- **A tabela de preços está vazia** no seed (0 linhas em `tabela_preco` e `preco_servico`, 0 em `preco_raca`). É dado do Carlos, não defeito; mas sem ela todo "Finalizado" sai "sem preço", a fatura fica "em conferência" e `fechar_mes` recusa.

### Cobrança e fatura

Implementado: `fatura`/`pagamento` (0040), baixa (0041), fechamento e reabertura (0042), recebimento na van (0043, 0053, 0066), fatura enviada alterada (0044), página pública (0045; `FaturaPublica.tsx`, `lib/pix.ts`), `Fechamento.tsx`, `FaturaCliente.tsx`, `EnviarCobrancas.tsx`, `lib/cobranca.ts` com o texto novo (R67). `web/public/_headers` põe `X-Robots-Tag: noindex` e `Referrer-Policy: no-referrer` em `/f/*`; token de 64 hexadecimais; botão "Enviar comprovante" (`FaturaPublica.tsx:135`).

Falta ou diverge:
- **Defeito (A1):** `web/src/dados/cobranca.ts:41` embute `valor:atendimento_item_valor(valor)` sem o nome da ligação. O PostgREST de verdade responde erro `PGRST201` (há duas chaves entre `atendimento_item` e `atendimento_item_valor`). A tela "Enviar cobranças" não carrega fora dos testes simulados. É o que deixa o Actions vermelho.
- **Documento duplicado (A4):** `requisitos.md` tem "App da van", "Preços" e "Cobrança e fatura" duas vezes. As linhas 97-133 e 151-187 são idênticas; a segunda cópia de "Cobrança e fatura" (linhas 178-202) traz o **texto antigo** da cobrança ("Boa tarde… STUDIO PET MÓVEL - Carlos"), que contradiz o texto novo das linhas 134-149. Os itens "Página da fatura", "Segurança do link", "Pix copia e cola", "Baixa", "Valor diferente", "Fatura já enviada" e "Mês fechado" (linhas 204-210) só existem depois da cópia antiga. Entrou no commit `2d56930` (R67).
- Cronograma × regra: "primeiro fechamento inteiro pelo sistema até 30/1", mas `fechar_mes` recusa mês que não terminou ("O mês … ainda não terminou", 0042:171). Janeiro só fecha a partir de 01/02. Ponto para a Thábata confirmar o que quis dizer.

### Caixa da van

Implementado: 0031, 0035, 0059, 0065; `VanCaixa.tsx`, `CaixasDoDia.tsx`; categorias iniciais do requisito no seed; foto reduzida para cerca de 150 KB (`lib/caixa.ts:58-90`); bucket `cupons` privado, 1 MB, jpeg/webp/png (0031:416), com teste 050 rodando no Actions.

Falta: nada no código. Limite aberto na D-106.7 (ver seção 3).

### Prestadores e pagamento semanal

Implementado: `Prestadores.tsx`, `PrestadorEditar.tsx` (WhatsApp, Pix, observações, valor com vigência, comissões, disponibilidade), os 12 prestadores e valores do requisito no seed, ponto (0032, 0037; `VanPonto.tsx`, `PontoAdmin.tsx`), semana (0046 a 0048, 0063), `PagamentoSemanal.tsx`, `EnvioExtratos.tsx`, `lib/extrato.ts`.

Falta ou diverge:
- Extrato de quem recebe por hora no modelo da planilha: R69 bloqueada. Hoje sai provisório com "Horas: 8h 00min = R$ …" (`lib/extrato.ts:16`), o que não impede o uso.
- WhatsApp e chave Pix de cada prestador estão vazios (pendência com o Carlos); sem WhatsApp o extrato cai em "Pendências".

### Comissões

Implementado: 5 tipos e valores do requisito no seed; valor por pessoa (`prestador_comissao`); gravação ao finalizar (0026), correção pela escala (0034), G mensal (0072), tela em `PagamentoSemanal.tsx`.

Falta ou diverge:
- Tabela "Quem pode ter": Hidratação e G para "Banhista e tosador". No seed só o tosador tem comissões liberadas ("banhistas ficam para o Carlos liberar"). Pela regra aprovada (D-032), comissão sem pessoa liberada não é gravada, **sem aviso**: enquanto o Carlos não liberar, hidratação e G feitos com banhista não geram comissão. Ver A5.
- G por padrão do pet sem efeito (A3).

### Financeiro

Implementado: faturamento e prestadores por van (0055, 0060), despesas e receitas avulsas (0056, 0061; `Despesas.tsx`), categorias (0057, 0058), parcelas (0067), DAS (0068), reservas (0069; `Reservas.tsx`), resultado (0070, 0071).

Falta:
- **"Fluxo de caixa do mês (separado do resultado da van)": a função `fluxo_caixa` existe (0061:129) e tem teste (057), mas nenhuma tela chama.** A palavra "fluxo" não aparece em `web/src`. Ver A2.

### Relatórios

Implementado: `Relatorios.tsx` com os 5 blocos (Números do mês, Procedimentos, Clientes, Resultado por van, Prestadores), funções 0074 a 0076, "Baixar planilha" em cada bloco e em Despesas (`BotaoPlanilha.tsx`, `lib/planilha.ts`).

Falta: o fluxo de caixa (acima) também não tem planilha.

### Regras detalhadas aprovadas

Conferidas por amostra contra os testes pgTAP que as citam (028, 033, 059, 062, 068 a 070); todos passam. Nada divergente encontrado.

### Modelo de dados e "Como a equipe fica sem ver valores"

Conferi no banco, além dos testes 010, 029, 049, 050 e 074:
- Preços, `atendimento_item_valor`, `comissao`, `fatura`, `pagamento`, `vale`, `semana_pagamento`, lançamentos, reservas, `prestador*` e `log_alteracao` só têm política de administrador.
- A van lê prestadores por `v_prestador_equipe` (id, nome), contatos por `v_contato_equipe` (sem telefone) e tipos de comissão por `v_tipo_comissao_equipe` (sem valor).
- `atendimento` e `atendimento_item` não têm coluna de valor.
- A van lê o próprio caixa de ontem e hoje; clientes e pets só dos atendimentos dela.
- `anon` executa só `fatura_publica`.

Falta: nada. Fica aberta a O1 da D-114 (mensagem de erro que confirma que um id existe em outra empresa; sem dado exposto).

### Stack

Implementado: Supabase, React + Vite + TS + Tailwind + PWA, workflows `testes.yml`, `publicar.yml`, `backup.yml`, `scripts/backup.py` com teste de restauração local.

Falta: migração do Pet Control (T39); publicação no Cloudflare e no Supabase (passos da Thábata). As fontes vêm do Google Fonts (`web/index.html:9-12`), não do próprio site (ver A11).

### Telas

Todas as 17 telas da tabela existem. "Feriados" fica dentro de `Cadastros.tsx`; "Cadastro de cliente" e "Ficha do cliente" são `ClienteEditar.tsx`. Cada arquivo de `docs/telas/` tem página correspondente. `paginas/EmConstrucao.tsx` não é usado por nenhuma rota (pode ser apagado).

Tela que falta: **fluxo de caixa** (A2). Tela que o requisito não lista, mas faz falta: dados da empresa (A8).

### Cronograma, Riscos e Pendências

Tratados nas seções 3, 4 e 5.

---

## 2. Achados que devem virar tarefa

| # | Gravidade | Título | O que fazer | Onde | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| A1 | **alta** | "Enviar cobranças" quebra no Supabase de verdade; Actions vermelho | Trocar `valor:atendimento_item_valor(valor)` por `valor:atendimento_item_valor!atendimento_item_valor_atendimento_item_id_fkey(valor)`. Acrescentar ao `docs/protocolo.md`: conferir o Actions depois do push (25 commits passaram vermelhos sem ninguém ver; com "Testes" vermelho o "Publicar banco" não roda sozinho) | `web/src/dados/cobranca.ts:41`; `docs/protocolo.md` | Workflow "Testes" verde na `main`, com as 110 consultas da fumaça respondendo 200 |
| A2 | média | Fluxo de caixa do mês sem tela | Bloco "Fluxo de caixa" em Relatórios (ou em Despesas) chamando `fluxo_caixa(mes)`: recebido, receitas avulsas, despesas, gastos do caixa, prestadores, vales, saldo; com "Baixar planilha" | `web/src/dados/relatorios.ts`, `paginas/Relatorios.tsx`, `lib/planilha.ts` | Teste de componente: os 7 números aparecem e a planilha baixa; fumaça do PostgREST cobre a chamada |
| A3 | média | "G por padrão" do pet não tem efeito | Decidir com a Thábata (nível A) e implementar: sugestão, a lista do dia da van recebe por pet um "G sugerido" (sem valor) e a finalização já vem com o G marcado, podendo desmarcar. Alternativa: tirar o campo da ficha | `supabase/migrations` (nova), `web/src/dados/van.ts`, `paginas/VanDia.tsx`, `componentes/PetForm.tsx` | pgTAP: van lê só o sim/não do pet dela; teste de componente: pet marcado abre a finalização com G ligado |
| A4 | média | `requisitos.md` com seções duplicadas e texto antigo da cobrança | Apagar a cópia (linhas 151 a 202), mantendo os itens das linhas 204 a 210 logo depois do texto novo | `docs/requisitos.md` | Um só "## App da van", "## Preços" e "## Cobrança e fatura"; um só texto de cobrança (o "Olá, {primeiro nome}!") |
| A5 | média | Hidratação e G das banhistas não geram comissão, sem aviso | Liberar Hidratação e G às 4 banhistas no seed (tabela "Quem pode ter") e criar aviso ao Carlos quando um serviço com comissão é finalizado e a pessoa da escala não tem a comissão liberada. Confirmar com a Thábata antes (muda dinheiro) | `supabase/seed.sql`; migration nova em `priv.gravar_comissoes` | pgTAP: banhista sem liberação + hidratação finalizada → aviso criado; seed com as liberações |
| A6 | baixa | Feriados municipais fora do seed | Incluir os feriados de São Bernardo do Campo, Santo André e São Caetano do Sul de 2027, com as datas confirmadas pelo Carlos (não inventar) | `supabase/seed.sql` ou tela Cadastros | `select count(*) from feriado where abrangencia = 'municipal'` maior que 0 e aviso no planejamento |
| A7 | baixa | Fechamento sem valor previsto | Na lista de pendências do Fechamento, mostrar o previsto dos atendimentos agendados e em andamento e a soma | migration nova em `resumo_fechamento`; `paginas/Fechamento.tsx` | pgTAP e teste de componente com um agendado de R$ 50 |
| A8 | baixa | Sem tela para dados da empresa e texto do lembrete | Bloco "Empresa" em Cadastros (chave Pix, WhatsApp, e-mail, site, texto do lembrete); apagar ou usar `texto_cobranca` | `paginas/Cadastros.tsx`, `dados/cadastros.ts` | Teste de componente: mudar o texto do lembrete muda a mensagem em Lembretes |
| A9 | baixa | Cidade em texto livre | Lista suspensa com busca (as três cidades + as já usadas + nova), como já é em Feriados | `ClienteEditar.tsx:262`, `CondominioForm.tsx:82` | Teste de componente |
| A10 | baixa | `log_alteracao` é 76% do crescimento do banco | Não auditar `atendimento_evento` (já é um registro que só cresce; 30% do log medido) e definir retenção do log (decisão da Thábata) | migration nova | Simulação: bytes por atendimento caem; regra de retenção registrada |
| A11 | baixa | Dados no celular e fontes externas (LGPD) | Apagar fila, listas e respostas guardadas quando a sessão é recusada ou ao sair (`sair()` em `auth/sessao.tsx:62` só faz `signOut`); servir as fontes do próprio site (hoje `fonts.googleapis.com`, que também não carrega sem sinal na primeira abertura) | `web/src/auth/sessao.tsx`, `lib/fila.ts`, `web/index.html` | Vitest: sessão recusada limpa o IndexedDB; build sem chamada a `fonts.googleapis.com` |
| A12 | média | Falta o roteiro de entrada em uso real | Seção nova em `publicacao.md` com a ordem da seção 4 deste relatório (preços antes do primeiro "Finalizado", liberar comissões, logins das vans, data de início) e um guia de uma página para o Carlos e outro para a equipe | `docs/publicacao.md` | Thábata consegue seguir sem perguntar |

Fora da lista porque já são tarefas: T39 e R69 (bloqueadas).

---

## 3. Decisões nível A abertas ("aguardando Thábata")

Nenhuma impede o sistema de funcionar: todas estão implementadas com a escolha registrada. O que pesa é publicar e usar com dinheiro de verdade sem a resposta.

Responder antes do primeiro dia de uso:
- **D-112** · backup cifrado: precisa estar ligado antes de entrar dado real; a restauração nunca foi testada num Supabase de verdade.
- **D-094** · o caixa nasce com o que sobrou no anterior; o saldo inicial não é recalculado se o anterior for corrigido depois.
- **D-095** · recebimento sem valor visível entra "a conferir"; enquanto o Carlos não confere, nenhuma van vê o em aberto daquele cliente.
- **D-106** · trocar de van sem limite; item 7: finalizado já pago no caixa da van antiga pode ser recebido de novo na van nova (hoje só gera aviso).

Responder antes do primeiro "Pago" (primeiro sábado de uso):
- **D-103** · G pago uma vez por mês; a migration 0072 tem de estar publicada antes do primeiro "Pago".
- **D-093** · semana negativa: o saldo vai para a semana aberta atual; dívida some da conta depois de 6 meses.

Responder antes do primeiro fechamento (fim de janeiro):
- **D-096** · parcelas de cartão (2 a 24; centavos na primeira).
- **D-097** · DAS rateado pelo faturamento do mês anterior.
- **D-098** · reservas de férias (guardado congelado por van; sem desfazer).
- **D-099** · resultado por van (prestadores = pago + vales; receita avulsa fora da margem; calculado na hora mesmo em mês fechado).
- **D-100** · vales do resultado congelados no "Pago".

Sem pressa:
- **D-114** · item O1 (mensagem que confirma id de outra empresa); sugestão registrada: aceitar.

Há também 17 decisões nível B aguardando (D-044, D-065, D-066, D-071, D-075, D-076, D-092, D-101, D-102, D-104, D-105, D-107 a D-111, D-113): telas e textos, reversíveis.

---

## 4. Para o uso real em janeiro, em ordem

Quem: **T** = Thábata, **C** = Carlos, **S** = sessão de desenvolvimento.

1. **S** · Corrigir A1 e deixar o Actions verde. Sem isso o "Publicar banco" automático não roda.
2. **T** · Responder as decisões A da seção 3 (pelo menos D-112, D-094, D-095, D-106, D-103, D-093).
3. **T** · Publicar: `publicacao.md` passos 1 (Supabase em São Paulo), 2 (segredos e "Publicar banco"), 3 (seed), 4 (logins `admin` e `dev`), 5 (Cloudflare e subdomínio), 9 (backup: gerar chaves, segredos, rodar e **abrir o primeiro backup**).
4. **T** · Roteiros 7, 8 e 8b com um celular de verdade, e o passo 8b.13 (restaurar num projeto de teste). O que falhar vira tarefa.
5. **C** · **Tabela de preços real** e raças com preço exclusivo, na tela Preços. Tem de estar pronta antes do primeiro "Finalizado" real; hoje a tabela está vazia.
6. **C** · Conferir as 70 raças do seed com `docs/racas.md`.
7. **C** · Exportação do Pet Control e quantidade de clientes ativos → destrava a **T39** (o script depende do formato do arquivo; o cronograma pedia até 8/12). Sem ela, os clientes entram pela AGENDA como "Pet 1", Cão, porte M, sem endereço e sem preço próprio, e o Carlos acerta ficha por ficha; fatura de janeiro com porte errado sai com valor errado.
8. **T + C** · Migrar a AGENDA (`publicacao.md` 4b): mapa editado pelos dois, `--inicio` numa segunda-feira (04/01/2027 é semana A). Depois, mensais e avulsos à mão (pendência: quantos mensais existem).
9. **C** · Exportar os contatos do celular → importação (4c). Sem pagador principal com WhatsApp a cobrança cai em "Pendências"; sem contato de agenda não sai lembrete.
10. **C** · Completar endereço (CEP) e pets dos clientes migrados (lista "com pendência" em Clientes); forma de cobrança de quem paga no dia.
11. **C** · Prestadores: WhatsApp e chave Pix de cada um; **liberar Hidratação e G às banhistas** (ver A5); disponibilidade.
12. **C** · Em Acessos, criar `VAN 01`, `VAN 02`, `VAN 03`; digitar a senha em cada celular e instalar o app (passo 6). Recomendo bloqueio de tela nos três celulares.
13. **C** · Cadastros: feriados municipais, categorias de gasto, tempo do alerta de espera (padrão 10 minutos).
14. **T** · Mostrar a planilha do José Bispo → destrava a **R69** (até lá o extrato dele sai no modelo provisório).
15. **T** · Decidir o que não está no requisito: (a) saldo de quem ficou devendo dezembro (o sistema não tem "saldo de abertura" do cliente; a fatura de janeiro nasce sem saldo anterior); (b) o que quis dizer "primeiro fechamento até 30/1", já que janeiro só fecha a partir de 01/02; (c) G por padrão do pet (A3).
16. **T + C** · Treinamento: uma van por vez, com o papel como plano B (está nos Riscos); o roteiro 7 serve de aula para a equipe. Não existe guia escrito para o Carlos nem para a equipe (A12).
17. **C** · Primeira semana: conferir a escala todo dia (base das diárias e comissões), fechar o caixa de cada van, pagar o primeiro sábado pelo sistema em paralelo com a planilha e comparar.
18. **C + T** · A partir de 01/02: fechar janeiro, enviar as cobranças, lançar despesas e DAS (com o faturamento de referência, porque dezembro não tem faturamento no sistema), conferir o resultado por van. Se bater, cancelar o Pet Control em fevereiro.

---

## 5. Limites do plano grátis e LGPD

### Banco (500 MB)

Medido num banco local: 100 atendimentos completos (1 pet, 2 serviços, 4 toques, comissão) ocupam 1,26 MB, ou **12,6 KB por atendimento**; 76% disso é `log_alteracao`.

| Hipótese | Conta | Resultado |
| --- | --- | --- |
| Atendimentos por mês | 3 vans × 10 por dia × 26 dias | cerca de 780 |
| Só os atendimentos | 780 × 12,6 KB | cerca de 10 MB por mês, 120 MB por ano |
| Com o resto (reordenações do planejamento, faturas, caixa, ponto, escala, segundo pet) | margem de 1,5 a 2 vezes, estimada e não medida | 15 a 20 MB por mês, 180 a 240 MB por ano |

Conclusão: 2027 cabe com folga; o limite chega em cerca de 2 anos se nada for feito. A saída barata é a A10 (não auditar os toques e dar prazo ao log). Vale olhar o tamanho no painel do Supabase a cada fechamento.

### Fotos dos cupons (1 GB)

| Hipótese | Conta | Resultado |
| --- | --- | --- |
| Gastos com foto | 2 por van por dia × 3 vans × 26 dias (palpite; não há dado real) | cerca de 156 fotos por mês |
| Foto reduzida a 150 KB | 156 × 150 KB | 23 MB por mês, 280 MB por ano: 1 GB em cerca de 3,5 anos |
| Pior caso, todas no teto de 1 MB do bucket | 156 × 1 MB | 156 MB por mês: 1 GB em cerca de 6 meses |

Riscos: não há rotina que apague cupom antigo; **as fotos não entram no backup** (D-112), então se o projeto se perder os cupons se perdem.

### Pausa por inatividade

Projeto grátis parado por uma semana é pausado. Em uso diário não acontece. Dois pontos de atenção:
- `publicacao.md` (passo 9) afirma que o backup diário "conta como uso". Não consegui confirmar aqui se conexão direta ao banco conta para o Supabase; tratar como não garantido.
- O risco real é **antes** do uso: entre a publicação e janeiro (recesso de fim de ano) ninguém abre o sistema. Se pausar, despausar é manual no painel. Abrir o sistema ao menos uma vez por semana até o uso começar.

### Outros limites que tocam o projeto

- Plano grátis do Supabase não tem backup próprio: o backup do passo 9 é o único. Enquanto a Thábata não ligar, não há cópia.
- Os backups ficam 30 dias como artefatos do GitHub em repositório privado (confirmei: privado). A conta gratuita do GitHub tem cota de armazenamento de artefatos e de minutos de Actions; com o banco crescendo, 30 cópias podem passar da cota. Conferir o plano da conta e, se preciso, reduzir a retenção.
- O teste de restauração (8b.13) precisa de um segundo projeto no Supabase; o plano grátis limita o número de projetos ativos.
- Cloudflare Pages grátis limita publicações por mês; cada push na `main` publica. Em dois dias foram 80 commits. Ligar o Cloudflare depois da fase de muitas tarefas, ou publicar de outra branch.

### LGPD

Feito:
- Acesso por perfil garantido no banco (seção "Como a equipe fica sem ver valores").
- Van sem telefone de cliente; página da fatura só com primeiro nome, pets, serviços e valores, fora dos buscadores e com token de 64 hexadecimais.
- Backup cifrado com chave que só a Thábata tem.
- Listas guardadas no celular apagadas depois de 2 dias (R43).
- Relatórios sem telefone nem endereço (teste 074).
- Dados reais fora do repositório (`/dados/` no `.gitignore`); amostras sintéticas.
- Banco na região de São Paulo (passo 1 da publicação).

Riscos e faltas:
- **Celular da van:** fica logado para sempre e guarda nomes, endereços e recados de até 2 dias. Trocar a senha corta o banco, mas não apaga o que está no aparelho (A11). Bloqueio de tela nos três celulares resolve a maior parte.
- **Registro de alterações sem prazo:** `log_alteracao` guarda para sempre o valor antigo e o novo, inclusive WhatsApp e endereço, e a linha inteira em cada inclusão e exclusão. Não há prazo de guarda nem como atender a um pedido de exclusão de um cliente (o cadastro é desativado, não apagado; o log mantém cópia). Falta decidir prazo e procedimento.
- **Cópias fora do sistema:** planilhas reais, `mapa_agenda.csv`, os SQL de migração em `dados/saida/`, `backup.zip` aberto e a exportação dos contatos do celular do Carlos ficam no computador de quem migra. Apagar depois de usar (o `publicacao.md` só diz isso para o backup).
- **Chave privada do backup:** se a Thábata perder a chave ou a senha, nenhum backup abre. O passo 9.4 já manda testar no primeiro dia.
- **Fontes do Google** na página pública da fatura: o endereço IP do cliente vai para o Google (o token não vai, por causa do `no-referrer`). Resolve com a A11.
- **Sem aviso de privacidade** na página da fatura nem documento de quem é o responsável pelos dados. Não é requisito, mas é o mínimo que a LGPD espera de quem trata dado de cliente.
- **Inadimplência visível** (Riscos): continua sem decisão sobre o que fazer com quem não paga.
