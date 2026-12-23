# Padrão de telas, relatórios e nomes

Regras aprovadas pela Thábata (dezembro/2026). Vale para toda tela nova ou alterada, no admin e na van. Confira cada item antes de publicar. Se a mudança pedir uma regra que não está aqui, não invente um padrão novo: registre em `docs/decisoes-pendentes.md`. Cores e fontes: `docs/tema.md`.

Parte destas regras ainda está chegando às telas antigas pela fila. Tela nova já nasce no padrão.

## Princípios

- App simples, sem burocracia para o admin. Motivo é sempre opcional. Travas só para as vans.
- Cada informação fica em um lugar só. Nos outros, um link para ela, nunca uma cópia.
- Organize pela pergunta do dono: "como estamos?" (Painel), "o que aconteceu?" (Relatórios), "o que falta cobrar ou pagar?" (Financeiro), "quem trabalha comigo?" (Equipe), "como o app está montado?" (Configurações).
- Poucos níveis: no máximo menu, tela e aba.
- Ideia nova passa por duas perguntas: resolve uma dor semanal do Carlos? Outro pet móvel pagaria por isso? Dois "não" = lista de depois.

## Menu do admin (`web/src/layout/Layouts.tsx`)

- Sempre à vista: Painel, Agenda, Pendências, Clientes, Caixa das vans, Pedidos da equipe, Cobrar clientes.
- Grupos: Relatórios (link direto, para olhar, com as abas Atendimentos, Saídas, Clientes, Resultados, Equipe e Metas), Financeiro (para fazer: Despesas, Cartão e banco, Retirada dos sócios, Outras receitas), Equipe, Configurações. E-mail fica no envelope do cabeçalho.
- A partir de 1024 px, uma linha no topo; abaixo disso, barra embaixo com "Mais".
- A rota não muda quando o nome muda. Se uma tela for juntada a outra, a rota antiga redireciona.

## Nomes

- Use a palavra que o Carlos falaria em voz alta. Sem sigla sozinha, abreviação ("Atend.") ou jargão de finanças quando existe palavra comum.
- Nunca dois nomes para a mesma coisa, nem o mesmo nome para coisas diferentes (o bloco do Painel é "Para fazer hoje" porque "Pendências" é a tela).
- Aprovados: Painel em Dia, Semana e Mês, Ao vivo, Para fazer hoje, Contas para pagar hoje, Serviços mais feitos, Entradas e saídas, Multas, Impostos (coluna do resultado; antes DAS), Cartão e banco (antes Contabilidade), Para o contador, Resultados (aba de Relatórios; não "Dinheiro" nem "Financeiro"), Cobrar clientes, Outras receitas (antes Receita avulsa), Metas (aba de Relatórios; antes Metas e previsão).
- Mantidos de propósito: Duplas, Margem da van, Rateio, Férias, Extrato bancário, Giro, Reservas de férias. A categoria de despesa continua "DAS".

## Molde de relatório

1. Título com o mês ("Resultado por van · dezembro"); seletor de mês sempre à direita.
2. No alto, até 4 números grandes, cada um comparado com o mês anterior (seta e diferença).
3. Embaixo, a tabela. Tocar no nome do cliente ou do pet abre o cadastro (`LinkCadastro`).
4. "Baixar planilha" sempre no mesmo canto (`BotaoPlanilha`, `SecaoRelatorio`).
5. Uma frase cinza diz de onde vem o número; o detalhe da conta fica em `ComoCalcula`.
6. Sem relatório montável (colunas ou filtros livres): lista fixa, com bons nomes.

## Datas

- Todo calendário de dia ou mês abre no dia ou mês atual.
- Mês para escolher o que ver: use `SeletorMes`; dia para escolher o que ver: use `SeletorDia` (U112). Agenda e Semana têm as setas próprias.
- Data que serve para escolher o que ver tem setas: ‹ [data ou mês] ›. A seta anda 1 dia ou 1 mês; tocar no meio abre o calendário.
- Data de formulário (de um lançamento) não tem setas.

## Botões (`Botao`, variantes `principal`, `secundario`, `discreto`, `perigo`, `voltar`)

As 5 regras aprovadas em 22/12:

1. **Contorno leve:** borda cinza de 1 px, que escurece ao passar o mouse. Nunca borda preta grossa.
2. **Voltar e Cancelar são texto** cinza, à esquerda do botão amarelo: `variante="voltar"` (classe `.botao-voltar`; numa fileira `flex` ele vai sozinho para a esquerda). Na van, `${BOTAO} text-suave` com 44 px.
3. **Ação de linha é discreta:** o que só abre algo (Cupom, Nota, Fatura) é link; Editar e Apagar ficam em botão discreto ou no ⋯.
4. **Menu ▾ só onde ajuda:** com 3 ou mais ações do mesmo assunto, junte em "Agendar ▾" ou "Lançar ▾", que é o padrão do app. Se separado for mais intuitivo, deixe separado.
5. **Um amarelo por quadro:** só o que fecha a tarefa. Formulário aberto dentro do quadro mantém o seu "Salvar" amarelo.

E também:

- Vermelho só para confirmar que vai apagar, com o texto "Apagar".
- Atalho que só navega é link ou aba, não botão.
- Altura: no admin, 36 px com mouse e 44 px no toque; na van, sempre 44 px ou mais, com poucos toques.
- Botão flutuante só no celular (menos de 768 px) e só em Despesas, Agenda e Clientes (`BotaoFlutuante`).

## Abas, filtros e listas

- Abas e filtros usam `Abas`, `AbasLinks` e `Filtros` (`web/src/componentes/Abas.tsx`): abas sublinhadas, filtros em pílula. Filtro com 0 itens some.
- Ordem no alto da tela: título, abas, avisos (Thábata 23/12). Semana se escolhe com `SeletorSemana`; mês com `SeletorMes`; dia com `SeletorDia`.
- `AvisosDoAssunto` mostra uma linha por tipo de aviso, com o link que resolve; a lista abre no toque.
- Campo repetido em várias linhas vira tabela, com o nome uma vez só no cabeçalho (`semRotulo` em `ListaBusca` e `CampoDinheiro`).
- Cores só do tema (`text-erro`, `bg-verde-fundo`, `bg-neutro-fundo`…), nunca as cores soltas do Tailwind (`text-red-700`).
- Tela que recebe coisas da van se atualiza com `useAtualizar` (`web/src/lib/useAtualizar.ts`).
- Lista longa usa a classe `.rolagem` (cabeçalho parado); quadro de cadastro usa `.caixa-rolagem`.
- Aviso que a equipe precisa ver antes de agir é uma faixa fina em cor clara, fixa no topo da tela.

## Studio × produto

A Studio Pet Móvel é o piloto. Ao mexer numa tela, separe o que é só do Studio (parceiros que trazem clientes, produto comprado para o cliente, comissão G) do que serve para outro pet móvel. O que é só do Studio não fica preso no núcleo do app.

## Como entregar

- Mudança em massa ou tela redesenhada: prévia antes, com as dúvidas numa mensagem só, e aplicar depois do ok da Thábata. Prévia já aprovada na fila: aplicar direto.
- Uma fase por vez.
- Mudou nome na tela: conferir com `grep` se o antigo sobrou em menu, título, aba, planilha, texto de ajuda, link e teste.
