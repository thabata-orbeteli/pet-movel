# Publicação — passo a passo da Thábata

Duas partes: o **banco** (Supabase, plano grátis) e o **site** (Cloudflare Pages). Depois da configuração, cada push na `main` com os testes passando aplica sozinho as migrations novas no Supabase e publica a função de acessos (workflow "Publicar banco"). O site se publica sozinho pelo Cloudflare.

> Depois da primeira publicação, nenhuma migration já aplicada pode ser editada: toda mudança no banco vira uma migration nova.

## 0. Entrada em uso real (janeiro), em ordem

Quem faz: **T** = Thábata, **C** = Carlos. Detalhes e motivos em `docs/revisao-final.md` (seção 4).

Resumo prático do backup, das tarefas diárias (pg_cron) e da fase de testes: `docs/antes-de-comecar.md`.

| # | Quem | O que fazer | Pronto quando |
|---|---|---|---|
| 1 | T | Responder as decisões nível A que ainda estiverem em `docs/decisoes-pendentes.md` | Cada uma com "aprovada" ou "trocar por: …" |
| 2 | T | Publicar: passos 1 a 5 e 9 deste documento (Supabase, segredos, dados iniciais, logins, site, backup) | Site abre no endereço do Cloudflare; Actions "Testes", "Publicar banco" e "Backup" verdes; o primeiro backup abre com a sua chave |
| 3 | T | Roteiros 7, 8 e 8b com um celular de verdade (e o 8b.13: restaurar num projeto de teste) | Tudo como na coluna "Resultado esperado"; o que falhar vira tarefa |
| 4 | C | **Preços** reais (tabela por porte e raças com preço próprio), antes do primeiro "Finalizado" de verdade | Nenhum serviço da agenda sem preço (sem preço, a fatura fica "em conferência" e o mês não fecha) |
| 5 | C | Mandar a exportação do Pet Control (destrava a T39: clientes, pets e preços próprios) | Arquivo entregue à Thábata |
| 6 | T + C | Migrar a AGENDA (passo 4b), começando numa segunda-feira (ex.: 04/01/2027, semana A); mensais e avulsos à mão | Planejamento das próximas semanas igual à planilha |
| 7 | C | Contatos do celular (passo 4c); completar CEP, endereço e pets dos clientes migrados (lista "com pendência" em Clientes) | Todo cliente com pagador principal com WhatsApp |
| 8 | C | Prestadores: WhatsApp, chave Pix, comissões liberadas (ver D-115.2), disponibilidade | Pagamento semanal sem "sem valor" |
| 9 | C | Acessos: `VAN 01`, `VAN 02`, `VAN 03`; instalar o app em cada celular (passo 6), com bloqueio de tela no celular | Cada celular abre o dia da sua van |
| 10 | C | Cadastros: conferir os feriados municipais de 2027 já cadastrados (Santo André, São Caetano do Sul e São Bernardo do Campo), categorias de gasto, alerta de espera | Feriados de 2027 conferidos |
| 11 | T + C | Treinar uma van por vez com o `docs/guia-equipe.md` (papel como plano B na primeira semana); o Carlos usa o `docs/guia-carlos.md` | Equipe faz um dia inteiro sozinha |
| 12 | C | Primeira semana: conferir a escala todo dia, fechar o caixa de cada van e pagar o primeiro sábado pelo sistema **e** pela planilha, comparando | Os dois dão o mesmo valor |
| 12b | C | Quem fica devendo dezembro: na fatura de janeiro de cada um, lançar o saldo de dezembro como ajuste à mão na fatura (botão da S09, com o motivo "saldo de dezembro"); o sistema não tem saldo de abertura (Thábata 04/12, D-115.4) | Fatura de janeiro de cada devedor com o saldo de dezembro |
| 13 | C + T | A partir de 01/02: fechar janeiro, enviar as cobranças, lançar despesas e DAS (com o faturamento de referência, porque dezembro não está no sistema), conferir o resultado por van | Cobranças enviadas; se bater, cancelar o Pet Control |

## 1. Supabase

1. Em [supabase.com](https://supabase.com), crie o projeto **pet-movel** no plano Free, região **South America (São Paulo)**. Guarde a **senha do banco** que você escolher.
2. Anote o **Project ref**: é o código de 20 letras no endereço do painel (`supabase.com/dashboard/project/<ref>`).
3. **Authentication → Sign In / Providers → Email**:
   - desligue **Allow new users to sign up** (só a tela de Acessos cria logins);
   - desligue **Confirm email** (os e-mails dos logins são internos e não recebem mensagem).
4. Crie um token de acesso em **Account → Access Tokens** (nome: `github-pet-movel`).

## 2. Segredos no GitHub

No repositório, **Settings → Secrets and variables → Actions → New repository secret**, crie os três:

| Nome | Valor |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | o token do passo 1.4 |
| `SUPABASE_DB_PASSWORD` | a senha do banco do passo 1.1 |
| `SUPABASE_PROJECT_REF` | o ref do passo 1.2 |

Depois, em **Actions → Publicar banco → Run workflow**, rode uma vez. Ele cria todas as tabelas e publica a função `acessos`. (Sem os segredos, o workflow só avisa e não faz nada.)

## 2b. E-mail da empresa no app (falecom, Locaweb)

No painel do Supabase, **Edge Functions → Secrets → Add new secret**, crie:

| Nome | Valor |
| --- | --- |
| `EMAIL_USUARIO` | `falecom@studiopetmovel.com` |
| `EMAIL_SENHA` | a senha desse e-mail na Locaweb |

A senha fica só no Supabase (nunca no GitHub nem no código). Depois, no app, **Cadastros → Empresa → Testar envio de e-mail pelo app**. Se trocar a senha na Locaweb, troque aqui também.

## 3. Dados iniciais (uma vez só)

No painel do Supabase, **SQL Editor → New query**: cole o conteúdo de `supabase/seed.sql` e clique **Run**. Isso cria a empresa, as 3 vans, serviços, comissões, raças, prestadores e categorias. Não rode de novo (daria erro de duplicado).

## 4. Primeiro login de administrador (uma vez só)

Os outros logins se criam na tela **Acessos**; o primeiro tem de ser feito à mão:

1. **Authentication → Users → Add user → Create new user**
   - e-mail: `admin@acesso.studiopetmovel.com.br` (para o Carlos) e, de novo, `dev@acesso.studiopetmovel.com.br` (para você);
   - senha: a que cada um vai usar;
   - marque **Auto Confirm User**.
2. **SQL Editor**, rode:

```sql
insert into public.usuario (id, empresa_id, login, nome, perfil)
select id, '00000000-0000-0000-0000-000000000001', split_part(email, '@', 1),
       case split_part(email, '@', 1) when 'admin' then 'Carlos' else 'Thábata' end, 'admin'
from auth.users
where email in ('admin@acesso.studiopetmovel.com.br', 'dev@acesso.studiopetmovel.com.br')
on conflict (id) do nothing;
```

3. Pronto: na tela de login, o Carlos digita `admin` e a senha. Os logins `VAN 01`, `VAN 02` e `VAN 03` ele cria em **Acessos**.

## 4b. Migrar a AGENDA.xlsx (uma vez só)

> Antes de rodar, confirme com o Carlos a decisão D-020 (cliente verde que alterna de van) em `docs/decisoes-pendentes.md`.

No seu computador, com Python 3 instalado, na pasta do repositório. São duas passadas, porque o texto da célula muda entre as semanas (horário, número de pets, abreviações) e só vocês sabem quando dois textos são o mesmo cliente.

1. Copie a planilha para `dados/AGENDA.xlsx` (a pasta `dados/` nunca vai para o GitHub).
2. `pip install -r scripts/requirements.txt`
3. **Primeira passada:** `python3 scripts/migrar_agenda.py dados/AGENDA.xlsx`. Gera `dados/saida/mapa_agenda.csv` e `dados/saida/conferencia_agenda.csv` (ainda não gera o SQL).
4. Abra o **mapa** no Excel com o Carlos. Uma linha por texto da planilha:
   - **cliente**: o nome que vai para o cadastro. Textos com **o mesmo nome** nessa coluna viram **um cliente só** (o script já juntou os que ficam iguais sem horário e sem número de pets; a coluna "observacao" mostra quais). Se dois textos juntados forem pessoas diferentes, mude o nome de um deles. Deixe em branco para tirar o texto da migração.
   - **pets**: quantidade de pets. Veio do "(n)" ou de um número solto de um algarismo (ex.: "ANA TABOÃO 2" → 2); confira quando a observação disser "número solto".
   - **restricao_horario**: o horário que saiu do texto (ex.: "a partir das 10h", "até 11 pronto"). Vai para a ficha do cliente; pode reescrever.
   - **mesmo_cliente_que**: sugestões de textos parecidos (ex.: "Marise Usa" e "Marise Usa Ou Sabado"). Se for o mesmo cliente, escreva o mesmo nome na coluna **cliente** das duas linhas.
   - **onde**: dia, van e semanas em que o texto aparece (só para ajudar). Não mexa na coluna **texto**.
   Salve como CSV (pode ser o "CSV (separado por vírgulas)" do Excel).
5. **Segunda passada:** `python3 scripts/migrar_agenda.py dados/AGENDA.xlsx --mapa dados/saida/mapa_agenda.csv --inicio AAAA-MM-DD` (a segunda-feira em que a agenda nova começa a valer). Gera `dados/saida/migracao_agenda.sql` e a conferência final.
6. Abra `dados/saida/conferencia_agenda.csv`. Se aparecer "cliente em duas vans no mesmo dia", volte ao passo 4 (provavelmente dois textos foram juntados por engano ou falta juntar um terceiro) e rode a segunda passada de novo. Mensais e avulsos (outras cores) entram à mão.
7. No Supabase, **SQL Editor**: cole `dados/saida/migracao_agenda.sql` e clique **Run**. Os clientes entram marcados "completar endereço" e os pets como "Pet 1", "Pet 2"… para acertar na ficha.

Rodar a primeira passada de novo não apaga o mapa editado: o script recusa. Para começar do zero, renomeie o mapa antigo.

## 4c. Importar os WhatsApps da agenda do celular (depois do 4b)

1. Exporte os contatos do celular (.vcf) ou do Google Contatos (.csv) para `dados/contatos.vcf` (ou `.csv`).
2. No Supabase, **SQL Editor**: rode a consulta que está no topo de `scripts/importar_contatos.py` e baixe o resultado como CSV em `dados/clientes.csv`.
3. `python3 scripts/importar_contatos.py dados/contatos.vcf dados/clientes.csv`
4. Confira `dados/saida/conferencia_contatos.csv` (casos sem certeza ficam de fora para cadastrar à mão).
   O contato entra com o nome salvo no celular sem endereço e sem pet ("Mariana Life T4 274" → "Mariana"); é esse primeiro nome que aparece no lembrete. Dá para corrigir na ficha do cliente.
5. **SQL Editor**: cole `dados/saida/importacao_contatos.sql` e clique **Run** (rodar de novo não duplica).

## 4d. Agenda das próximas 8 semanas todo dia (automático)

A cada madrugada (5h de Brasília) o banco completa a agenda das próximas 8 semanas com as posições fixas. Isso usa a extensão **pg_cron** do Supabase, ligada pela própria migration. Para conferir: Supabase → **Integrations → Cron** deve mostrar os jobs `projetar-agenda`, `limpar-historico` e `avisos-vans`. Se não aparecerem, ligue a extensão pg_cron em **Database → Extensions** e rode `supabase/agendar_tarefas.sql` no SQL Editor. Sem ela nada quebra: a agenda também é completada sempre que o planejamento é aberto.

## 5. Site no Cloudflare Pages

1. Em [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**, escolha `thabata-orbeteli/pet-movel`.
2. Configuração do build:

| Campo | Valor |
| --- | --- |
| Production branch | `main` |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |

3. **Environment variables** (Production e Preview):

| Nome | Onde pegar |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → chave `anon` / publishable (a pública; **nunca** a `service_role`) |
| `NODE_VERSION` | `22` |

4. **Save and Deploy**. Depois, em **Custom domains**, ligue um subdomínio (sugestão: `app.studiopetmovel.com.br`); o Cloudflare mostra o registro CNAME a criar no DNS.
5. De volta ao Supabase, **Authentication → URL Configuration → Site URL**: coloque o endereço do site (ex.: `https://app.studiopetmovel.com.br`).

## 6. Instalar no celular da van

Abra o endereço do site no Chrome do celular, entre com `VAN 01` e a senha, e toque em **Instalar app** (ou menu ⋮ → Adicionar à tela inicial). O celular fica logado.

## 7. Roteiro de teste no celular da van (um dia inteiro)

Faça com um celular de verdade, logado como `VAN 01`, e o computador logado como `admin` no Planejamento ao lado. Prepare antes: um dia de hoje com pelo menos 4 atendimentos na Van 1 (dois no mesmo condomínio, seguidos; um cliente que **paga no dia**; um cliente do plano), a escala da Van 1 com motorista e o José Bispo, e uma categoria de gasto ativa.

| # | No celular da van | Resultado esperado |
|---|---|---|
| 1 | Abrir o app (aba **Hoje**) | Lista na ordem do planejamento, com "Parada 1" nos dois do mesmo condomínio, endereço com **Waze** e **Maps**, janela, recado, quem leva e busca **sem telefone**, pets com observações. Nenhum R$ na tela. |
| 2 | No topo, **Confere** na escala | Aparece "✓ Escala confirmada"; no Planejamento, o selo de confirmado aparece na Van 1. |
| 3 | No primeiro atendimento: **No local** | O botão vira **Iniciado**; o segundo atendimento do mesmo condomínio também mostra "No local" (vale para a parada). No Planejamento, os dois cards mudam sozinhos. |
| 4 | Esperar o tempo do alerta (Cadastros → Alerta de espera; pode baixar para 1 minuto no teste) | No Planejamento o card fica vermelho piscando: "cliente não trouxe o pet há N min". |
| 5 | **Avisar o Carlos (cliente não trouxe o pet)** | O card acende na hora com o motivo da equipe. |
| 6 | **Iniciado**, depois **Finalizado**: desmarcar um serviço, "+ Fiz outro serviço" (outro pet do cliente), marcar **G** num pet, escrever um recado e **Confirmar Finalizado** | O botão vira **Entregue**. No Planejamento: finalizado, recado da equipe visível. |
| 7 | **Ligar o modo avião** e tocar **No local**, **Iniciado** e **Finalizado** no próximo atendimento | Tudo aparece na hora com "a enviar" e "N ações a enviar" no topo. |
| 8 | Fechar o app (tirar da tela) e abrir de novo, ainda em modo avião | A lista volta ("Sem sinal · mostrando a lista guardada às HH:MM") e as ações continuam "a enviar". |
| 9 | **Desligar o modo avião** | Em segundos as ações somem do "a enviar"; o Planejamento mostra as horas do celular (não a hora do envio). |
| 10 | Cliente que paga no dia: **Pular para Finalizado** e confirmar | Depois de enviado: "A receber: R$ X" (só o total) e o botão **Recebi**. |
| 11 | **Recebi** → digitar um valor **diferente** do total → Guardar | Aba Caixa com o cliente já escolhido; aparece "Valor diferente: esperado R$ X, recebido R$ Y. O Carlos foi avisado". No Planejamento, o sino 🔔 ganha um aviso. |
| 12 | Aba **Caixa** (no começo do dia, antes de tudo): digitar a emergência e **Abrir o caixa** | "Dinheiro na van agora" igual à emergência. |
| 13 | **− Gastei**: categoria, valor e **foto do cupom** (câmera) | O gasto entra na lista com "foto do cupom" e desconta do saldo. No computador, aba **Caixas** → "Ver cupom" abre a foto. |
| 14 | **Vale** para alguém da equipe | Entra na lista "Vale · Nome · desconta no sábado" e desconta do saldo. |
| 15 | Aba **Ponto**: José Bispo já escolhido → **Entrada**, **Saí para o almoço**, **Voltei do almoço** | Horas aparecem nos botões; "Trabalhado hoje até agora" conta sem o almoço. |
| 16 | Escolher alguém que não está na escala e marcar **Entrada** | A tela avisa; no computador, o sino mostra "marcou o ponto … mas não está na escala desta van". |
| 17 | No fim: **Entregue** nos que faltam e **Saída** no ponto | Nada mais "a enviar"; "Trabalhado hoje" sem "até agora". |

**No computador (admin), no fim do dia:**

| # | Onde | Resultado esperado |
|---|---|---|
| 18 | Planejamento → sino 🔔 | Os avisos do dia (valor diferente, ponto fora da escala). **Marcar como visto** tira da lista. |
| 19 | Planejamento → card de um atendimento esquecido → Mais → **Finalizar pelo Carlos** | O card fica finalizado. |
| 20 | Caixas → Van 1 → **Conferir e fechar** (contado, reposição) | "Fechado · contado R$ …" com a diferença, se houver. |
| 21 | Celular: tentar **− Gastei** depois do fechamento (se ainda aparecer) ou abrir o Caixa | "Caixa fechado pelo Carlos"; um gasto enviado depois vira aviso no sino. |

Se algo não sair como na coluna da direita, anote o número do passo e o que apareceu (de preferência com um print) para virar tarefa.

## 8. Roteiro de teste do financeiro (fechamento, cobrança e pagamento da semana)

Faça depois do roteiro 7, com o computador logado como `admin` e o celular como `VAN 01`. Use um **cliente de teste** (ex.: "Teste Thábata", com você como contato pagador principal e o seu WhatsApp) e um mês que ainda não tenha cobrança de verdade. Prepare antes: dois ou três atendimentos desse cliente **finalizados** no mês de teste, com preço cadastrado, e nenhum atendimento do mês ainda agendado ou em andamento (de nenhum cliente).

| # | Onde | O que fazer | Resultado esperado |
|---|---|---|---|
| 1 | **Fechamento** → mês de teste | Abrir a tela | Cartões com total a cobrar e faturas por situação; o cliente de teste aparece com a fatura **pronta** e o total igual à soma dos serviços. Se houver atendimento agendado ou em andamento no mês, aparece "Ainda não dá para fechar: …" com a lista (finalize ou cancele e volte). |
| 2 | Fechamento | **Fechar o mês** | O mês aparece como fechado com data e hora. Tentar corrigir um serviço de um atendimento desse mês (ficha do cliente) dá "O mês … está fechado: reabra o mês para alterar". |
| 3 | Fechamento → fatura do cliente de teste | **Dar baixa** de um valor **menor** que o total (ex.: total − R$ 0,01 … ou metade) → **Guardar baixa** | Situação **paga parcial**; o pagamento aparece na lista com a data; o em aberto é o total menos a baixa. |
| 4 | Fechamento → **Enviar cobranças** | Ver a primeira cobrança | Texto "Olá, {nome}!" / "*Fechamento de Mês*" com uma linha por pet e dia com o valor ("- 03/11 - Lulu (banho com higiênica) - R$ 70,00"; sem preço: "a confirmar"), total em aberto, a chave Pix, o link e a assinatura "*Studio Pet Móvel*". Fatura paga ou bloqueada não aparece; cliente sem pagador principal aparece em **Pendências**. |
| 5 | Enviar cobranças | **Abrir no WhatsApp** → enviar para você → **Enviei · próxima** | O WhatsApp abre com o texto pronto para o seu número; a fatura passa a **enviada** no Fechamento. |
| 6 | Celular (qualquer um, sem login) | Abrir o link que chegou no WhatsApp | Página da fatura com o mês, os atendimentos por data, total, pago e **em aberto**; sem telefone, endereço ou nome completo. Botão **Copiar Pix copia e cola**. |
| 7 | App do banco | Para testar o Pix sem gastar: faça antes a baixa do passo 3 deixando **R$ 0,01** em aberto. Copiar o Pix da página e pagar no app do banco | O banco mostra o recebedor **STUDIO PET MOVEL** e o valor de **R$ 0,01** já preenchido. Confira a cidade: "SAO BERNARDO DO" (o Pix aceita só 15 letras). O Pix não dá baixa sozinho. |
| 8 | Fatura do cliente de teste | **Dar baixa** de R$ 0,01 | Situação **paga**; a página do link (passo 6, recarregar) mostra **Paga**. |
| 9 | Celular da van → **Caixa** → **+ Recebi** | Escolher outro cliente com fatura em aberto, marcar **fatura do mês** e digitar um valor **diferente** do "Em aberto" | O celular mostra "Em aberto: R$ X" (só o total) e guarda o recebimento. No computador, a fatura desse cliente ganha um pagamento **a conferir** (o link já desconta e avisa "pagamento em conferência"), e o sino 🔔 mostra o aviso de valor diferente. |
| 10 | Fatura desse cliente | **Confirmar** o pagamento da van (ou **Estornar este pagamento** com motivo, se foi errado) | Confirmado: some o "a conferir". Estornado: o valor volta para o em aberto e o caixa da van não muda. |
| 11 | Fechamento | **Reabrir o mês** com motivo | Pede motivo; fica registrado quem e quando; o serviço do passo 2 passa a poder ser corrigido. Feche de novo no fim do teste. |
| 12 | **Prestadores** → **Pagamento semanal** | Abrir a semana em andamento | Uma linha por pessoa com diárias, horas (José Bispo), comissões, extra e vales e o **total**; "Dia a dia" abre o detalhe. Dia de ponto sem saída aparece em vermelho com "Ponto pendente: corrigir" (leva ao Ponto daquela semana); comissões com duas pessoas possíveis aparecem em **Comissões pendentes** no alto. |
| 13 | Pagamento semanal | Resolver uma comissão pendente (**Quem recebe**, valor, **Salvar comissão**); **+ Extra** com valor e motivo; **+ Vale** de R$ 10 | A comissão sai do quadro e soma na pessoa; o extra e o vale mudam o total na hora. Sem motivo, o extra não salva. |
| 14 | Pagamento semanal | **Pago** numa pessoa | A linha fica travada com "✓ Pago em dd/mm às hh:mm por Carlos". Quem tem ponto pendente ou valor não cadastrado fica com o botão apagado e o motivo escrito. |
| 15 | Ponto (ou Pagamento semanal) | Corrigir o ponto de um dia da semana **já paga** | A semana paga não muda; a diferença aparece como "Correção da semana paga de dd/mm" na semana em andamento da pessoa. |
| 16 | Pagamento semanal | **Marcar todos como pagos** → **Confirmar** | Diz quantas pessoas foram pagas e lista quem ficou de fora e por quê. |
| 17 | Pagamento semanal | **Desmarcar** um pago (com motivo) | A linha volta a ficar aberta; sem motivo não desmarca. Marque de novo no fim. |
| 18 | Pagamento semanal | **Enviar extrato da semana a cada um** | Um por vez: nome, texto "Olá, {nome}!" / "*Pagamento da prestação de serviço* · semana de dd/mm a dd/mm" com as diárias e os dias, comissões, G do mês (só na semana do último sábado), acertos, extra e um vale por linha, **Abrir no WhatsApp** (abre o WhatsApp da pessoa) e **Enviei · próximo**. Quem não tem WhatsApp no cadastro aparece em **Pendências**. Teste mandando para você (ponha o seu WhatsApp num prestador de teste). |

| 19 | Pagamento semanal | Ver uma semana que **não** é a do último sábado do mês e depois a semana do último sábado (ex.: 20/12 a 26/12) | Nas semanas comuns, o G não entra (o G marcado aparece na lista de comissões com "(G: pago na semana do último sábado do mês)"). Na semana do último sábado, a pessoa tem a linha "G de dezembro: N × R$ 10,00 = R$ …" com todos os G do mês. |

Se algo não sair como na coluna da direita, anote o número do passo e o que apareceu (de preferência com um print) para virar tarefa.

## 8b. Roteiro de teste das despesas, reservas, resultado e relatórios

Faça com o computador logado como `admin`, num **mês de teste** ainda aberto (ex.: o mês atual antes de usar de verdade). Anote os valores que lançar: no passo 9 você confere a conta à mão. No fim, apague os lançamentos de teste (com motivo).

| # | Onde | O que fazer | Resultado esperado |
|---|---|---|---|
| 1 | **Despesas** → mês de teste | **+ Despesa**: Contador, R$ 300,00, divisão **as 3 vans** → Salvar | Aparece na lista com R$ 100,00 em cada van. |
| 2 | Despesas | **+ Despesa**: Produtos, R$ 100,00, **uma van** (Van 1) | R$ 100,00 só na Van 1. |
| 3 | Despesas | **+ Despesa**: Manutenção, R$ 90,00, **duas vans** (Van 2 e Van 3) | R$ 45,00 na Van 2 e R$ 45,00 na Van 3. |
| 4 | Despesas | **+ Despesa**: Combustível, **valor por van** (Van 1 R$ 50, Van 2 R$ 30, Van 3 R$ 20) e total R$ 100,00; depois tente com total R$ 99,00 | Com R$ 100,00 salva com os três valores. Com R$ 99,00 aparece o erro de que as vans não somam o total e nada é salvo. |
| 5 | Despesas | **+ Despesa**: Laços, bandanas e toalhas, R$ 400,00, as 3 vans, **4 parcelas** | Neste mês aparece "1/4" com R$ 100,00; nos 3 meses seguintes, "2/4", "3/4" e "4/4" (mude o mês no alto para conferir). Apagar a 1ª pergunta se apaga também as seguintes. |
| 6 | Despesas | **+ Despesa**: DAS, R$ 300,00 | Se o mês anterior não tiver faturamento, aparece o quadro "faturamento de referência": digite um valor por van (ex.: 2000, 1000, 0). O DAS fica dividido na proporção (R$ 200 / R$ 100 / van com 0 fica de fora). Com faturamento no mês anterior, divide sozinho por ele. |
| 7 | Celular da van → **Caixa** → **Gastei** | Gasto de R$ 25,00 em Gasolina, com foto | No computador, em Despesas do mês, o bloco **Do caixa das vans** mostra o gasto na **van daquele celular**, e os totais por van somam esse valor. "Contador" e "DAS" não aparecem na lista do celular. |
| 8 | **Prestadores** → **Reservas de férias** | **+ Reserva** para uma pessoa: saldo inicial R$ 0, R$ 100 por mês a partir deste mês, Van 1 60% e Van 2 40% → depois **Usar** R$ 50 com observação | Saldo vira R$ 100 no mês (guardado sozinho) e R$ 50 depois de usar; o movimento aparece com data e observação. A divisão tem de somar 100%. |
| 9 | **Relatórios** → mês de teste → **Resultado por van** | Conferir a Van 1 com uma conta à mão | **Margem** = faturamento − despesas da van (passos 2, 4, gastos do caixa da Van 1) − prestadores (semanas pagas com sábado no mês, com os vales). **Resultado** = margem + receitas − rateio (passos 1 e 5: o que foi dividido igual entre vans) − DAS da Van 1 (passo 6) − reserva (R$ 60 da reserva do passo 8). A soma das vans bate com a linha **Total**. |
| 10 | Relatórios | Ver os outros blocos | **Números do mês** com a diferença para o mês anterior (verde para mais, vermelho para menos); **Procedimentos** (toque para ver por porte e por van); **Clientes** (novos, pararam, frequências, condomínios, maiores faturas e esperas); **Prestadores** (toque no título de uma coluna para ordenar; motorista sem tempo de serviço). Nenhum telefone ou endereço aparece. |
| 11 | Relatórios e Despesas | **Baixar planilha** em cada bloco e em Despesas | Baixa um arquivo .xlsx por relatório, com o nome do relatório e do mês (ex.: "Relatório Prestadores dezembro de 2026.xlsx"). Abre no Excel/Google Planilhas com acentos certos e dinheiro como número (dá para somar). |
| 12 | GitHub → **Actions → Backup → Run workflow** | Rodar uma vez (depois de ligar o backup no passo 9) | Termina verde com o arquivo `backup-AAAA-MM-DD.pmb`. Baixe e abra com o passo 9.5: sai um `backup.zip` com `esquema.dump` e `auth.dump`. |
| 13 | Projeto de teste no Supabase (gratuito, separado) | Restaurar o backup com o passo 10 inteiro | Entrar como admin no site apontado para o projeto de teste mostra os mesmos clientes, faturas e semanas do dia do backup. Depois apague o projeto de teste e o `backup.zip`. |

## 9. Backup diário cifrado (uma vez só para ligar)

O GitHub copia o banco todo dia às 3h17, cifra a cópia antes de ela sair da máquina e guarda por 90 dias (Actions → Backup → o dia → "Artifacts"). As fotos dos cupons não entram. Só a sua chave privada abre o arquivo.

1. No seu computador (com Python 3): `pip install cryptography` e, na pasta do repositório, `python3 scripts/backup.py chaves --privada chave_privada.pem --publica chave_publica.pem`. Ele pede duas vezes uma senha para proteger a chave privada (anote num lugar seguro). No Windows com o Python bloqueado, o gerador do próprio Windows serve (no PowerShell): `ssh-keygen -t rsa -b 4096 -m PKCS8 -C petmovel -f chave_privada.pem` e `ssh-keygen -e -m PKCS8 -f chave_privada.pem.pub | Out-File -Encoding ascii chave_publica.pem`.
2. Guarde `chave_privada.pem` **fora** do repositório e fora do computador da van (ex.: pendrive e um gerenciador de senhas). Sem ela e sem a senha, nenhum backup abre.
3. Em **Settings → Secrets and variables → Actions → New repository secret**, crie:

| Nome | Valor |
| --- | --- |
| `SUPABASE_DB_URL` | no Supabase, **Project Settings → Database → Connection string → URI** (modo "Session"), com a senha do banco no lugar de `[YOUR-PASSWORD]` (se a senha tiver símbolos como `@` ou `/`, troque-a no Supabase por uma só com letras e números) |
| `BACKUP_CHAVE_PUBLICA` | o conteúdo inteiro de `chave_publica.pem` (de `-----BEGIN PUBLIC KEY-----` até `-----END PUBLIC KEY-----`) |

4. Em **Actions → Backup → Run workflow**, rode uma vez. Resultado esperado: termina verde e aparece um artifact `backup-…` com um arquivo `backup-AAAA-MM-DD.pmb`. Sem os segredos, ele só avisa e termina verde, sem arquivo. **Teste a chave já no primeiro dia:** baixe esse primeiro backup e abra com o passo 5 — se não abrir, gere as chaves de novo agora, e não no dia em que precisar.
5. Para abrir um backup: **no navegador**, sem instalar nada, em `https://app.studiopetmovel.com.br/abrir-backup` — escolha o .zip baixado do GitHub (Actions › Backup › o dia › Artifacts), a `chave_privada.pem` e digite a senha; ele devolve o `backup.zip` (tudo acontece no computador, nada vai para a internet). Ou, com Python, baixe o artifact, descompacte e rode `python3 scripts/backup.py decifrar --entrada backup-AAAA-MM-DD.pmb --chave chave_privada.pem --saida backup.zip`. O `backup.zip` tem `esquema.dump` (tabelas e dados) e `auth.dump` (logins). Ele tem dados de clientes: apague depois de usar. A restauração num projeto novo está no passo 10. O backup não leva as fotos dos cupons.

A cópia diária também conta como uso do banco, o que evita a pausa do plano grátis por falta de acesso.

## 10. Restaurar um backup num projeto novo (se o Supabase sumir ou estragar)

Precisa: o arquivo `.pmb` (passo 9), a chave privada e a senha, e no computador o Python com `pip install cryptography` e o PostgreSQL 17 (para ter `pg_restore` e `psql`).

1. **Abrir:** `python3 scripts/backup.py decifrar --entrada backup-AAAA-MM-DD.pmb --chave chave_privada.pem --saida backup.zip` e descompacte o `backup.zip` numa pasta. Esperado: `esquema.dump`, `auth.dump` e `LEIA-ME.txt`.
2. **Projeto novo:** faça o passo 1 inteiro (projeto, ref, token, Auth sem cadastro e sem confirmação de e-mail). **Não** rode o "Publicar banco" ainda.
3. **Endereço do banco novo:** copie a URI de conexão (passo 9.3) do projeto novo; abaixo ela é `URL`.
4. **Logins primeiro** (a tabela de usuários do sistema aponta para eles): `pg_restore --no-owner -d "URL" auth.dump`. Esperado: termina sem erro.
5. **Tirar as permissões padrão do Supabase** (senão o banco restaurado fica mais aberto que o original): `psql "URL" -f scripts/preparar_restauracao.sql`.
6. **Tabelas e dados:** `pg_restore --no-owner -d "URL" esquema.dump`. Esperado: um único erro, `schema "public" already exists` ("errors ignored on restore: 1"). Qualquer outro erro: pare e guarde a mensagem.
7. **O que é do Supabase:** `psql "URL" -f scripts/restaurar_extras.sql` (tempo real, projeção da agenda às 5h e o bucket das fotos com as regras). As fotos antigas dos cupons não voltam.
8. **Registrar as migrations como já aplicadas** (senão o "Publicar banco" tenta criar tudo de novo): na pasta do repositório, `npx supabase link --project-ref <ref novo>` e, para cada arquivo de `supabase/migrations`, `npx supabase migration repair --status applied <número do arquivo>` (o número é o começo do nome, ex.: `20261203000072`).
9. **Segredos e site:** troque no GitHub (passo 2 e passo 9) o `SUPABASE_PROJECT_REF`, a senha, o token e o `SUPABASE_DB_URL` pelos do projeto novo e rode **Actions → Publicar banco** (agora só publica a função `acessos`). No Cloudflare (passo 5), troque o endereço e a chave anon do Supabase e publique de novo.
10. **Conferir:** entre como administrador; a lista de clientes, as faturas do último mês e a semana de pagamento devem estar como no dia do backup. Entre no celular de uma van e confira o dia. Apague o `backup.zip` e a pasta descompactada.

O teste automático desse caminho (sem o Supabase de verdade) é `scripts/banco_local/testar_restauracao.sh`: faz o backup cifrado de um banco de amostra, abre, restaura num banco novo e confere linhas e permissões. Resultado esperado: a última linha "OK: backup cifrado, aberto e restaurado com as mesmas linhas e permissões".

## Se algo falhar

- **Workflow "Publicar banco" vermelho:** abra o log; erro de senha ou de ref = confira os segredos. Erro de SQL = uma migration nova falhou; nada é aplicado pela metade (cada migration roda numa transação).
- **Tela de login diz "O sistema ainda não está ligado ao banco":** faltam as variáveis `VITE_SUPABASE_*` no Cloudflare (passo 5.3); depois de acertar, refaça o deploy.
