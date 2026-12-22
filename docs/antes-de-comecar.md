# Antes de começar a usar de verdade

Passo a passo curto para a Thábata. Detalhes em `docs/publicacao.md`.

## 1. Testar o backup (uma vez, já)

O arquivo baixado do GitHub é um .zip comum (não pede senha). A senha é pedida na página que abre o backup.

1. GitHub → repositório → **Actions → Backup** → a execução mais recente → em **Artifacts**, baixe o `backup-….zip`.
2. Abra o endereço do sistema (o mesmo do celular) com `/abrir-backup` no fim. Ex.: `https://app.studiopetmovel.com.br/abrir-backup`.
3. Escolha o .zip baixado (não precisa descompactar), a sua `chave_privada.pem` e digite a senha da chave.
4. Deu certo se a página devolver um `backup.zip`. Apague esse arquivo depois (tem dados de clientes).
5. Não abriu: gere chaves novas agora (`docs/publicacao.md`, passo 9) e troque o segredo `BACKUP_CHAVE_PUBLICA` no GitHub.

## 2. Tarefas diárias do banco (pg_cron)

No Supabase, **Integrations → Cron** tem que mostrar 3 jobs: `projetar-agenda` (5h), `limpar-historico` (4h) e `avisos-vans` (8h05). Se não aparecerem:

1. **Database → Extensions** → procure `pg_cron` → ligue.
2. **SQL Editor → New query** → cole o conteúdo de `supabase/agendar_tarefas.sql` → **Run**.
3. O resultado lista os 3 jobs com `active = true`. Confira de novo em **Integrations → Cron**.

Sem eles nada quebra (a agenda é completada quando o Carlos abre a Agenda), mas os avisos de licenciamento e multas só aparecem quando alguém abre o sistema, e o histórico não é limpo.

## 3. No dia de começar (por último)

O que você cadastrar de verdade durante os testes **pode ficar**: a limpeza apaga só o movimento. Então já cadastre os clientes, pets, preços e prestadores reais enquanto testa, e use nomes que deixem claro o que é inventado (ex.: "Teste Thábata") para achar depois.

| Fica (cadastro e configuração) | Sai em "Apagar todos os lançamentos" |
| --- | --- |
| Clientes, contatos, pets, condomínios | Atendimentos (agenda), serviços e valores deles, registros da van, correções |
| Prestadores, valores e comissões cadastrados | Comissões lançadas, escala, disponibilidade, ponto, vales, semanas de pagamento |
| Vans, serviços, tabelas de preço, preços por raça e por cliente | Caixas das vans e seus movimentos |
| Tipos de comissão, categorias de gasto, espécies, raças, feriados | Faturas, ajustes, pagamentos (baixas), fechamentos e reaberturas de mês |
| Agenda fixa (os horários fixos dos clientes) | Despesas e receitas, incluindo as contas do mês geradas das contas fixas |
| Fornecedores e contas fixas | Movimentos da reserva, meta do mês, multas, pedidos a encaixar, avisos do sino |
| Reservas (o cadastro de cada uma) | As fotos desses lançamentos |

Depois da limpeza, a agenda volta a ser montada a partir da agenda fixa (às 5h ou quando o Carlos abrir a Agenda), e as contas do mês voltam a ser geradas a partir das contas fixas.

1. Entre como administrador → **Configurações › Empresa** → **Fase de testes** (atalho no fim da página).
2. **Apagar todos os lançamentos** → em **Manter (não apagar)**, marque o que quer guardar (ex.: **Despesa ou receita**, que inclui as contas a pagar) → digite `APAGAR`. Sai a coluna da direita da tabela acima, menos o que você marcou, com as fotos. Os cadastros ficam.
   - Quer manter só algumas contas e não outras? Marque **Despesa ou receita** aqui e, depois, em **Excluir um registro** → tipo **Despesa ou receita**, apague uma por uma as que não quer.
3. Em **Excluir**, apague um por um só os cadastros inventados para teste (clientes, pets, prestadores). O que for real fica. Ao excluir um cadastro, a tela mostra antes tudo que vai junto.
4. **Encerrar a fase de testes** → digite `ENCERRAR`. É para sempre: a tela some e ninguém mais apaga nada. Só com tudo limpo.

Depois disso, siga a lista "Entrada em uso real" (passo 0 de `docs/publicacao.md`).
