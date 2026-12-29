# Protocolo de trabalho autônomo

Sessões agendadas trabalham sozinhas. A Thábata revisa depois, uma vez por dia.

## 1. Ciclo de cada sessão

1. `git pull --rebase`.
2. Em `docs/fila.md`, pegue a **primeira tarefa `pendente`** cujas dependências já não estejam na fila (tarefa feita sai do arquivo). Ignore `em andamento` com menos de 3 horas (outra sessão está nela); se tiver mais de 3 horas, considere abandonada e assuma.
3. Marque `em andamento AAAA-MM-DD HH:MM` (horário de Brasília), faça commit e `git push` **antes** de começar. Se o push falhar por conflito, `git pull --rebase` e escolha de novo.
4. Faça a tarefa. Rode os testes e o build.
5. **Apague a linha da tarefa** da fila (o histórico fica no git; seção sem tarefas sai junto), registre as decisões (seção 4), commit e push na `main`. Depois do push, confira o workflow que rodou ("Testes" quando mexe no banco, "Testes do front" quando mexe em `web/`) no GitHub (`gh api repos/{dono}/{repo}/actions/workflows/testes.yml/runs?branch=main&per_page=1`); vermelho é a primeira tarefa da sessão (com ele vermelho o "Publicar banco" não roda sozinho).
6. Se ainda houver limite, volte ao passo 2. Pare ao chegar perto do limite, sempre com tudo commitado.

Se a tarefa não puder ser concluída: deixe o que funciona commitado, volte a tarefa para `pendente` com uma nota do que falta, ou marque `bloqueada: <motivo>` e siga para a próxima.

### Repositório privado e minutos do Actions

O repositório é **privado** e o plano grátis tem 2.000 minutos/mês de Actions (em dezembro/2026 foram cerca de 600 pushes com código). Por isso:
- Cada workflow roda só quando a sua pasta muda (`testes.yml` = `supabase/`, `front.yml` = `web/`, `scripts.yml` = `scripts/`); commit só de `docs/` ou `.md` não roda nada.
- Junte ajustes num push só sempre que der (vale também para o limite de publicações do Cloudflare).
- Se os minutos acabarem, o "Publicar banco" e o "Backup" param até o mês virar: avise a Thábata.

## 2. Modelo

- **Padrão:** o modelo da sessão (Opus), esforço médio.
- **Quem escolhe (Thábata 28/12):** quem põe a tarefa na fila preenche a coluna Modelo. Sonnet: texto, nome, cor, espaçamento, documentação e tela simples. Opus: banco, dinheiro, permissão, agenda e quinzena, regra nova e na dúvida. Se o Sonnet não passar nos testes, o Opus assume a tarefa. Ajuste simples pedido em conversa vai para a fila.
- **Revisão** (via Agent com `model: opus`, sem ver o raciocínio de quem escreveu): só no que é caro de errar — permissões (RLS) e funções que escondem valores, fila offline da van, preço/fatura/saldo/comissão. **Nunca usar Fable.** Onde a fila disser "Fable", leia "Opus".
- **Sonnet** (via Agent com `model: sonnet`): trabalho repetitivo e bem especificado (seeds, telas de cadastro simples, amostras de teste, documentação).

## 3. Economia de tokens

- Ler só a seção dos requisitos e só a tela da tarefa.
- Tarefa na fila com descrição curta (o que muda e quando está pronto); detalhe longo fica em link, não na linha.
- Mudanças pequenas e localizadas; não reescrever arquivos inteiros sem necessidade.
- Os testes são a verificação; não reler o código para conferir.
- Uma tarefa por vez; não abrir frentes paralelas na mesma sessão.

## 4. Dúvidas: decidir, registrar, seguir

Nunca parar para perguntar. Classificar:

| Tipo | Exemplo | Ação | Registrar |
| --- | --- | --- | --- |
| Trivial | nome de variável, layout interno | decide | não |
| Reversível | texto de botão, filtro padrão, validação | decide pelo mais simples | nível B |
| Estrutural | modelo de dados, permissão, dinheiro, regra não descrita | opção mais fácil de desfazer; comentário `PROVISÓRIA` no código | nível A |
| Bloqueante | falta dado real (preços, Pet Control) | dado de exemplo; segue | nível A |

**Nunca decidir sozinha:** apagar dados, mudar quem vê valores, contrariar algo escrito em `requisitos.md`. Registrar como nível A e pular.

Registro em `docs/decisoes-pendentes.md`, nível A no topo, com número sequencial (o próximo depois do "Último número usado" do cabeçalho, que você atualiza):

```
## D-012 · A · 2026-12-08 · T11 Agenda projetada
Dúvida: …
Escolhi: …
Alternativa: …
Se estiver errado: … (custo de trocar)
Arquivos: …
Situação: aguardando Thábata
```

Quando a Thábata responder, a decisão **sai do arquivo** (fica no histórico do git). Se for `trocar por: …`, crie antes uma tarefa no topo da fila para aplicar.

## 5. Qualidade mínima

- Banco: teste pgTAP para toda regra de permissão e toda função de valor.
- Front: build sem erro; teste para lógica de cálculo e de fila offline.
- Segurança: mudança em permissão, função `security definer`, login, link da fatura ou no que a van vê passa por revisão de segurança do que mudou antes do push (ver requisitos › Acessos › Segurança).
- Commits pequenos, mensagem em português: `T06: cadastro de cliente com contatos`.
