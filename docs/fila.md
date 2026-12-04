# Fila de tarefas

Status: `pendente` · `em andamento AAAA-MM-DD HH:MM` · `bloqueada: motivo`. Tarefa feita sai do arquivo (histórico no git). Regras em `docs/protocolo.md`.

## Respostas da Thábata (04/12) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| S01 | em andamento 2026-12-04 11:59 | — | Opus + revisão | **D-119:** horas de quem recebe por hora **pela semana**, como a planilha: valor = arredondar(minutos da semana × valor da hora ÷ 60), em vez de somar o valor arredondado de cada dia. Valor da hora que muda no meio da semana: um arredondamento por valor. O dia a dia continua com minutos (o valor por dia fica só informativo). Semanas pagas ficam como foram congeladas. Migration nova em `priv.dias_semana`/`priv.pessoa_semana` (`0072` l.94 e l.198) | pgTAP: 02/11 a 07/11 (7h45, 8h15, 7h25, 6h20, 8h15, 6h00 a R$ 19,38) = R$ 852,72; semana com troca de valor; semana paga não muda. Teste do `extratoImagem` passa a esperar R$ 852,72 sem a nota de arredondamento |
| S02 | pendente | — | Opus + revisão | **D-093.6:** dívida da semana negativa **sem prazo**: procurar em todas as semanas pagas, não só nos últimos 6 meses (`priv.ajustes_empresa`). Vale também para as correções de semana paga | pgTAP: semana negativa de 7 meses atrás ainda desconta na semana aberta |
| S03 | pendente | S01 | Opus + revisão | **D-121 e D-099.1/D-100:** separar a correção de semana paga em **ganho** (diárias, horas, comissões, G, extra) e **vale**. (a) NF do mês: a parte de ganho da correção conta na NF do mês em que a semana que a recebeu é paga; a de vale fica fora, como os vales. (b) Resultado por van: prestadores = **valor total da semana** (ganho bruto: diárias/horas + comissões + G + extra) das semanas pagas com sábado no mês, mais a parte de ganho das correções, repartido pela van onde o trabalho aconteceu; **vales fora do resultado**. (c) Simplificar o congelamento da R63: só a repartição do ganho por van congelada no "Pago"; vale apagado ou atrasado não mexe no resultado. Atualizar o texto do fluxo/resultado na tela se citar vales | pgTAP: correção de comissão depois do pago entra na NF e no resultado do mês do pagamento seguinte; vale atrasado não entra em nenhum; resultado = ganho bruto por van; testes `067`, `068` e `075` ajustados |
| S04 | pendente | — | Opus | **D-115.1:** tirar o "G por padrão" da ficha do pet (tela, funções e o que a van lê). A equipe marca o G na finalização; o Carlos inclui o G depois pelo "Corrigir serviços" (conferir que dá; se não der, fazer) | pgTAP: a van não lê mais o campo; teste de componente da ficha sem o campo; "Corrigir serviços" inclui G |
| S05 | pendente | — | Opus | **D-115.2:** a liberação de G e de hidratação é por pessoa (Prestadores › comissões liberadas; o Carlos decide). No seed: G liberado para Angélica, Larissa e Tamires (as banhistas que recebem G na planilha de novembro) e hidratação só para o tosador. Aviso ao Carlos quando a pessoa da escala fizer G ou hidratação sem a comissão liberada (uma vez por atendimento) | pgTAP do aviso; seed com as liberações |
| S06 | pendente | — | Opus | **D-115.3:** não registrar no histórico de alterações os toques da van (`atendimento_evento`; ficam no atendimento) e guardar o histórico por **1 ano** (apagar o mais antigo num agendamento diário) | pgTAP: toque não gera linha no log; linha com mais de 1 ano some na limpeza; a limpeza não apaga nada mais novo |
| S07 | pendente | — | Sonnet | **D-112:** backup guardado por **90 dias** (`retention-days: 90`). O workflow confere o espaço de artefatos do repositório (limite do GitHub Free: 500 MB somados) e avisa no log quando passar de 80%; se acontecer, registrar nível B propondo diárias por 30 dias e uma por semana até 90. **D-115.4 e 115.5** em `docs/requisitos.md` e `docs/publicacao.md`: o saldo de quem fica devendo dezembro entra como ajuste à mão na fatura de janeiro (sem campo de saldo inicial); lançar no sistema a partir de janeiro e fechar janeiro pelo sistema no começo de fevereiro | Workflow válido; documentos atualizados |

## Achados da revisão final (T83, ver docs/revisao-final.md) — fazer primeiro

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| R83 | bloqueada: datas confirmadas pelo Carlos | — | Sonnet | **A6:** feriados municipais de São Bernardo do Campo, Santo André e São Caetano do Sul de 2027 (não inventar datas) | Feriados cadastrados e aviso no planejamento |

## Etapa 3 — app da van, caixa e ponto (até 18/12)

Decisões embutidas (registrar como nível A ao fazer): alerta por tempo calculado na tela, não gravado (T32); "a caminho" preenchido pelo servidor, sem toque novo (T21); sem preço cadastrado não bloqueia a finalização (T22); comissão sem pessoa liberada = nenhuma, sem escala = pendente (T22); recebimento de fatura sem comparação até a etapa 4 (T33).

| ID | Status | Depende de | Modelo | Tarefa | Pronto quando |
| --- | --- | --- | --- | --- | --- |
| T39 | bloqueada: aguardando a exportação do Pet Control | T08, R22 | Opus | Script `scripts/migrar_petcontrol.py` (clientes, pets, preços próprios), casando com os clientes da AGENDA (mapa da R22); SQL e conferência; amostra sintética | Testes com amostra passam |
