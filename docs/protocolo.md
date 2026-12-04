# Protocolo de trabalho autônomo

Sessões agendadas trabalham sozinhas. A Thábata revisa depois, uma vez por dia.

## 1. Ciclo de cada sessão

1. `git pull --rebase`.
2. Em `docs/fila.md`, pegue a **primeira tarefa `pendente`** cujas dependências já não estejam na fila (tarefa feita sai do arquivo). Ignore `em andamento` com menos de 3 horas (outra sessão está nela); se tiver mais de 3 horas, considere abandonada e assuma.
3. Marque `em andamento AAAA-MM-DD HH:MM` (horário de Brasília), faça commit e `git push` **antes** de começar. Se o push falhar por conflito, `git pull --rebase` e escolha de novo.
4. Faça a tarefa. Rode os testes e o build.
5. **Apague a linha da tarefa** da fila (o histórico fica no git; seção sem tarefas sai junto), registre as decisões (seção 4), commit e push na `main`. Depois do push, confira o workflow "Testes" no GitHub (`gh api repos/{dono}/{repo}/actions/workflows/testes.yml/runs?branch=main&per_page=1`); vermelho é a primeira tarefa da sessão (com ele vermelho o "Publicar banco" não roda sozinho).
6. Se ainda houver limite, volte ao passo 2. Pare ao chegar perto do limite, sempre com tudo commitado.

Se a tarefa não puder ser concluída: deixe o que funciona commitado, volte a tarefa para `pendente` com uma nota do que falta, ou marque `bloqueada: <motivo>` e siga para a próxima.

### Enquanto o GitHub Actions estiver sem minutos (desde 04/12/2026; volta por volta de 01/01/2027)

O limite do plano estourou: o Actions não roda nada (testes, "Publicar banco" e backup). Até voltar:
- A verificação é a **local**, antes de cada push: `scripts/banco_local/testar.sh` (pgTAP inteiro), `cd web && npm test && npm run build` e, se mexeu em `scripts/`, `python3 -m unittest discover scripts/testes`. Tudo verde ou não faz push.
- **Não** confira o Actions depois do push (passo 5) e não tente rodar de novo: vai falhar por falta de minutos, não por erro.
- A fumaça do PostgREST (`scripts/fumaca_postgrest.mjs`) só roda no Actions. Ao mudar uma consulta do front com `!nome_da_ligacao` ou embed novo, confira o nome da chave estrangeira na migration (o erro `PGRST201` da R72 só aparece no banco de verdade).
- Junte as marcações da fila: um commit para "em andamento" e um para "feita" por tarefa (commit só em `docs/` não roda o Actions).

## 2. Modelo

- **Padrão:** o modelo da sessão (Opus), esforço médio.
- **Revisão** (via Agent com `model: opus`, sem ver o raciocínio de quem escreveu): só no que é caro de errar — permissões (RLS) e funções que escondem valores, fila offline da van, preço/fatura/saldo/comissão. **Nunca usar Fable.** Onde a fila disser "Fable", leia "Opus".
- **Sonnet** (via Agent com `model: sonnet`): trabalho repetitivo e bem especificado (seeds, telas de cadastro simples, amostras de teste, documentação).

## 3. Economia de tokens

- Ler só a seção dos requisitos e só a tela da tarefa.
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
- Commits pequenos, mensagem em português: `T06: cadastro de cliente com contatos`.
