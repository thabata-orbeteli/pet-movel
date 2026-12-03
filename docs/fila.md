# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `feita` · `bloqueada: motivo`. Regras em `docs/protocolo.md`.

## Correções da revisão da etapa 1 (T11) — fazer antes da etapa 2

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| R01 | feita | — | Opus | Dinheiro: aceitar ponto como decimal (`lerReais('19.38')` dava 1938) | `19.38` e `19,38` → 19,38; `1.234,56` → 1234,56; `1.234` → 1234; negativo recusado; testes Vitest |
| R02 | feita | — | Opus | `preco_vigente` usa só a tabela vigente na data (preço apagado na tabela nova voltava para a antiga); `criar_reajuste` recusa data no passado quando já existe tabela | pgTAP: preço apagado na tabela nova devolve nulo; reajuste com data passada falha |
| R03 | feita | — | Opus + revisão Fable | Sessão encerrada bloqueia na hora: funções `priv.*` exigem que o `session_id` do token exista em `auth.sessions` (token de celular perdido valia até 1 h) | pgTAP: token de sessão apagada não lê nada; token válido continua lendo |
| R04 | feita | — | Opus | Acessos: conferir erro ao encerrar sessões e ao bloquear na Edge Function | Falha devolve erro em português; teste |
| R05 | feita | — | Sonnet | Tela de tipos de comissão: editar valor padrão de qualquer tipo (inclusive G), criar tipo sem serviço (marcado pela equipe), desativar | Teste de componente |
| R06 | feita | — | Sonnet | Editar cliente e condomínio migrados com pendências: com `completar_endereco` ou sem contatos, salva com aviso "falta completar"; cliente novo mantém a regra; filtro "com pendência" na lista | Testes |
| R07 | feita | — | Opus | Principal garantido no banco: `salvar_cliente` promove o primeiro contato do papel a principal se não houver | pgTAP |
| R08 | feita | — | Sonnet | Listas grandes paginadas (clientes, preços próprios, preços de raça passam de 1000 linhas) | Teste com mais de 1000 itens no banco simulado |
| R09 | feita | — | Opus | Encerrar preço exclusivo de raça a partir de uma data; `preco_vigente` respeita | pgTAP |
| R10 | feita | — | Opus | Log de acessos com autor (alterações pela Edge Function saem sem `usuario_id`) | pgTAP: log de `usuario` tem o admin que fez |
| R11 | feita | — | Sonnet | Mensagens de erro por contexto (23514 sempre falava em CEP; textos em inglês chegavam à tela) | Teste de `mensagemErro` |
| R12 | feita | — | Sonnet | `CampoDinheiro` esvazia ao receber `valor = null` de fora (formulários de preço não limpavam) | Teste |
| R13 | feita | — | Opus | Pet: só comissões marcadas pela equipe na lista de padrão; banco impede raça de outra espécie (FK composta ou gatilho) | Testes Vitest e pgTAP |
| R14 | feita | T12 | Sonnet | Ficha do cliente: registro de alterações (cliente, contatos, pets, preços próprios) com data e autor | Teste |

## Etapa 1 — base e cadastros (até 6/12)

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T01 | feita | — | Opus | Estrutura do projeto: Supabase CLI local (`supabase/config.toml`), Vite + React + TS + Tailwind + PWA em `web/`, Vitest, pgTAP em `supabase/tests/`, `.gitignore` (inclui `dados/`, `.env*`), GitHub Actions rodando testes do banco e build. Preencher "Comandos" no CLAUDE.md | `supabase db reset` aplica as 3 migrations e o seed; `npm run build` e os testes passam localmente e no Actions |
| T02 | feita | T01 | Opus + revisão Fable | Migration 0004 com as decisões de 02/12: condomínio com CEP/rua/número/bairro/cidade; cliente com rua/número e CEP obrigatório para novos (migrados podem ficar sem, marcados); contato com `quem_e` (enum dono, familiar, funcionaria, portaria, outro) e `principal_leva_busca` (único por cliente); trocar `pet.comissoes_padrao` por tabela `pet_comissao_padrao`; tabela `mes_financeiro` (mês, situação, faturamento de referência por van para o DAS) | Migration aplica; testes pgTAP das novas restrições passam |
| T02b | feita | T02 | Opus | Chaves estrangeiras sem cruzar empresas (achado da revisão da T02): `unique (id, empresa_id)` nos pais e FK composta `(x_id, empresa_id)` nas filhas (cliente→condomínio, contato→cliente, pet→cliente/espécie/raça, pet_comissao_padrao, prestador_*, mes_financeiro_van, preços). Nova migration | Teste pgTAP: inserir filha apontando para pai de outra empresa falha |
| T03 | feita | T02 | Fable desenha, Opus escreve | Testes pgTAP de permissão: admin lê/escreve tudo da própria empresa; van não lê `prestador`, `prestador_valor`, `prestador_comissao`, `tipo_comissao`, preços, `log_alteracao`, `pet_comissao_padrao`, `mes_financeiro`, `mes_financeiro_van`; anon não lê nada; outra empresa invisível | Todos os testes passam |
| T04 | feita | T01 | Opus | Login por nome (`VAN 01`, `admin`, `dev` → e-mail interno, sem diferenciar maiúsculas), sessão persistente, layout base com a identidade visual, rotas por perfil (admin vs van), PWA instalável | Build passa; teste do mapeamento nome → e-mail |
| T05 | feita | T04 | Opus | Componentes base: lista suspensa com busca (combobox acessível), campo CEP com ViaCEP (preenche rua, bairro, cidade; tolera falha da API), campo WhatsApp (+55, máscara), campo dinheiro (R$), botão grande | Testes dos componentes passam |
| T06 | feita (ver D-006) | T02, T05 | Opus | Cadastro de condomínio e de cliente com contatos (papéis, "quem é", principal por papel) — referência `docs/telas/FichaCliente.dc.html`. Condomínio escolhido na lista traz o endereço; lista mostra nome e bairro | Criar/editar cliente e contatos funciona contra o banco local; testes passam |
| T07 | feita | T06 | Sonnet | Pets na ficha do cliente: espécie, raça (lista), porte sugerido pela raça (e de novo ao trocar a raça), comissões padrão | Idem |
| T08 | feita | T02, T05 | Opus | Serviços, tabelas de preço com vigência, preço exclusivo de raça, preço próprio de cliente/pet, reajuste — referência `docs/telas/Precos.dc.html` | `preco_vigente` coberta por testes nas 4 ordens de prioridade |
| T09 | feita | T02, T05 | Sonnet | Prestadores: cadastro, valor com vigência, comissões liberadas com valor próprio opcional, calendário de disponibilidade — referência `docs/telas/Prestadores.dc.html` | Idem |
| T10 | feita | T04 | Sonnet | Vans, feriados (lista com abrangência), categorias de gasto, acessos (logins das vans, troca de senha via Edge Function) — referência `docs/telas/Acessos.dc.html` | Idem |
| T10b | feita | T04 | Opus | Publicação: workflow do GitHub Actions que aplica as migrations no Supabase online a cada push na `main` (segredos `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`, cadastrados pela Thábata no GitHub; nunca no código) e `docs/publicacao.md` com o passo a passo dela para Supabase e Cloudflare Pages (variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`). Se os segredos ainda não existirem, o workflow pula sem falhar | Workflow válido; passo a passo escrito |
| T11 | feita | T03, T06–T10 | Fable | Revisão da etapa 1 contra `requisitos.md` (permissões, regras, telas). Registrar achados como tarefas novas no topo da fila | Revisão registrada |

## Etapa 2 — agenda e planejamento (até 12/12)

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T12 | feita | T02 | Opus + revisão Fable | Migration: `recorrencia`, `atendimento`, `atendimento_item`, `pedido_encaixe`, `escala`; ciclo A–D (30/11/2026 = D); função que projeta 8 semanas e refaz dias não alterados; "para sempre" e "trocar quinzena"; restringir leitura da van aos clientes/pets dos atendimentos dela; de contatos, só nome e "quem é" de leva e busca, sem telefone (view própria) | Testes pgTAP do ciclo, da projeção e da nova permissão passam; tirar `empresa_le` de cliente, contato, pet e condomínio e reclassificar no teste `010`; não apontar para `contato.id` (o cadastro recria ids de contatos novos) |
| T13 | feita (ver D-015) | T12, T06 | Opus | Planejamento do dia: 3 vans lado a lado, arrastar para reordenar/trocar de van, escala (motorista + 1 pessoa), aviso de feriado e de "não vem", tempo real — referência `docs/telas/Main.dc.html` | Funciona contra o banco local; testes passam; feriado municipal casa cidade sem acento e sem maiúsculas; chamar `projetar_agenda()` ao abrir o planejamento; reordenar por RPC numa transação; cancelar dia, nunca apagar; tempo real: recarregar a lista do dia a cada evento (RLS esconde o UPDATE de quem perdeu o atendimento) |
| T14 | em andamento 2026-12-03 04:40 | T12 | Sonnet | "A encaixar" (só admin) — referência `docs/telas/AEncaixar.dc.html` | Idem |
| T15 | pendente | T13 | Sonnet | Lembretes de amanhã (texto pronto, abre WhatsApp, um por vez) | Teste do texto gerado |
| T16 | pendente | T12 | Opus | Script `scripts/migrar_agenda.py`: lê AGENDA.xlsx (abas A–D, verde = semanal, azul = quinzenal, "(n)" = pets, SC, NP) e gera clientes, pets e recorrências. Testar com amostra sintética em `scripts/amostras/` | Testes do script passam com a amostra |
| T17 | pendente | T06 | Sonnet | Script `scripts/importar_contatos.py`: lê .vcf e .csv do Google Contatos, casa nomes com clientes/pets, preenche WhatsApp e gera lista de conferência dos casos duvidosos | Testes com amostra sintética passam |
| T18 | pendente | T13–T17 | Fable | Revisão da etapa 2 e detalhamento das tarefas da etapa 3 nesta fila | Etapa 3 detalhada |

## Etapas seguintes (detalhar na revisão da etapa anterior)

- **Etapa 3 (até 18/12):** (notas da revisão da T12: escala com no máximo motorista + 1 pessoa e confirmação pela van via função; `plano_alterado_em` para "ação antiga da van não desfaz correção do Carlos"; parada, hora "a caminho" e marca G no item; van enxergar outros pets do cliente para serviço a mais; não usar `contato.id` no cache offline; check em `pedido_encaixe` encaixado ↔ atendimento/recorrência; agendar `projetar_agenda` diário; minutos de espera do alerta em `empresa` (padrão 10) e quem preenche `alerta_em` por tempo) app da van (toques, paradas por condomínio, finalização, comissões, fila offline, conflitos com o Carlos), caixa da van, ponto do José Bispo, migração do Pet Control se a exportação chegar.
- **Etapa 4 (até 23/12):** fechamento do mês, fatura (mês do calendário), página da fatura com Pix copia e cola, enviar cobranças (só quem deve), comissões, vales, pagamento semanal e extratos.
- **Etapa 5 (até 30/12):** despesas com rateio, DAS (com faturamento de referência no primeiro mês), parcelas, reservas de férias, relatórios e exportação, backup criptografado por GitHub Actions, revisão final.
