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

Sem eles nada quebra (a agenda é completada quando o Carlos abre o Planejamento), mas os avisos de licenciamento e multas só aparecem quando alguém abre o sistema, e o histórico não é limpo.

## 3. No dia de começar (por último)

1. Entre como administrador → **Cadastros** → **Fase de testes** (atalho no fim da página).
2. **Apagar todos os lançamentos** → digite `APAGAR`. Saem atendimentos, caixas, faturas, vales e os outros lançamentos, com as fotos. Os cadastros ficam.
3. Em **Excluir**, apague um por um os cadastros inventados para teste (clientes, pets, prestadores).
4. **Encerrar a fase de testes** → digite `ENCERRAR`. É para sempre: a tela some e ninguém mais apaga nada. Só com tudo limpo.

Depois disso, siga a lista "Entrada em uso real" (passo 0 de `docs/publicacao.md`).
