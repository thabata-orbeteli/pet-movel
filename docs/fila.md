# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `feita` · `bloqueada: motivo`. Regras em `docs/protocolo.md`.

## Etapa 1 — base e cadastros (até 6/12)

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T01 | feita | — | Opus | Estrutura do projeto: Supabase CLI local (`supabase/config.toml`), Vite + React + TS + Tailwind + PWA em `web/`, Vitest, pgTAP em `supabase/tests/`, `.gitignore` (inclui `dados/`, `.env*`), GitHub Actions rodando testes do banco e build. Preencher "Comandos" no CLAUDE.md | `supabase db reset` aplica as 3 migrations e o seed; `npm run build` e os testes passam localmente e no Actions |
| T02 | feita | T01 | Opus + revisão Fable | Migration 0004 com as decisões de 02/12: condomínio com CEP/rua/número/bairro/cidade; cliente com rua/número e CEP obrigatório para novos (migrados podem ficar sem, marcados); contato com `quem_e` (enum dono, familiar, funcionaria, portaria, outro) e `principal_leva_busca` (único por cliente); trocar `pet.comissoes_padrao` por tabela `pet_comissao_padrao`; tabela `mes_financeiro` (mês, situação, faturamento de referência por van para o DAS) | Migration aplica; testes pgTAP das novas restrições passam |
| T02b | em andamento 2026-12-02 23:10 | T02 | Opus | Chaves estrangeiras sem cruzar empresas (achado da revisão da T02): `unique (id, empresa_id)` nos pais e FK composta `(x_id, empresa_id)` nas filhas (cliente→condomínio, contato→cliente, pet→cliente/espécie/raça, pet_comissao_padrao, prestador_*, mes_financeiro_van, preços). Nova migration | Teste pgTAP: inserir filha apontando para pai de outra empresa falha |
| T03 | pendente | T02 | Fable desenha, Opus escreve | Testes pgTAP de permissão: admin lê/escreve tudo da própria empresa; van não lê `prestador`, `prestador_valor`, `prestador_comissao`, `tipo_comissao`, preços, `log_alteracao`, `pet_comissao_padrao`, `mes_financeiro`, `mes_financeiro_van`; anon não lê nada; outra empresa invisível | Todos os testes passam |
| T04 | pendente | T01 | Opus | Login por nome (`VAN 01`, `admin`, `dev` → e-mail interno, sem diferenciar maiúsculas), sessão persistente, layout base com a identidade visual, rotas por perfil (admin vs van), PWA instalável | Build passa; teste do mapeamento nome → e-mail |
| T05 | pendente | T04 | Opus | Componentes base: lista suspensa com busca (combobox acessível), campo CEP com ViaCEP (preenche rua, bairro, cidade; tolera falha da API), campo WhatsApp (+55, máscara), campo dinheiro (R$), botão grande | Testes dos componentes passam |
| T06 | pendente | T02, T05 | Opus | Cadastro de condomínio e de cliente com contatos (papéis, "quem é", principal por papel) — referência `docs/telas/FichaCliente.dc.html`. Condomínio escolhido na lista traz o endereço; lista mostra nome e bairro | Criar/editar cliente e contatos funciona contra o banco local; testes passam |
| T07 | pendente | T06 | Sonnet | Pets na ficha do cliente: espécie, raça (lista), porte sugerido pela raça (e de novo ao trocar a raça), comissões padrão | Idem |
| T08 | pendente | T02, T05 | Opus | Serviços, tabelas de preço com vigência, preço exclusivo de raça, preço próprio de cliente/pet, reajuste — referência `docs/telas/Precos.dc.html` | `preco_vigente` coberta por testes nas 4 ordens de prioridade |
| T09 | pendente | T02, T05 | Sonnet | Prestadores: cadastro, valor com vigência, comissões liberadas com valor próprio opcional, calendário de disponibilidade — referência `docs/telas/Prestadores.dc.html` | Idem |
| T10 | pendente | T04 | Sonnet | Vans, feriados (lista com abrangência), categorias de gasto, acessos (logins das vans, troca de senha via Edge Function) — referência `docs/telas/Acessos.dc.html` | Idem |
| T10b | pendente | T04 | Opus | Publicação: workflow do GitHub Actions que aplica as migrations no Supabase online a cada push na `main` (segredos `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`, cadastrados pela Thábata no GitHub; nunca no código) e `docs/publicacao.md` com o passo a passo dela para Supabase e Cloudflare Pages (variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`). Se os segredos ainda não existirem, o workflow pula sem falhar | Workflow válido; passo a passo escrito |
| T11 | pendente | T03, T06–T10 | Fable | Revisão da etapa 1 contra `requisitos.md` (permissões, regras, telas). Registrar achados como tarefas novas no topo da fila | Revisão registrada |

## Etapa 2 — agenda e planejamento (até 12/12)

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T12 | pendente | T02 | Opus + revisão Fable | Migration: `recorrencia`, `atendimento`, `atendimento_item`, `pedido_encaixe`, `escala`; ciclo A–D (30/11/2026 = D); função que projeta 8 semanas e refaz dias não alterados; "para sempre" e "trocar quinzena"; restringir leitura da van aos clientes/pets dos atendimentos dela; de contatos, só nome e "quem é" de leva e busca, sem telefone (view própria) | Testes pgTAP do ciclo, da projeção e da nova permissão passam |
| T13 | pendente | T12, T06 | Opus | Planejamento do dia: 3 vans lado a lado, arrastar para reordenar/trocar de van, escala (motorista + 1 pessoa), aviso de feriado e de "não vem", tempo real — referência `docs/telas/Main.dc.html` | Funciona contra o banco local; testes passam |
| T14 | pendente | T12 | Sonnet | "A encaixar" (só admin) — referência `docs/telas/AEncaixar.dc.html` | Idem |
| T15 | pendente | T13 | Sonnet | Lembretes de amanhã (texto pronto, abre WhatsApp, um por vez) | Teste do texto gerado |
| T16 | pendente | T12 | Opus | Script `scripts/migrar_agenda.py`: lê AGENDA.xlsx (abas A–D, verde = semanal, azul = quinzenal, "(n)" = pets, SC, NP) e gera clientes, pets e recorrências. Testar com amostra sintética em `scripts/amostras/` | Testes do script passam com a amostra |
| T17 | pendente | T06 | Sonnet | Script `scripts/importar_contatos.py`: lê .vcf e .csv do Google Contatos, casa nomes com clientes/pets, preenche WhatsApp e gera lista de conferência dos casos duvidosos | Testes com amostra sintética passam |
| T18 | pendente | T13–T17 | Fable | Revisão da etapa 2 e detalhamento das tarefas da etapa 3 nesta fila | Etapa 3 detalhada |

## Etapas seguintes (detalhar na revisão da etapa anterior)

- **Etapa 3 (até 18/12):** app da van (toques, paradas por condomínio, finalização, comissões, fila offline, conflitos com o Carlos), caixa da van, ponto do José Bispo, migração do Pet Control se a exportação chegar.
- **Etapa 4 (até 23/12):** fechamento do mês, fatura (mês do calendário), página da fatura com Pix copia e cola, enviar cobranças (só quem deve), comissões, vales, pagamento semanal e extratos.
- **Etapa 5 (até 30/12):** despesas com rateio, DAS (com faturamento de referência no primeiro mês), parcelas, reservas de férias, relatórios e exportação, backup criptografado por GitHub Actions, revisão final.
