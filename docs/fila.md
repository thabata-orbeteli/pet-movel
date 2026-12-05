# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Pedidos da Thábata (04/12, noite) — fazer primeiro

Regras que valem já (levar para `docs/requisitos.md` ao fazer). Detalhes não ditos pela Thábata = decisão nível B (registrar).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| U16 | em andamento 2026-12-04 21:53 | — | Opus | **Fase de testes apaga as fotos também** (Thábata 05/12: "quando eu mandar apagar, apaga tudo, até fotos"). Ao excluir um registro ou "Apagar todos os lançamentos", apagar também os arquivos no Storage ligados às linhas apagadas (fotos de cupom do caixa, bucket `cupons`; fotos de auto de multa, bucket `multas`; e qualquer outra coluna de foto/arquivo — procure). Forma sugerida: as funções de exclusão devolvem a lista de caminhos (bucket + nome) das linhas que apagaram; o front chama `supabase.storage.from(bucket).remove(caminhos)` logo depois (em lotes) e mostra quantas fotos saíram; política nova de DELETE em storage.objects nesses buckets só para administrador com a empresa em modo_teste. A prévia mostra "e N fotos". Atualizar requisitos (regra da fase de testes) e o pgTAP 087; vitest da tela. Decisões aprovadas em 05/12: D-128 (com esta troca), D-129, D-130, D-132. | Excluir/apagar tira as fotos do Storage; testes passam |
| U14 | bloqueada: Thábata vai analisar com o Carlos | — | Opus | **Aba Manutenção para os motoristas:** itens de manutenção com dias programados (ex.: calibrar pneu toda segunda, óleo a cada X), o motorista dá check no celular da van; item não feito vai para as pendências do Carlos (sino). Definir com o Carlos: lista de itens, frequência de cada um, quem dá o check, o que acontece se não fizer. | — |

## Respostas da Thábata nas decisões (04/12, tarde) — fazer primeiro

Os textos completos estão em `docs/decisoes-pendentes.md` (cada tarefa tira a sua decisão de lá e leva a regra para `docs/requisitos.md`).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
